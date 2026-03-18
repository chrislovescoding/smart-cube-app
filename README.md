# Smart Cube App

Real-time move tracking, 3D visualization, and automatic solve timing for the **GAN i Carry3** smart Rubik's cube over Bluetooth.

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?logo=javascript&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r128-000000?logo=three.js&logoColor=white)
![Bluetooth](https://img.shields.io/badge/Bluetooth-BLE-0082FC?logo=bluetooth&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

---

## Features

**Desktop App (Python)**
- Connect to a GAN i Carry3 via Bluetooth Low Energy
- Decrypt and decode the GAN Gen4 protocol in real-time
- Track moves, battery level, and gyroscope orientation
- Capture raw BLE data for analysis

**Web App (Browser)**
- 3D cube visualization powered by Three.js with gyroscope-driven rotation
- Web Bluetooth API — connect directly from Chrome/Edge
- Automatic speedcube timer with scramble detection and solve recognition
- Move history and session tracking
- Modern dark-themed responsive UI

## Quick Start

### Desktop (Python)

```bash
# Install dependencies
pip install bleak pycryptodome

# Run the tracker
python gan_cube_live.py
```

Or just double-click **`run_cube_tracker.bat`**.

### Web App

```bash
cd website
python serve.py
```

Then open **http://localhost:8443** in Chrome or Edge (Web Bluetooth required).

> **Tip:** Twist the cube once to wake it up before connecting.

## Project Structure

```
.
├── gan_cube_live.py          # Main app — live move tracking
├── gan_cube_decoder.py       # AES decryption & GAN protocol parser
├── discover_cube.py          # Bluetooth device scanner
├── capture_moves.py          # Raw BLE data capture utility
├── analyse_data.py           # Data pattern analysis tool
├── requirements.txt          # Python dependencies
├── run_cube_tracker.bat      # One-click launcher (Windows)
│
├── website/
│   ├── index.html            # Web UI entry point
│   ├── app.js                # Timer state machine & app logic
│   ├── cube.js               # 2D cube state management
│   ├── cube3d.js             # Three.js 3D visualization
│   ├── gan-bluetooth.js      # Web Bluetooth connection handler
│   ├── serve.py              # Local dev server (port 8443)
│   └── start_server.bat      # Server launcher
│
└── gan-lib-reference/        # Reference TypeScript library (MIT)
```

## How It Works

### Bluetooth Protocol

The GAN i Carry3 uses **AES-128-CBC** encrypted BLE communication. The app:

1. Derives encryption keys by XOR-ing a base key/IV with the cube's MAC address
2. Subscribes to BLE characteristics for state notifications
3. Decrypts incoming packets and parses them by message type

### Message Types

| Type | Description |
|------|-------------|
| `0x01` | Move event — which face, which direction |
| `0xED` | Full cube state (54 facelets) |
| `0xEF` | Battery level |
| `0xEC` | Gyroscope orientation (quaternion) |

### Timer State Machine (Web App)

```
IDLE → SCRAMBLING → READY → SOLVING → SOLVED
                                        ↓
                                      IDLE
```

The timer auto-detects scrambling, starts on the first post-scramble move, and stops when the cube is solved.

## Requirements

- **Python 3.10+** with `bleak` and `pycryptodome`
- **Windows 10/11** with Bluetooth
- **Chrome or Edge** for the web app (Web Bluetooth API)

## Acknowledgements

- GAN protocol reverse engineering: [afedotov/gan-web-bluetooth](https://github.com/afedotov/gan-web-bluetooth)
- BLE library: [bleak](https://github.com/hbldh/bleak)

## License

MIT
