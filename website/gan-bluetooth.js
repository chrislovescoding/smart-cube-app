/**
 * GAN Cube Bluetooth Connection
 * Based on gan-web-bluetooth library by afedotov
 * https://github.com/afedotov/gan-cube-sample
 */

// Facelets mapping for converting CP/CO/EP/EO to Kociemba notation
const CORNER_FACELET_MAP = [
    [8, 9, 20],   // URF
    [6, 18, 38],  // UFL
    [0, 36, 47],  // ULB
    [2, 45, 11],  // UBR
    [29, 26, 15], // DFR
    [27, 44, 24], // DLF
    [33, 53, 42], // DBL
    [35, 17, 51]  // DRB
];

const EDGE_FACELET_MAP = [
    [5, 10],  // UR
    [7, 19],  // UF
    [3, 37],  // UL
    [1, 46],  // UB
    [32, 16], // DR
    [28, 25], // DF
    [30, 43], // DL
    [34, 52], // DB
    [23, 12], // FR
    [21, 41], // FL
    [50, 39], // BL
    [48, 14]  // BR
];

/**
 * Convert CP/CO/EP/EO to Kociemba facelets string
 * Returns 54-character string like "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB"
 */
function toKociembaFacelets(cp, co, ep, eo) {
    const faces = "URFDLB";
    const facelets = [];
    
    // Initialise with solved state
    for (let i = 0; i < 54; i++) {
        facelets[i] = faces[Math.floor(i / 9)];
    }
    
    // Apply corner permutation/orientation
    for (let i = 0; i < 8; i++) {
        for (let p = 0; p < 3; p++) {
            facelets[CORNER_FACELET_MAP[i][(p + co[i]) % 3]] = 
                faces[Math.floor(CORNER_FACELET_MAP[cp[i]][p] / 9)];
        }
    }
    
    // Apply edge permutation/orientation
    for (let i = 0; i < 12; i++) {
        for (let p = 0; p < 2; p++) {
            facelets[EDGE_FACELET_MAP[i][(p + eo[i]) % 2]] = 
                faces[Math.floor(EDGE_FACELET_MAP[ep[i]][p] / 9)];
        }
    }
    
    return facelets.join('');
}

class GanCubeConnection {
    constructor() {
        this.SERVICE_UUID = '00000010-0000-fff7-fff6-fff5fff4fff0';
        this.CHAR_COMMAND = '0000fff5-0000-1000-8000-00805f9b34fb';
        this.CHAR_STATE = '0000fff6-0000-1000-8000-00805f9b34fb';
        
        this.GAN_KEY = new Uint8Array([
            0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07,
            0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53
        ]);
        this.GAN_IV = new Uint8Array([
            0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27,
            0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43
        ]);
        
        this.device = null;
        this.commandChar = null;
        this.key = null;
        this.iv = null;
        
        // Two serial trackers (like the reference library)
        this.serial = -1;        // Current/latest serial from cube
        this.lastSerial = -1;    // Last successfully processed serial
        this.lastLocalTimestamp = null;
        
        // FIFO move buffer
        this.moveBuffer = [];
        
        // Callbacks
        this.onMove = null;
        this.onFacelets = null;  // Called with full cube state for sync verification
        this.onGyro = null;      // Called with orientation quaternion
        this.onBattery = null;
        this.onConnect = null;
        this.onDisconnect = null;
        
        // Face mappings
        this.FACES = 'URFDLB';
        this.FACE_MAP = { 2: 0, 32: 1, 8: 2, 1: 3, 16: 4, 4: 5 };
        this.HISTORY_FACE_MAP = [1, 5, 3, 0, 4, 2];
    }
    
    async connect() {
        this.device = await navigator.bluetooth.requestDevice({
            filters: [{ namePrefix: 'GAN' }],
            optionalServices: [this.SERVICE_UUID]
        });
        
        console.log('[BT] Device:', this.device.name);
        
        const mac = this.extractMac(this.device.name);
        console.log('[BT] MAC:', mac);
        this.generateKeys(mac);
        
        this.device.addEventListener('gattserverdisconnected', () => {
            if (this.onDisconnect) this.onDisconnect();
        });
        
        const server = await this.device.gatt.connect();
        const service = await server.getPrimaryService(this.SERVICE_UUID);
        
        this.commandChar = await service.getCharacteristic(this.CHAR_COMMAND);
        const stateChar = await service.getCharacteristic(this.CHAR_STATE);
        
        await stateChar.startNotifications();
        stateChar.addEventListener('characteristicvaluechanged', (e) => this.handleNotification(e));
        
        if (this.onConnect) this.onConnect(this.device.name);
    }
    
    extractMac(name) {
        const match = name.match(/_([A-F0-9]{4})$/i);
        if (match) {
            const suffix = match[1].toUpperCase();
            return `E4:66:E5:03:${suffix.slice(0,2)}:${suffix.slice(2,4)}`;
        }
        return 'E4:66:E5:03:E6:5C';
    }
    
    generateKeys(mac) {
        const macBytes = mac.split(':').map(b => parseInt(b, 16));
        const salt = [...macBytes].reverse();
        
        this.key = new Uint8Array(this.GAN_KEY);
        this.iv = new Uint8Array(this.GAN_IV);
        
        for (let i = 0; i < 6; i++) {
            this.key[i] = (this.GAN_KEY[i] + salt[i]) % 0xFF;
            this.iv[i] = (this.GAN_IV[i] + salt[i]) % 0xFF;
        }
    }
    
    decrypt(data) {
        const result = new Uint8Array(data);
        if (result.length > 16) {
            const chunk2 = new aesjs.ModeOfOperation.cbc(this.key, this.iv);
            result.set(chunk2.decrypt(result.slice(result.length - 16)), result.length - 16);
        }
        const chunk1 = new aesjs.ModeOfOperation.cbc(this.key, this.iv);
        result.set(chunk1.decrypt(result.slice(0, 16)), 0);
        return result;
    }
    
    encrypt(data) {
        const result = new Uint8Array(data);
        const chunk1 = new aesjs.ModeOfOperation.cbc(this.key, this.iv);
        result.set(chunk1.encrypt(result.slice(0, 16)), 0);
        if (result.length > 16) {
            const chunk2 = new aesjs.ModeOfOperation.cbc(this.key, this.iv);
            result.set(chunk2.encrypt(result.slice(result.length - 16)), result.length - 16);
        }
        return result;
    }
    
    getBits(data, startBit, length, littleEndian = false) {
        const bits = Array.from(data).map(b => b.toString(2).padStart(8, '0')).join('');
        if (length <= 8) {
            return parseInt(bits.slice(startBit, startBit + length), 2);
        }
        const byteCount = length / 8;
        const bytes = [];
        for (let i = 0; i < byteCount; i++) {
            bytes.push(parseInt(bits.slice(startBit + i * 8, startBit + (i + 1) * 8), 2));
        }
        if (littleEndian) bytes.reverse();
        let result = 0;
        for (const b of bytes) result = (result << 8) | b;
        return result;
    }
    
    /**
     * Request full facelets state from cube
     */
    async requestFacelets() {
        if (!this.commandChar) return;
        const cmd = new Uint8Array(20).fill(0);
        cmd.set([0xDD, 0x04, 0x00, 0xED, 0x00, 0x00]);
        try {
            await this.commandChar.writeValue(this.encrypt(cmd));
            console.log('[BT] Requested facelets');
        } catch (e) {
            console.warn('[BT] Facelets request failed:', e);
        }
    }
    
    /**
     * Request battery level from cube
     */
    async requestBattery() {
        if (!this.commandChar) return;
        const cmd = new Uint8Array(20).fill(0);
        cmd.set([0xDD, 0x04, 0x00, 0xEF, 0x00, 0x00]);
        try {
            await this.commandChar.writeValue(this.encrypt(cmd));
        } catch (e) {
            console.warn('[BT] Battery request failed:', e);
        }
    }
    
    /**
     * Reset cube internal state to solved
     */
    async resetCubeState() {
        if (!this.commandChar) return;
        const cmd = new Uint8Array(20).fill(0);
        cmd.set([0xD2, 0x0D, 0x05, 0x39, 0x77, 0x00, 0x00, 0x01, 0x23, 0x45, 0x67, 0x89, 0xAB, 0x00, 0x00, 0x00]);
        try {
            await this.commandChar.writeValue(this.encrypt(cmd));
            console.log('[BT] Reset cube state');
        } catch (e) {
            console.warn('[BT] Reset failed:', e);
        }
    }

    /**
     * Request move history from cube
     * Key insight: request from bufferHead.serial, history goes backwards
     */
    async requestMoveHistory(serial, count) {
        if (!this.commandChar) return;
        
        // Align serial to odd (cube firmware quirk)
        if (serial % 2 === 0) serial = (serial - 1) & 0xFF;
        // Align count to even
        if (count % 2 === 1) count++;
        // Don't overflow past 0
        count = Math.min(count, serial + 1);
        
        console.log('[BT] Requesting history: serial=' + serial + ', count=' + count);
        
        const cmd = new Uint8Array(20).fill(0);
        cmd.set([0xD1, 0x04, serial, 0, count, 0]);
        
        try {
            await this.commandChar.writeValue(this.encrypt(cmd));
        } catch (e) {
            // Suppress GATT errors - will retry on next move
        }
    }
    
    /**
     * Check if serial fits in range (start, end) - circular modulo 256
     */
    isSerialInRange(start, end, serial, closedStart = false, closedEnd = false) {
        return ((end - start) & 0xFF) >= ((serial - start) & 0xFF)
            && (closedStart || ((start - serial) & 0xFF) > 0)
            && (closedEnd || ((end - serial) & 0xFF) > 0);
    }
    
    /**
     * Inject missed move into buffer (from history response)
     */
    injectMissedMove(move) {
        if (this.moveBuffer.length > 0) {
            const bufferHead = this.moveBuffer[0];
            
            // Skip if already in buffer
            if (this.moveBuffer.some(m => m.serial === move.serial)) return;
            
            // Skip if not in the gap range
            if (!this.isSerialInRange(this.lastSerial, bufferHead.serial, move.serial)) return;
            
            // Only insert if it's exactly bufferHead - 1
            if (move.serial === ((bufferHead.serial - 1) & 0xFF)) {
                this.moveBuffer.unshift(move);
                console.log('[BT] Injected: #' + move.serial + ' ' + move.move);
            }
        } else {
            // Buffer empty - insert if in range (lastSerial, serial]
            if (this.isSerialInRange(this.lastSerial, this.serial, move.serial, false, true)) {
                this.moveBuffer.unshift(move);
                console.log('[BT] Injected (empty): #' + move.serial + ' ' + move.move);
            }
        }
    }
    
    /**
     * Evict moves from buffer - the core logic
     * Returns array of moves to fire
     */
    async evictMoveBuffer(requestHistory = false) {
        const evicted = [];
        
        while (this.moveBuffer.length > 0) {
            const bufferHead = this.moveBuffer[0];
            const diff = this.lastSerial === -1 ? 1 : (bufferHead.serial - this.lastSerial) & 0xFF;
            
            if (diff > 1 && diff < 128) {
                // Gap detected - request history from bufferHead going backwards
                if (requestHistory) {
                    await this.requestMoveHistory(bufferHead.serial, diff);
                }
                break;
            } else if (diff === 1 || this.lastSerial === -1) {
                // Next in sequence - evict it!
                this.moveBuffer.shift();
                this.lastSerial = bufferHead.serial;
                evicted.push(bufferHead);
            } else {
                // diff === 0 or negative - duplicate/old, discard
                this.moveBuffer.shift();
            }
        }
        
        // Safety: disconnect if buffer grows too large
        if (this.moveBuffer.length > 16) {
            console.error('[BT] Buffer overflow - disconnecting');
            this.device?.gatt?.disconnect();
        }
        
        return evicted;
    }
    
    /**
     * Parse facelets state from data (CP/CO/EP/EO)
     */
    parseFaceletsState(data) {
        const cp = [];
        const co = [];
        const ep = [];
        const eo = [];
        
        // Corners (bits 32-52 for CP, bits 53-66 for CO)
        for (let i = 0; i < 7; i++) {
            cp.push(this.getBits(data, 32 + i * 3, 3));
            co.push(this.getBits(data, 53 + i * 2, 2));
        }
        // 8th corner/edge derived from sum
        cp.push(28 - cp.reduce((a, b) => a + b, 0));
        co.push((3 - (co.reduce((a, b) => a + b, 0) % 3)) % 3);
        
        // Edges (bits 69-112 for EP, bits 113-123 for EO)
        for (let i = 0; i < 11; i++) {
            ep.push(this.getBits(data, 69 + i * 4, 4));
            eo.push(this.getBits(data, 113 + i, 1));
        }
        ep.push(66 - ep.reduce((a, b) => a + b, 0));
        eo.push((2 - (eo.reduce((a, b) => a + b, 0) % 2)) % 2);
        
        return { cp, co, ep, eo };
    }

    async handleNotification(event) {
        try {
            const encrypted = new Uint8Array(event.target.value.buffer);
            const data = this.decrypt(encrypted);
            const timestamp = performance.now();
            
            const eventType = data[0];
            const dataLength = data[1];
            
            if (eventType === 0x01) {
                // MOVE event
                if (this.lastSerial === -1) return; // Wait for init
                
                this.lastLocalTimestamp = timestamp;
                const cubeTimestamp = this.getBits(data, 16, 32, true);
                const serial = this.serial = this.getBits(data, 48, 16, true);
                
                const direction = this.getBits(data, 64, 2);
                const faceCode = this.getBits(data, 66, 6);
                const faceIndex = this.FACE_MAP[faceCode];
                
                if (faceIndex === undefined) return;
                
                let move = this.FACES[faceIndex];
                if (direction === 1) move += "'";
                
                console.log('[BT] Move: #' + serial + ' ' + move);
                
                // Push to buffer
                this.moveBuffer.push({
                    serial,
                    move,
                    timestamp,
                    cubeTimestamp
                });
                
                // Evict what we can
                const evicted = await this.evictMoveBuffer(true);
                
                // Fire evicted moves
                for (const m of evicted) {
                    console.log('[BT] Fire: #' + m.serial + ' ' + m.move);
                    if (this.onMove) {
                        this.onMove({ move: m.move, serial: m.serial });
                    }
                }
                
            } else if (eventType === 0xD1) {
                // MOVE_HISTORY response
                const startSerial = this.getBits(data, 16, 8);
                const count = (dataLength - 1) * 2;
                
                console.log('[BT] History: start=' + startSerial + ', count=' + count);
                
                // Inject moves in reverse order (startSerial, startSerial-1, ...)
                for (let i = 0; i < count; i++) {
                    const faceIdx = this.HISTORY_FACE_MAP.indexOf(this.getBits(data, 24 + 4 * i, 3));
                    const direction = this.getBits(data, 27 + 4 * i, 1);
                    
                    if (faceIdx >= 0) {
                        let move = this.FACES[faceIdx];
                        if (direction === 1) move += "'";
                        const serial = (startSerial - i) & 0xFF;
                        
                        console.log('[BT] History move: #' + serial + ' ' + move);
                        
                        this.injectMissedMove({
                            serial,
                            move,
                            timestamp: performance.now(),
                            cubeTimestamp: null
                        });
                    }
                }
                
                // Try to evict after injection (no new history request)
                const evicted = await this.evictMoveBuffer(false);
                
                // Fire evicted moves
                for (const m of evicted) {
                    console.log('[BT] Fire: #' + m.serial + ' ' + m.move);
                    if (this.onMove) {
                        this.onMove({ move: m.move, serial: m.serial });
                    }
                }
                
            } else if (eventType === 0xED) {
                // FACELETS - periodic cube state broadcast
                const serial = this.serial = this.getBits(data, 16, 16, true);
                
                // Parse full cube state
                const state = this.parseFaceletsState(data);
                const facelets = toKociembaFacelets(state.cp, state.co, state.ep, state.eo);
                
                if (this.lastSerial === -1) {
                    // First facelets event - initialise
                    this.lastSerial = serial;
                    console.log('[BT] Initialised: serial=' + serial);
                    console.log('[BT] Facelets:', facelets);
                    
                    // Notify listener of initial state
                    if (this.onFacelets) {
                        this.onFacelets({ serial, facelets, state });
                    }
                } else {
                    // Check for missed moves using periodic facelets event
                    if (this.lastLocalTimestamp !== null && (performance.now() - this.lastLocalTimestamp) > 500) {
                        const diff = (serial - this.lastSerial) & 0xFF;
                        if (diff > 0 && diff < 128 && serial !== 0) {
                            console.log('[BT] Facelets detected missed moves: ' + diff);
                            const startSerial = this.moveBuffer.length > 0 
                                ? this.moveBuffer[0].serial 
                                : ((serial + 1) & 0xFF);
                            await this.requestMoveHistory(startSerial, diff + 1);
                        }
                    }
                    
                    // Always notify of facelets for sync verification
                    if (this.onFacelets) {
                        this.onFacelets({ serial, facelets, state });
                    }
                }
                
            } else if (eventType === 0xEC) {
                // GYRO - orientation quaternion
                const qw = this.getBits(data, 16, 16);
                const qx = this.getBits(data, 32, 16);
                const qy = this.getBits(data, 48, 16);
                const qz = this.getBits(data, 64, 16);
                
                // Convert to normalised quaternion (-1 to 1)
                const quaternion = {
                    x: (1 - (qx >> 15) * 2) * (qx & 0x7FFF) / 0x7FFF,
                    y: (1 - (qy >> 15) * 2) * (qy & 0x7FFF) / 0x7FFF,
                    z: (1 - (qz >> 15) * 2) * (qz & 0x7FFF) / 0x7FFF,
                    w: (1 - (qw >> 15) * 2) * (qw & 0x7FFF) / 0x7FFF
                };
                
                // Angular velocity
                const vx = this.getBits(data, 80, 4);
                const vy = this.getBits(data, 84, 4);
                const vz = this.getBits(data, 88, 4);
                
                const velocity = {
                    x: (1 - (vx >> 3) * 2) * (vx & 0x7),
                    y: (1 - (vy >> 3) * 2) * (vy & 0x7),
                    z: (1 - (vz >> 3) * 2) * (vz & 0x7)
                };
                
                if (this.onGyro) {
                    this.onGyro({ quaternion, velocity });
                }
                
            } else if (eventType === 0xEF) {
                // BATTERY
                const batteryLevel = Math.min(this.getBits(data, 8 + dataLength * 8, 8), 100);
                console.log('[BT] Battery:', batteryLevel + '%');
                if (this.onBattery) {
                    this.onBattery(batteryLevel);
                }
            }
            
        } catch (error) {
            console.error('[BT] Error:', error);
        }
    }
}

const ganCube = new GanCubeConnection();
