"""
GAN i Carry3 Move Capture Script
Subscribes to move notifications and logs raw data.
"""

import asyncio
import sys
from datetime import datetime
from bleak import BleakClient
from bleak.exc import BleakError

# Fix Windows console encoding
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Your cube's address (from discovery)
CUBE_ADDRESS = "E4:66:E5:03:E6:5C"

# GAN Cube characteristic UUIDs (discovered)
CHAR_BATTERY = "0000fff4-0000-1000-8000-00805f9b34fb"
CHAR_STATE = "0000fff5-0000-1000-8000-00805f9b34fb"
CHAR_NOTIFY = "0000fff6-0000-1000-8000-00805f9b34fb"
CHAR_KEY = "0000fff7-0000-1000-8000-00805f9b34fb"

# Also try this characteristic from the other service
CHAR_FEE1 = "0000fee1-0000-1000-8000-00805f9b34fb"

# Store captured data for analysis
captured_data = []
disconnected = False


def notification_handler(sender, data: bytearray):
    """Handle incoming notifications from the cube."""
    timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
    hex_data = data.hex()
    byte_list = list(data)
    
    print(f"[{timestamp}] Received {len(data)} bytes:")
    print(f"  Hex: {hex_data}")
    print(f"  Bytes: {byte_list}")
    print()
    
    captured_data.append({
        "timestamp": timestamp,
        "hex": hex_data,
        "bytes": byte_list
    })


def disconnection_callback(client):
    """Called when the device disconnects."""
    global disconnected
    print("\n[!] Cube disconnected!")
    disconnected = True


async def try_read_char(client, uuid, name):
    """Try to read a characteristic, handling errors gracefully."""
    try:
        if client.is_connected:
            value = await client.read_gatt_char(uuid)
            return value
    except BleakError as e:
        print(f"  Could not read {name}: {e}")
    except Exception as e:
        print(f"  Error reading {name}: {e}")
    return None


async def main():
    global disconnected
    
    print(f"Connecting to GAN Cube at {CUBE_ADDRESS}...")
    print("=" * 60)
    
    client = BleakClient(
        CUBE_ADDRESS, 
        timeout=30.0,
        disconnected_callback=disconnection_callback
    )
    
    try:
        await client.connect()
        print(f"Connected: {client.is_connected}")
        
        # Small delay to let connection stabilise
        await asyncio.sleep(0.5)
        
        if not client.is_connected:
            print("Connection lost immediately!")
            return
        
        # List all services
        print("\nAvailable services:")
        for service in client.services:
            print(f"  {service.uuid}: {service.description}")
        
        print("\nTrying to read characteristics...")
        
        # Try reading each characteristic with delays
        battery = await try_read_char(client, CHAR_BATTERY, "battery")
        if battery:
            print(f"  Battery: {battery.hex()} = {list(battery)}")
        
        await asyncio.sleep(0.2)
        
        if not client.is_connected:
            print("Disconnected after battery read")
            return
        
        key = await try_read_char(client, CHAR_KEY, "key")
        if key:
            print(f"  Key: {key.hex()}")
        
        await asyncio.sleep(0.2)
        
        state = await try_read_char(client, CHAR_STATE, "state")
        if state:
            print(f"  State: {state.hex()}")
        
        if not client.is_connected:
            print("Disconnected!")
            return
        
        print("\n" + "=" * 60)
        print("Subscribing to move notifications...")
        print("Turn your cube! Press Ctrl+C to stop.")
        print("=" * 60 + "\n")
        
        # Subscribe to notifications
        try:
            await client.start_notify(CHAR_NOTIFY, notification_handler)
            print("Subscribed to notifications successfully!")
        except Exception as e:
            print(f"Could not subscribe: {e}")
            return
        
        # Keep running until interrupted or disconnected
        try:
            while client.is_connected and not disconnected:
                await asyncio.sleep(0.5)
        except KeyboardInterrupt:
            print("\n\nStopping...")
        
        if client.is_connected:
            await client.stop_notify(CHAR_NOTIFY)
        
    except Exception as e:
        print(f"Error: {e}")
    
    finally:
        if client.is_connected:
            await client.disconnect()
    
    # Print summary
    print("\n" + "=" * 60)
    print(f"CAPTURE SUMMARY: {len(captured_data)} notifications received")
    print("=" * 60)
    
    if captured_data:
        print("\nAll captured data:")
        for i, entry in enumerate(captured_data):
            print(f"  {i+1}. [{entry['timestamp']}] {entry['hex']}")
        
        # Save to file
        with open("captured_moves.txt", "w") as f:
            f.write("GAN i Carry3 Captured Move Data\n")
            f.write("=" * 60 + "\n\n")
            for entry in captured_data:
                f.write(f"[{entry['timestamp']}] {entry['hex']}\n")
                f.write(f"  Bytes: {entry['bytes']}\n\n")
        
        print("\nData saved to captured_moves.txt")


if __name__ == "__main__":
    asyncio.run(main())
