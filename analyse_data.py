"""
Analyse captured GAN cube data to find patterns.
"""

import sys
from collections import Counter

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')


def load_captured_data(filename="captured_moves.txt"):
    """Load captured data from file."""
    data = []
    with open(filename, "r") as f:
        for line in f:
            line = line.strip()
            # Look for hex data lines (40 hex chars = 20 bytes)
            if "] " in line and len(line.split("] ")[1]) == 40:
                parts = line.split("] ")
                timestamp = parts[0][1:]  # Remove leading [
                hex_data = parts[1]
                data.append({
                    "timestamp": timestamp,
                    "hex": hex_data,
                    "bytes": bytes.fromhex(hex_data)
                })
    return data


def analyse_patterns(data):
    """Look for patterns in the captured data."""
    print(f"Total messages captured: {len(data)}")
    print("=" * 60)
    
    # Find repeated messages
    hex_counter = Counter(entry["hex"] for entry in data)
    
    print("\nMost common messages (potential 'idle' or 'status' packets):")
    print("-" * 60)
    for hex_val, count in hex_counter.most_common(10):
        percentage = count / len(data) * 100
        print(f"  Count: {count:5} ({percentage:5.1f}%) | {hex_val}")
    
    # Look for unique messages (likely move data)
    unique_messages = [hex_val for hex_val, count in hex_counter.items() if count == 1]
    print(f"\nUnique messages (appeared only once): {len(unique_messages)}")
    
    # Analyse byte positions
    print("\n" + "=" * 60)
    print("BYTE POSITION ANALYSIS")
    print("=" * 60)
    print("Looking for bytes that stay constant (could indicate structure)...")
    
    # Check variance at each byte position
    num_bytes = 20
    for pos in range(num_bytes):
        values_at_pos = [entry["bytes"][pos] for entry in data]
        unique_vals = set(values_at_pos)
        most_common_vals = Counter(values_at_pos).most_common(3)
        
        if len(unique_vals) <= 5:
            print(f"  Byte {pos:2}: {len(unique_vals):3} unique values - {[hex(v) for v in list(unique_vals)[:5]]}")
        elif len(unique_vals) > 200:
            print(f"  Byte {pos:2}: {len(unique_vals):3} unique values (highly variable - likely encrypted)")
    
    # Look for XOR relationships or simple patterns
    print("\n" + "=" * 60)
    print("LOOKING FOR PATTERNS IN FIRST vs LAST MESSAGES")
    print("=" * 60)
    
    if len(data) >= 2:
        first = data[0]["bytes"]
        last = data[-1]["bytes"]
        
        print(f"First: {data[0]['hex']}")
        print(f"Last:  {data[-1]['hex']}")
        
        xor_result = bytes(a ^ b for a, b in zip(first, last))
        print(f"XOR:   {xor_result.hex()}")
    
    # Check for incrementing counters
    print("\n" + "=" * 60)
    print("FIRST 10 MESSAGES")
    print("=" * 60)
    
    for i, entry in enumerate(data[:10]):
        print(f"  {i+1}. {entry['hex']}")
    
    print("\n" + "=" * 60)
    print("ANALYSIS SUMMARY")
    print("=" * 60)
    print("""
Based on the analysis:
- All bytes appear highly variable -> likely AES encrypted
- Repeated messages -> probably 'idle' or 'heartbeat' packets
- 20 bytes = likely AES-128 (16 bytes) + 4 bytes counter/checksum

GOOD NEWS: Libraries exist that have already decoded this!
- gan-web-bluetooth (JavaScript)
- gan-i3-356-bluetooth (JavaScript)

Check these for the decryption keys and algorithm.
    """)
    
    return hex_counter


if __name__ == "__main__":
    print("GAN Cube Data Analyser")
    print("=" * 60)
    
    try:
        data = load_captured_data()
        analyse_patterns(data)
    except FileNotFoundError:
        print("No captured_moves.txt found. Run capture_moves.py first!")
    except Exception as e:
        print(f"Error: {e}")
