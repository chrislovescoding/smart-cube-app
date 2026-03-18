"""
GAN i Carry3 Live Cube Tracker
Connects to your cube and displays moves in real-time!

Based on reverse engineering from: https://github.com/afedotov/gan-web-bluetooth
"""

import asyncio
import sys
from datetime import datetime
from typing import Optional
from bleak import BleakClient, BleakScanner
from Crypto.Cipher import AES

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Removed print override - use python -u for unbuffered output


# ============================================================
# CONFIGURATION - Update these for your cube!
# ============================================================
CUBE_ADDRESS = "E4:66:E5:03:E6:5C"
CUBE_MAC = "E4:66:E5:03:E6:5C"

# GAN Gen4 Service and Characteristics
SERVICE_UUID = "00000010-0000-fff7-fff6-fff5fff4fff0"
CHAR_COMMAND = "0000fff5-0000-1000-8000-00805f9b34fb"
CHAR_STATE = "0000fff6-0000-1000-8000-00805f9b34fb"

# ============================================================
# ENCRYPTION
# ============================================================
GAN_KEY = bytes([0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 
                 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53])
GAN_IV = bytes([0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 
                0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43])


class GanCubeDecoder:
    """Decrypts and parses GAN Gen4 cube messages."""
    
    FACES = "URFDLB"
    FACE_COLOURS = {
        "U": "White",
        "R": "Red", 
        "F": "Green",
        "D": "Yellow",
        "L": "Orange",
        "B": "Blue"
    }
    
    def __init__(self, mac_address: str):
        # Parse MAC and create salt (reversed bytes)
        mac_bytes = bytes([int(b, 16) for b in mac_address.split(":")])
        salt = bytes(reversed(mac_bytes))
        
        # Apply salt to key and IV
        self._key = bytearray(GAN_KEY)
        self._iv = bytearray(GAN_IV)
        
        for i in range(6):
            self._key[i] = (GAN_KEY[i] + salt[i]) % 0xFF
            self._iv[i] = (GAN_IV[i] + salt[i]) % 0xFF
        
        self._key = bytes(self._key)
        self._iv = bytes(self._iv)
        
        # State tracking
        self.last_serial = -1
        self.move_count = 0
        self.moves_history = []
    
    def _decrypt_chunk(self, data: bytearray, offset: int) -> None:
        cipher = AES.new(self._key, AES.MODE_CBC, self._iv)
        chunk = cipher.decrypt(bytes(data[offset:offset + 16]))
        data[offset:offset + 16] = chunk
    
    def decrypt(self, data: bytes) -> bytes:
        if len(data) < 16:
            raise ValueError("Data must be at least 16 bytes")
        
        result = bytearray(data)
        
        if len(result) > 16:
            self._decrypt_chunk(result, len(result) - 16)
        self._decrypt_chunk(result, 0)
        
        return bytes(result)
    
    def get_bits(self, data: bytes, start_bit: int, length: int, 
                 little_endian: bool = False) -> int:
        bits = ''.join(format(b, '08b') for b in data)
        
        if length <= 8:
            return int(bits[start_bit:start_bit + length], 2)
        elif length in (16, 32):
            byte_count = length // 8
            result_bytes = []
            for i in range(byte_count):
                byte_val = int(bits[start_bit + i * 8:start_bit + (i + 1) * 8], 2)
                result_bytes.append(byte_val)
            
            if little_endian:
                result_bytes = result_bytes[::-1]
            
            result = 0
            for b in result_bytes:
                result = (result << 8) | b
            return result
        else:
            raise ValueError(f"Unsupported bit length: {length}")
    
    def parse_message(self, encrypted_data: bytes) -> Optional[dict]:
        try:
            data = self.decrypt(encrypted_data)
            event_type = data[0]
            data_length = data[1] if len(data) > 1 else 0
            
            if event_type == 0x01:  # MOVE
                cube_timestamp = self.get_bits(data, 16, 32, little_endian=True)
                serial = self.get_bits(data, 48, 16, little_endian=True)
                direction = self.get_bits(data, 64, 2)
                face_code = self.get_bits(data, 66, 6)
                
                face_map = {2: 0, 32: 1, 8: 2, 1: 3, 16: 4, 4: 5}
                face = face_map.get(face_code, -1)
                
                if face >= 0 and serial != self.last_serial:
                    self.last_serial = serial
                    move = self.FACES[face]
                    if direction == 1:
                        move += "'"
                    
                    self.move_count += 1
                    self.moves_history.append(move)
                    
                    return {
                        "type": "MOVE",
                        "serial": serial,
                        "face": face,
                        "face_name": self.FACES[face],
                        "face_colour": self.FACE_COLOURS[self.FACES[face]],
                        "direction": "CCW" if direction == 1 else "CW",
                        "move": move,
                        "cube_timestamp": cube_timestamp,
                        "move_count": self.move_count
                    }
            
            elif event_type == 0xED:  # FACELETS
                serial = self.get_bits(data, 16, 16, little_endian=True)
                
                # Only process if serial changed (indicates state changed)
                if self.last_serial == -1:
                    self.last_serial = serial
                
                cp = []
                for i in range(7):
                    cp.append(self.get_bits(data, 32 + i * 3, 3))
                cp.append(28 - sum(cp))
                
                co = []
                for i in range(7):
                    co.append(self.get_bits(data, 53 + i * 2, 2))
                co.append((3 - (sum(co) % 3)) % 3)
                
                ep = []
                for i in range(11):
                    ep.append(self.get_bits(data, 69 + i * 4, 4))
                ep.append(66 - sum(ep))
                
                eo = []
                for i in range(11):
                    eo.append(self.get_bits(data, 113 + i, 1))
                eo.append((2 - (sum(eo) % 2)) % 2)
                
                # Check if solved
                is_solved = (cp == list(range(8)) and 
                            co == [0] * 8 and 
                            ep == list(range(12)) and 
                            eo == [0] * 12)
                
                return {
                    "type": "FACELETS",
                    "serial": serial,
                    "is_solved": is_solved,
                    "corner_permutation": cp,
                    "corner_orientation": co,
                    "edge_permutation": ep,
                    "edge_orientation": eo
                }
            
            elif event_type == 0xEF:  # BATTERY
                battery_level = self.get_bits(data, 8 + data_length * 8, 8)
                return {
                    "type": "BATTERY",
                    "level": min(battery_level, 100)
                }
            
            elif event_type == 0xEC:  # GYRO
                qw = self.get_bits(data, 16, 16)
                qx = self.get_bits(data, 32, 16)
                qy = self.get_bits(data, 48, 16)
                qz = self.get_bits(data, 64, 16)
                
                def decode_q(val):
                    sign = 1 - (val >> 15) * 2
                    return sign * (val & 0x7FFF) / 0x7FFF
                
                return {
                    "type": "GYRO",
                    "quaternion": {
                        "w": decode_q(qw),
                        "x": decode_q(qx),
                        "y": decode_q(qy),
                        "z": decode_q(qz)
                    }
                }
            
            return None
            
        except Exception as e:
            return None


class GanCubeTracker:
    """Real-time cube tracker application."""
    
    def __init__(self, address: str, mac: str):
        self.address = address
        self.decoder = GanCubeDecoder(mac)
        self.client = None
        self.running = False
        self.show_gyro = False  # Set True to see gyro data
    
    def on_notification(self, sender, data: bytearray):
        """Handle incoming BLE notifications."""
        result = self.decoder.parse_message(bytes(data))
        
        if result is None:
            return
        
        timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        
        if result["type"] == "MOVE":
            # Big visible move output!
            move = result["move"]
            face = result["face_name"]
            colour = result["face_colour"]
            direction = result["direction"]
            count = result["move_count"]
            
            print(f"\n  [{timestamp}] MOVE #{count}: {move:3}")
            print(f"             Face: {face} ({colour}) - {direction}")
            print(f"             History: {' '.join(self.decoder.moves_history[-10:])}")
        
        elif result["type"] == "FACELETS":
            if result["is_solved"]:
                print(f"\n  [{timestamp}] *** CUBE SOLVED! ***")
        
        elif result["type"] == "BATTERY":
            print(f"\n  [{timestamp}] Battery: {result['level']}%")
        
        elif result["type"] == "GYRO" and self.show_gyro:
            q = result["quaternion"]
            print(f"  GYRO: w={q['w']:.2f} x={q['x']:.2f} y={q['y']:.2f} z={q['z']:.2f}", end='\r')
    
    async def request_battery(self):
        """Request battery level from cube."""
        if self.client and self.client.is_connected:
            # Battery request command for Gen4
            cmd = bytes([0xDD, 0x04, 0x00, 0xEF, 0x00, 0x00] + [0] * 14)
            
            # Encrypt command
            key = self.decoder._key
            iv = self.decoder._iv
            
            result = bytearray(cmd)
            cipher = AES.new(key, AES.MODE_CBC, iv)
            chunk = cipher.encrypt(bytes(result[0:16]))
            result[0:16] = chunk
            if len(result) > 16:
                cipher = AES.new(key, AES.MODE_CBC, iv)
                chunk = cipher.encrypt(bytes(result[len(result)-16:]))
                result[len(result)-16:] = chunk
            
            try:
                await self.client.write_gatt_char(CHAR_COMMAND, bytes(result))
            except Exception as e:
                print(f"  Could not request battery: {e}")
    
    async def run(self):
        """Main run loop."""
        print("=" * 60)
        print("  GAN i Carry3 Live Tracker")
        print("=" * 60)
        print(f"  Connecting to {self.address}...")
        
        try:
            self.client = BleakClient(self.address, timeout=30.0)
            await self.client.connect()
            
            if not self.client.is_connected:
                print("  Failed to connect!")
                return
            
            print(f"  Connected!")
            print("=" * 60)
            print("  Turn your cube to see moves!")
            print("  Press Ctrl+C to stop")
            print("=" * 60)
            
            # Subscribe to notifications
            await self.client.start_notify(CHAR_STATE, self.on_notification)
            
            # Request initial battery level
            await asyncio.sleep(1)
            await self.request_battery()
            
            # Keep running
            self.running = True
            while self.running and self.client.is_connected:
                await asyncio.sleep(0.1)
        
        except KeyboardInterrupt:
            print("\n\n  Stopping...")
        
        except Exception as e:
            print(f"  Error: {e}")
        
        finally:
            if self.client and self.client.is_connected:
                await self.client.stop_notify(CHAR_STATE)
                await self.client.disconnect()
            
            print("\n" + "=" * 60)
            print("  SESSION SUMMARY")
            print("=" * 60)
            print(f"  Total moves: {self.decoder.move_count}")
            if self.decoder.moves_history:
                print(f"  All moves: {' '.join(self.decoder.moves_history)}")
            print("=" * 60)


async def scan_for_cube():
    """Scan for GAN cubes if address unknown."""
    print("Scanning for GAN cubes...")
    devices = await BleakScanner.discover(timeout=10.0, return_adv=True)
    
    for address, (device, adv) in devices.items():
        name = device.name or adv.local_name or ""
        if "GAN" in name.upper() or "CARRY" in name.upper():
            print(f"  Found: {name} at {address}")
            return address, name
    
    return None, None


async def main():
    global CUBE_ADDRESS, CUBE_MAC
    
    print("\n  Wake up your cube by giving it a twist!")
    print("  Waiting 3 seconds...\n")
    await asyncio.sleep(3)
    
    # Use configured address or scan
    if not CUBE_ADDRESS:
        address, name = await scan_for_cube()
        if not address:
            print("No GAN cube found! Make sure it's awake (twist it).")
            return
        CUBE_ADDRESS = address
        CUBE_MAC = address  # Use address as MAC for now
    
    tracker = GanCubeTracker(CUBE_ADDRESS, CUBE_MAC)
    await tracker.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

