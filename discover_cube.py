"""
GAN i Carry3 Bluetooth Discovery Script
Scans for the cube and lists all GATT services and characteristics.
"""

import asyncio
import sys
from bleak import BleakScanner, BleakClient

# Fix Windows console encoding
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')


async def scan_for_cubes():
    """Scan for nearby Bluetooth devices, looking for GAN cubes."""
    print("Scanning for Bluetooth devices...")
    print("(Give your cube a twist to wake it up!)")
    print("-" * 50)
    
    devices = await BleakScanner.discover(timeout=10.0, return_adv=True)
    
    gan_cubes = []
    other_devices = []
    
    print(f"Found {len(devices)} devices:\n")
    
    for address, (device, adv_data) in devices.items():
        name = device.name or adv_data.local_name or "Unknown"
        
        # Look for GAN-related names or manufacturer data
        is_gan = any(keyword in name.upper() for keyword in ["GAN", "CARRY", "CUBE", "MG", "AIM"])
        
        # Also check manufacturer data - GAN cubes often have specific patterns
        mfr_data = adv_data.manufacturer_data if adv_data else {}
        
        if is_gan:
            print(f"  [CUBE] {name}")
            print(f"         Address: {device.address}")
            print(f"         RSSI: {adv_data.rssi if adv_data else 'N/A'} dBm")
            if mfr_data:
                print(f"         Manufacturer data: {mfr_data}")
            gan_cubes.append(device)
        else:
            other_devices.append((name, device.address, adv_data.rssi if adv_data else None))
    
    # Print other devices for reference
    print("\nOther devices found:")
    for name, address, rssi in other_devices:
        rssi_str = f"{rssi} dBm" if rssi else "N/A"
        print(f"  {name:30} | {address} | {rssi_str}")
    
    print("-" * 50)
    return gan_cubes, other_devices


async def explore_services(address: str):
    """Connect to a device and list all its GATT services and characteristics."""
    print(f"\nConnecting to {address}...")
    print("(This may take a few seconds...)")
    
    try:
        async with BleakClient(address, timeout=30.0) as client:
            print(f"Connected: {client.is_connected}")
            print("\n" + "=" * 60)
            print("GATT SERVICES AND CHARACTERISTICS")
            print("=" * 60)
            
            for service in client.services:
                print(f"\n[SERVICE] {service.uuid}")
                print(f"   Description: {service.description or 'Unknown'}")
                
                for char in service.characteristics:
                    props = ", ".join(char.properties)
                    print(f"\n   [CHAR] {char.uuid}")
                    print(f"      Handle: {char.handle}")
                    print(f"      Properties: {props}")
                    
                    # Try to read the value if readable
                    if "read" in char.properties:
                        try:
                            value = await client.read_gatt_char(char.uuid)
                            print(f"      Value (hex): {value.hex()}")
                            print(f"      Value (bytes): {list(value)}")
                            # Try to decode as string if it looks like text
                            try:
                                text = value.decode('utf-8')
                                if text.isprintable():
                                    print(f"      Value (text): {text}")
                            except:
                                pass
                        except Exception as e:
                            print(f"      Value: <could not read: {e}>")
                    
                    # List descriptors
                    for descriptor in char.descriptors:
                        print(f"      [DESC] {descriptor.uuid}")
            
            print("\n" + "=" * 60)
            print("Discovery complete!")
            print("=" * 60)
            
            # Return services for further analysis
            return client.services
            
    except Exception as e:
        print(f"Error connecting: {e}")
        return None


async def main():
    # Step 1: Scan for cubes
    cubes, all_devices = await scan_for_cubes()
    
    if not cubes:
        print("\n[!] No GAN cubes found by name.")
        print("\nThe cube might have a different name. Looking at the devices above,")
        print("your cube is likely one with a strong signal (RSSI close to 0).")
        print("\nTry these options:")
        print("  1. Enter a device address from the list above")
        print("  2. Press Enter to exit")
        
        address = input("\nDevice address: ").strip()
        
        if address:
            await explore_services(address)
        return
    
    # Step 2: Let user choose if multiple cubes found
    if len(cubes) == 1:
        chosen = cubes[0]
    else:
        print("\nMultiple cubes found! Choose one:")
        for i, cube in enumerate(cubes):
            print(f"  {i + 1}. {cube.name} ({cube.address})")
        
        choice = int(input("Enter number: ")) - 1
        chosen = cubes[choice]
    
    print(f"\nSelected: {chosen.name}")
    
    # Step 3: Explore its services
    await explore_services(chosen.address)


if __name__ == "__main__":
    asyncio.run(main())
