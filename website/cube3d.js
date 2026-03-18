/**
 * 3D Rubik's Cube Visualiser with Gyroscope Support
 * Uses Three.js for rendering
 */

class Cube3D {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        if (!this.container) {
            console.error('[3D] Container not found:', containerId);
            return;
        }
        
        // Colour scheme (matching standard cube)
        this.COLOURS = {
            U: 0xffffff,  // White
            D: 0xffdd00,  // Yellow
            F: 0x00aa00,  // Green
            B: 0x0044ff,  // Blue
            R: 0xdd0000,  // Red
            L: 0xff8800,  // Orange
            X: 0x111111   // Internal (black)
        };
        
        // Cube state - each face is 9 colour letters
        this.state = {
            U: 'UUUUUUUUU',
            D: 'DDDDDDDDD',
            F: 'FFFFFFFFF',
            B: 'BBBBBBBBB',
            R: 'RRRRRRRRR',
            L: 'LLLLLLLLL'
        };
        
        // Three.js objects
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.cubeGroup = null;
        this.cubies = [];
        
        // Gyro smoothing
        this.targetQuaternion = new THREE.Quaternion();
        this.currentQuaternion = new THREE.Quaternion();
        this.referenceQuaternion = new THREE.Quaternion();  // For orientation reset
        this.referenceInverse = new THREE.Quaternion();
        this.hasReference = false;
        this.gyroEnabled = true;
        this.smoothing = 0.15;  // Lower = smoother but more lag
        
        // Mouse interaction for when gyro not available
        this.isDragging = false;
        this.previousMousePosition = { x: 0, y: 0 };
        
        this.init();
        this.animate();
    }
    
    init() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        
        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x1a1a2e);
        
        // Camera
        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
        this.camera.position.set(4, 3, 5);
        this.camera.lookAt(0, 0, 0);
        
        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.container.appendChild(this.renderer.domElement);
        
        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);
        
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(5, 10, 7);
        this.scene.add(directionalLight);
        
        const backLight = new THREE.DirectionalLight(0xffffff, 0.3);
        backLight.position.set(-5, -5, -5);
        this.scene.add(backLight);
        
        // Create cube group (for rotation)
        this.cubeGroup = new THREE.Group();
        this.scene.add(this.cubeGroup);
        
        // Build the 3x3x3 cube
        this.buildCube();
        
        // Mouse controls
        this.setupMouseControls();
        
        // Handle resize
        window.addEventListener('resize', () => this.onResize());
        
        console.log('[3D] Cube initialised');
    }
    
    buildCube() {
        const size = 0.95;  // Slightly less than 1 to show gaps
        const gap = 0.02;
        
        // Clear existing cubies
        this.cubies.forEach(cubie => this.cubeGroup.remove(cubie));
        this.cubies = [];
        
        // Create 27 cubies (3x3x3)
        for (let x = -1; x <= 1; x++) {
            for (let y = -1; y <= 1; y++) {
                for (let z = -1; z <= 1; z++) {
                    const cubie = this.createCubie(x, y, z, size);
                    cubie.position.set(x * (1 + gap), y * (1 + gap), z * (1 + gap));
                    cubie.userData = { x, y, z };
                    this.cubeGroup.add(cubie);
                    this.cubies.push(cubie);
                }
            }
        }
        
        this.updateStickers();
    }
    
    createCubie(x, y, z, size) {
        const geometry = new THREE.BoxGeometry(size, size, size);
        
        // Determine which faces are visible (on the outside)
        const materials = [];
        
        // Order: +X (R), -X (L), +Y (U), -Y (D), +Z (F), -Z (B)
        // Right face (+X)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: x === 1 ? this.COLOURS.R : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        // Left face (-X)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: x === -1 ? this.COLOURS.L : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        // Up face (+Y)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: y === 1 ? this.COLOURS.U : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        // Down face (-Y)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: y === -1 ? this.COLOURS.D : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        // Front face (+Z)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: z === 1 ? this.COLOURS.F : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        // Back face (-Z)
        materials.push(new THREE.MeshStandardMaterial({ 
            color: z === -1 ? this.COLOURS.B : this.COLOURS.X,
            roughness: 0.3,
            metalness: 0.1
        }));
        
        const mesh = new THREE.Mesh(geometry, materials);
        
        // Add black edges
        const edges = new THREE.EdgesGeometry(geometry);
        const line = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 2 })
        );
        mesh.add(line);
        
        return mesh;
    }
    
    /**
     * Update sticker colours based on current state
     */
    updateStickers() {
        // Map face positions to state indices
        // State index layout:
        //   0 1 2
        //   3 4 5
        //   6 7 8
        
        for (const cubie of this.cubies) {
            const { x, y, z } = cubie.userData;
            const materials = cubie.material;
            
            // Right face (+X, x=1)
            if (x === 1) {
                const idx = this.getFaceIndex('R', y, z);
                materials[0].color.setHex(this.COLOURS[this.state.R[idx]]);
            }
            
            // Left face (-X, x=-1)
            if (x === -1) {
                const idx = this.getFaceIndex('L', y, z);
                materials[1].color.setHex(this.COLOURS[this.state.L[idx]]);
            }
            
            // Up face (+Y, y=1)
            if (y === 1) {
                const idx = this.getFaceIndex('U', x, z);
                materials[2].color.setHex(this.COLOURS[this.state.U[idx]]);
            }
            
            // Down face (-Y, y=-1)
            if (y === -1) {
                const idx = this.getFaceIndex('D', x, z);
                materials[3].color.setHex(this.COLOURS[this.state.D[idx]]);
            }
            
            // Front face (+Z, z=1)
            if (z === 1) {
                const idx = this.getFaceIndex('F', x, y);
                materials[4].color.setHex(this.COLOURS[this.state.F[idx]]);
            }
            
            // Back face (-Z, z=-1)
            if (z === -1) {
                const idx = this.getFaceIndex('B', x, y);
                materials[5].color.setHex(this.COLOURS[this.state.B[idx]]);
            }
        }
    }
    
    /**
     * Convert 3D position to face sticker index
     */
    getFaceIndex(face, a, b) {
        // Convert from -1,0,1 to 0,1,2
        let row, col;
        
        switch (face) {
            case 'U':
                // Looking down at U face: x→col, z→row (inverted)
                col = a + 1;       // x: -1→0, 0→1, 1→2
                row = 1 - b;       // z: 1→0, 0→1, -1→2
                break;
            case 'D':
                // Looking up at D face: x→col, z→row
                col = a + 1;
                row = b + 1;
                break;
            case 'F':
                // Looking at F face: x→col, y→row (inverted)
                col = a + 1;
                row = 1 - b;
                break;
            case 'B':
                // Looking at B face (from behind): x→col (inverted), y→row (inverted)
                col = 1 - a;
                row = 1 - b;
                break;
            case 'R':
                // Looking at R face: z→col (inverted), y→row (inverted)
                col = 1 - b;       // z: 1→0, 0→1, -1→2
                row = 1 - a;       // y: 1→0, 0→1, -1→2
                break;
            case 'L':
                // Looking at L face: z→col, y→row (inverted)
                col = b + 1;
                row = 1 - a;
                break;
            default:
                return 4; // Centre
        }
        
        return row * 3 + col;
    }
    
    /**
     * Set cube state from facelets string
     */
    setFacelets(facelets) {
        if (!facelets || facelets.length !== 54) {
            console.error('[3D] Invalid facelets:', facelets);
            return;
        }
        
        // Order: U R F D L B
        this.state.U = facelets.slice(0, 9);
        this.state.R = facelets.slice(9, 18);
        this.state.F = facelets.slice(18, 27);
        this.state.D = facelets.slice(27, 36);
        this.state.L = facelets.slice(36, 45);
        this.state.B = facelets.slice(45, 54);
        
        this.updateStickers();
    }
    
    /**
     * Get current facelets string
     */
    getFacelets() {
        return this.state.U + this.state.R + this.state.F + 
               this.state.D + this.state.L + this.state.B;
    }
    
    /**
     * Apply a move to the internal state
     */
    applyMove(move) {
        if (!move) return;
        
        const face = move.charAt(0).toUpperCase();
        const isPrime = move.includes("'");
        const isDouble = move.includes("2");
        
        const times = isDouble ? 2 : 1;
        
        for (let i = 0; i < times; i++) {
            if (isPrime) {
                this.rotateFaceCCW(face);
            } else {
                this.rotateFaceCW(face);
            }
        }
        
        this.updateStickers();
    }
    
    rotateFaceCW(face) {
        // Rotate face stickers
        const f = this.state[face].split('');
        const temp = [...f];
        f[0] = temp[6]; f[1] = temp[3]; f[2] = temp[0];
        f[3] = temp[7]; f[4] = temp[4]; f[5] = temp[1];
        f[6] = temp[8]; f[7] = temp[5]; f[8] = temp[2];
        this.state[face] = f.join('');
        
        // Rotate adjacent stickers
        this.rotateAdjacentCW(face);
    }
    
    rotateFaceCCW(face) {
        // Rotate face stickers
        const f = this.state[face].split('');
        const temp = [...f];
        f[0] = temp[2]; f[1] = temp[5]; f[2] = temp[8];
        f[3] = temp[1]; f[4] = temp[4]; f[5] = temp[7];
        f[6] = temp[0]; f[7] = temp[3]; f[8] = temp[6];
        this.state[face] = f.join('');
        
        // Rotate adjacent stickers
        this.rotateAdjacentCCW(face);
    }
    
    rotateAdjacentCW(face) {
        const s = this.state;
        let t;
        
        switch (face) {
            case 'U':
                t = s.F.slice(0, 3);
                s.F = s.R.slice(0, 3) + s.F.slice(3);
                s.R = s.B.slice(0, 3) + s.R.slice(3);
                s.B = s.L.slice(0, 3) + s.B.slice(3);
                s.L = t + s.L.slice(3);
                break;
            case 'D':
                t = s.F.slice(6, 9);
                s.F = s.F.slice(0, 6) + s.L.slice(6, 9);
                s.L = s.L.slice(0, 6) + s.B.slice(6, 9);
                s.B = s.B.slice(0, 6) + s.R.slice(6, 9);
                s.R = s.R.slice(0, 6) + t;
                break;
            case 'R':
                t = [s.F[2], s.F[5], s.F[8]];
                this.setCol(s, 'F', 2, [s.D[2], s.D[5], s.D[8]]);
                this.setCol(s, 'D', 2, [s.B[6], s.B[3], s.B[0]]);
                this.setCol(s, 'B', 0, [s.U[8], s.U[5], s.U[2]]);
                this.setCol(s, 'U', 2, t);
                break;
            case 'L':
                t = [s.F[0], s.F[3], s.F[6]];
                this.setCol(s, 'F', 0, [s.U[0], s.U[3], s.U[6]]);
                this.setCol(s, 'U', 0, [s.B[8], s.B[5], s.B[2]]);
                this.setCol(s, 'B', 2, [s.D[6], s.D[3], s.D[0]]);
                this.setCol(s, 'D', 0, t);
                break;
            case 'F':
                t = [s.U[6], s.U[7], s.U[8]];
                this.setRow(s, 'U', 2, [s.L[8], s.L[5], s.L[2]]);
                this.setCol(s, 'L', 2, [s.D[0], s.D[1], s.D[2]]);
                this.setRow(s, 'D', 0, [s.R[6], s.R[3], s.R[0]]);
                this.setCol(s, 'R', 0, t);
                break;
            case 'B':
                t = [s.U[0], s.U[1], s.U[2]];
                this.setRow(s, 'U', 0, [s.R[2], s.R[5], s.R[8]]);
                this.setCol(s, 'R', 2, [s.D[8], s.D[7], s.D[6]]);
                this.setRow(s, 'D', 2, [s.L[0], s.L[3], s.L[6]]);
                this.setCol(s, 'L', 0, [t[2], t[1], t[0]]);
                break;
        }
    }
    
    rotateAdjacentCCW(face) {
        // CCW = 3x CW
        this.rotateAdjacentCW(face);
        this.rotateAdjacentCW(face);
        this.rotateAdjacentCW(face);
    }
    
    setCol(s, face, col, vals) {
        const f = s[face].split('');
        f[col] = vals[0];
        f[col + 3] = vals[1];
        f[col + 6] = vals[2];
        s[face] = f.join('');
    }
    
    setRow(s, face, row, vals) {
        const f = s[face].split('');
        f[row * 3] = vals[0];
        f[row * 3 + 1] = vals[1];
        f[row * 3 + 2] = vals[2];
        s[face] = f.join('');
    }
    
    /**
     * Reset to solved state
     */
    reset() {
        this.state = {
            U: 'UUUUUUUUU',
            D: 'DDDDDDDDD',
            F: 'FFFFFFFFF',
            B: 'BBBBBBBBB',
            R: 'RRRRRRRRR',
            L: 'LLLLLLLLL'
        };
        this.updateStickers();
    }
    
    /**
     * Check if solved
     */
    isSolved() {
        for (const face of Object.values(this.state)) {
            if (face !== face[0].repeat(9)) return false;
        }
        return true;
    }
    
    /**
     * Set orientation from gyroscope quaternion
     */
    setGyroOrientation(quaternion) {
        if (!this.gyroEnabled) return;
        
        // GAN cube coordinate system: +X = Red, +Y = Blue, +Z = White
        // Three.js default: +X = right, +Y = up, +Z = towards viewer
        // We need to remap
        
        const rawQuaternion = new THREE.Quaternion(
            quaternion.x,
            quaternion.z,   // Swap Y and Z
            -quaternion.y,  // Negate
            quaternion.w
        );
        
        // Store raw for potential reference capture
        this.lastRawQuaternion = rawQuaternion.clone();
        
        // Apply reference offset if we have one
        if (this.hasReference) {
            // target = referenceInverse * raw
            // This makes the reference orientation become identity (neutral)
            this.targetQuaternion.copy(this.referenceInverse).multiply(rawQuaternion);
        } else {
            this.targetQuaternion.copy(rawQuaternion);
        }
    }
    
    /**
     * Reset orientation - current position becomes white top, green front
     */
    resetOrientation() {
        if (this.lastRawQuaternion) {
            this.referenceQuaternion.copy(this.lastRawQuaternion);
            this.referenceInverse.copy(this.referenceQuaternion).invert();
            this.hasReference = true;
            console.log('[3D] Orientation reset - current position is now neutral');
        } else {
            // No gyro data yet, just reset to identity
            this.hasReference = false;
            this.targetQuaternion.set(0, 0, 0, 1);
            console.log('[3D] Orientation reset to default');
        }
    }
    
    /**
     * Clear orientation reference
     */
    clearOrientationReference() {
        this.hasReference = false;
        this.referenceQuaternion.set(0, 0, 0, 1);
        this.referenceInverse.set(0, 0, 0, 1);
        console.log('[3D] Orientation reference cleared');
    }
    
    /**
     * Toggle gyro control
     */
    toggleGyro(enabled) {
        this.gyroEnabled = enabled;
        if (!enabled) {
            // Reset to default orientation
            this.targetQuaternion.set(0, 0, 0, 1);
            this.currentQuaternion.set(0, 0, 0, 1);
        }
    }
    
    setupMouseControls() {
        const canvas = this.renderer.domElement;
        
        canvas.addEventListener('mousedown', (e) => {
            if (!this.gyroEnabled) {
                this.isDragging = true;
                this.previousMousePosition = { x: e.clientX, y: e.clientY };
            }
        });
        
        canvas.addEventListener('mousemove', (e) => {
            if (this.isDragging && !this.gyroEnabled) {
                const deltaX = e.clientX - this.previousMousePosition.x;
                const deltaY = e.clientY - this.previousMousePosition.y;
                
                // Rotate the cube group
                const rotationSpeed = 0.005;
                this.cubeGroup.rotation.y += deltaX * rotationSpeed;
                this.cubeGroup.rotation.x += deltaY * rotationSpeed;
                
                this.previousMousePosition = { x: e.clientX, y: e.clientY };
            }
        });
        
        canvas.addEventListener('mouseup', () => {
            this.isDragging = false;
        });
        
        canvas.addEventListener('mouseleave', () => {
            this.isDragging = false;
        });
        
        // Touch support
        canvas.addEventListener('touchstart', (e) => {
            if (!this.gyroEnabled && e.touches.length === 1) {
                this.isDragging = true;
                this.previousMousePosition = { 
                    x: e.touches[0].clientX, 
                    y: e.touches[0].clientY 
                };
            }
        });
        
        canvas.addEventListener('touchmove', (e) => {
            if (this.isDragging && !this.gyroEnabled && e.touches.length === 1) {
                const deltaX = e.touches[0].clientX - this.previousMousePosition.x;
                const deltaY = e.touches[0].clientY - this.previousMousePosition.y;
                
                const rotationSpeed = 0.005;
                this.cubeGroup.rotation.y += deltaX * rotationSpeed;
                this.cubeGroup.rotation.x += deltaY * rotationSpeed;
                
                this.previousMousePosition = { 
                    x: e.touches[0].clientX, 
                    y: e.touches[0].clientY 
                };
            }
        });
        
        canvas.addEventListener('touchend', () => {
            this.isDragging = false;
        });
    }
    
    onResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }
    
    animate() {
        requestAnimationFrame(() => this.animate());
        
        // Smooth interpolation towards target orientation
        if (this.gyroEnabled) {
            this.currentQuaternion.slerp(this.targetQuaternion, this.smoothing);
            this.cubeGroup.quaternion.copy(this.currentQuaternion);
        }
        
        this.renderer.render(this.scene, this.camera);
    }
}

// Global instance
let cube3d = null;

function initCube3D(containerId) {
    cube3d = new Cube3D(containerId);
    return cube3d;
}

