"""
GAN i Carry3 Cube Decoder
Decrypts and parses cube messages using AES-128-CBC.

Based on reverse engineering from: https://github.com/afedotov/gan-web-bluetooth
"""

import sys
from typing import Optional
from Crypto.Cipher import AES

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')


# GAN Gen4 encryption keys
GAN_KEY = bytes([0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 
                 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53])
GAN_IV = bytes([0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 
                0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43])


class GanCubeDecoder:
    """Decoder for GAN Gen4 smart cube protocol."""
    
    # Face names for moves
    FACES = "URFDLB"
    
    def __init__(self, mac_address: str):
        """
        Initialise the decoder with the cube's MAC address.
        
        Args:
            mac_address: The cube's Bluetooth MAC address (e.g., "E4:66:E5:03:E6:5C")
        """
        # Parse MAC address and create salt (reversed bytes)
        mac_bytes = bytes([int(b, 16) for b in mac_address.split(":")])
        salt = bytes(reversed(mac_bytes))
        
        # Apply salt to key and IV (first 6 bytes)
        self._key = bytearray(GAN_KEY)
        self._iv = bytearray(GAN_IV)
        
        for i in range(6):
            self._key[i] = (GAN_KEY[i] + salt[i]) % 0xFF
            self._iv[i] = (GAN_IV[i] + salt[i]) % 0xFF
        
        self._key = bytes(self._key)
        self._iv = bytes(self._iv)
        
        print(f"Initialised decoder for MAC: {mac_address}")
        print(f"Salted key: {self._key.hex()}")
        print(f"Salted IV:  {self._iv.hex()}")
    
    def _decrypt_chunk(self, data: bytearray, offset: int) -> None:
        """Decrypt a 16-byte chunk in place using AES-128-CBC."""
        cipher = AES.new(self._key, AES.MODE_CBC, self._iv)
        chunk = cipher.decrypt(bytes(data[offset:offset + 16]))
        data[offset:offset + 16] = chunk
    
    def decrypt(self, data: bytes) -> bytes:
        """
        Decrypt a message from the cube.
        
        The GAN protocol uses a special double-decryption scheme:
        1. Decrypt the last 16 bytes
        2. Decrypt the first 16 bytes
        
        Args:
            data: Encrypted message bytes (20 bytes)
            
        Returns:
            Decrypted message bytes
        """
        if len(data) < 16:
            raise ValueError("Data must be at least 16 bytes")
        
        result = bytearray(data)
        
        # Decrypt chunk aligned to message end
        if len(result) > 16:
            self._decrypt_chunk(result, len(result) - 16)
        
        # Decrypt chunk aligned to message start
        self._decrypt_chunk(result, 0)
        
        return bytes(result)
    
    def get_bits(self, data: bytes, start_bit: int, length: int, 
                 little_endian: bool = False) -> int:
        """Extract arbitrary-length bit field from message."""
        # Convert to binary string
        bits = ''.join(format(b, '08b') for b in data)
        
        if length <= 8:
            return int(bits[start_bit:start_bit + length], 2)
        elif length in (16, 32):
            # Extract bytes and handle endianness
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
        """
        Parse an encrypted message from the cube.
        
        Args:
            encrypted_data: The raw encrypted bytes from BLE notification
            
        Returns:
            Parsed message dict or None if unknown message type
        """
        try:
            data = self.decrypt(encrypted_data)
            event_type = data[0]
            data_length = data[1] if len(data) > 1 else 0
            
            if event_type == 0x01:  # MOVE
                cube_timestamp = self.get_bits(data, 16, 32, little_endian=True)
                serial = self.get_bits(data, 48, 16, little_endian=True)
                direction = self.get_bits(data, 64, 2)
                face_code = self.get_bits(data, 66, 6)
                
                # Decode face from bit pattern
                face_map = {2: 0, 32: 1, 8: 2, 1: 3, 16: 4, 4: 5}  # U, R, F, D, L, B
                face = face_map.get(face_code, -1)
                
                if face >= 0:
                    move = self.FACES[face]
                    if direction == 1:
                        move += "'"
                    
                    return {
                        "type": "MOVE",
                        "serial": serial,
                        "face": face,
                        "direction": direction,
                        "move": move,
                        "cube_timestamp": cube_timestamp
                    }
            
            elif event_type == 0xED:  # FACELETS (periodic state update)
                serial = self.get_bits(data, 16, 16, little_endian=True)
                
                # Corner Permutation (CP) - 7 values, 3 bits each
                cp = []
                for i in range(7):
                    cp.append(self.get_bits(data, 32 + i * 3, 3))
                cp.append(28 - sum(cp))  # 8th corner derived
                
                # Corner Orientation (CO) - 7 values, 2 bits each
                co = []
                for i in range(7):
                    co.append(self.get_bits(data, 53 + i * 2, 2))
                co.append((3 - (sum(co) % 3)) % 3)  # 8th derived
                
                # Edge Permutation (EP) - 11 values, 4 bits each
                ep = []
                for i in range(11):
                    ep.append(self.get_bits(data, 69 + i * 4, 4))
                ep.append(66 - sum(ep))  # 12th edge derived
                
                # Edge Orientation (EO) - 11 values, 1 bit each
                eo = []
                for i in range(11):
                    eo.append(self.get_bits(data, 113 + i, 1))
                eo.append((2 - (sum(eo) % 2)) % 2)  # 12th derived
                
                return {
                    "type": "FACELETS",
                    "serial": serial,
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
                
                def decode_quaternion(val):
                    sign = 1 - (val >> 15) * 2
                    return sign * (val & 0x7FFF) / 0x7FFF
                
                return {
                    "type": "GYRO",
                    "quaternion": {
                        "w": decode_quaternion(qw),
                        "x": decode_quaternion(qx),
                        "y": decode_quaternion(qy),
                        "z": decode_quaternion(qz)
                    }
                }
            
            # Unknown message type - return raw decrypted data
            return {
                "type": "UNKNOWN",
                "event_type": hex(event_type),
                "raw_decrypted": data.hex()
            }
            
        except Exception as e:
            return {
                "type": "ERROR",
                "error": str(e),
                "raw_encrypted": encrypted_data.hex()
            }


def test_decoder():
    """Test the decoder with captured data."""
    # Your cube's MAC address
    mac = "E4:66:E5:03:E6:5C"
    decoder = GanCubeDecoder(mac)
    
    print("\n" + "=" * 60)
    print("DECODING CAPTURED DATA")
    print("=" * 60)
    
    # Load captured data
    try:
        with open("captured_moves.txt", "r") as f:
            lines = f.readlines()
    except FileNotFoundError:
        print("No captured_moves.txt found!")
        return
    
    decoded_count = 0
    move_count = 0
    
    for line in lines:
        line = line.strip()
        if "] " in line and len(line.split("] ")[1]) == 40:
            hex_data = line.split("] ")[1]
            encrypted = bytes.fromhex(hex_data)
            
            result = decoder.parse_message(encrypted)
            
            if result:
                decoded_count += 1
                
                if result["type"] == "MOVE":
                    move_count += 1
                    print(f"MOVE: {result['move']:3} | Serial: {result['serial']:5} | "
                          f"Timestamp: {result['cube_timestamp']}")
                
                elif result["type"] == "FACELETS":
                    print(f"FACELETS: Serial {result['serial']}")
                
                elif result["type"] == "GYRO":
                    q = result["quaternion"]
                    print(f"GYRO: w={q['w']:.3f} x={q['x']:.3f} y={q['y']:.3f} z={q['z']:.3f}")
                
                elif result["type"] == "BATTERY":
                    print(f"BATTERY: {result['level']}%")
                
                elif result["type"] == "UNKNOWN":
                    # Only show first few unknowns
                    if decoded_count <= 10:
                        print(f"UNKNOWN: type={result['event_type']} data={result['raw_decrypted'][:32]}...")
    
    print("\n" + "=" * 60)
    print(f"Decoded {decoded_count} messages, found {move_count} moves")
    print("=" * 60)


if __name__ == "__main__":
    test_decoder()



