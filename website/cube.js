/**
 * Rubik's Cube State and Visualisation
 * 
 * Face layout (sticker indices):
 *   0 1 2
 *   3 4 5
 *   6 7 8
 * 
 * Standard colour scheme:
 *   U = White, D = Yellow
 *   F = Green, B = Blue
 *   R = Red,   L = Orange
 */

const COLOURS = {
    U: '#ffffff',  // White
    D: '#ffdd00',  // Yellow
    F: '#00aa00',  // Green
    B: '#0044ff',  // Blue
    R: '#dd0000',  // Red
    L: '#ff8800'   // Orange
};

// Cube state - each face is an array of 9 colour letters
let cube = {
    U: ['U','U','U','U','U','U','U','U','U'],
    D: ['D','D','D','D','D','D','D','D','D'],
    F: ['F','F','F','F','F','F','F','F','F'],
    B: ['B','B','B','B','B','B','B','B','B'],
    R: ['R','R','R','R','R','R','R','R','R'],
    L: ['L','L','L','L','L','L','L','L','L']
};

/**
 * Reset cube to solved state
 */
function resetCube() {
    cube = {
        U: ['U','U','U','U','U','U','U','U','U'],
        D: ['D','D','D','D','D','D','D','D','D'],
        F: ['F','F','F','F','F','F','F','F','F'],
        B: ['B','B','B','B','B','B','B','B','B'],
        R: ['R','R','R','R','R','R','R','R','R'],
        L: ['L','L','L','L','L','L','L','L','L']
    };
    renderCube();
    debug('Cube reset');
}

/**
 * Rotate a face 90° clockwise
 */
function rotateFaceCW(face) {
    const f = cube[face];
    const temp = [...f];
    f[0] = temp[6];
    f[1] = temp[3];
    f[2] = temp[0];
    f[3] = temp[7];
    f[4] = temp[4];
    f[5] = temp[1];
    f[6] = temp[8];
    f[7] = temp[5];
    f[8] = temp[2];
}

/**
 * Rotate a face 90° counter-clockwise
 */
function rotateFaceCCW(face) {
    const f = cube[face];
    const temp = [...f];
    f[0] = temp[2];
    f[1] = temp[5];
    f[2] = temp[8];
    f[3] = temp[1];
    f[4] = temp[4];
    f[5] = temp[7];
    f[6] = temp[0];
    f[7] = temp[3];
    f[8] = temp[6];
}

/**
 * Apply a move to the cube
 * Standard notation: U, U', U2, R, R', etc.
 */
function applyMove(move) {
    if (!move || move.length === 0) return;
    
    const face = move.charAt(0).toUpperCase();
    const isPrime = move.includes("'");
    const isDouble = move.includes("2");
    
    // Validate face
    if (!'URFDLB'.includes(face)) {
        console.warn('Invalid move face:', face);
        return;
    }
    
    const times = isDouble ? 2 : 1;
    
    for (let i = 0; i < times; i++) {
        if (isPrime) {
            doMoveCCW(face);
        } else {
            doMoveCW(face);
        }
    }
    
    renderCube();
}

/**
 * Do a clockwise move
 */
function doMoveCW(face) {
    rotateFaceCW(face);
    
    let temp;
    switch (face) {
        case 'U':
            // U CW: F→R→B→L→F (top rows)
            temp = [cube.F[0], cube.F[1], cube.F[2]];
            cube.F[0] = cube.R[0]; cube.F[1] = cube.R[1]; cube.F[2] = cube.R[2];
            cube.R[0] = cube.B[0]; cube.R[1] = cube.B[1]; cube.R[2] = cube.B[2];
            cube.B[0] = cube.L[0]; cube.B[1] = cube.L[1]; cube.B[2] = cube.L[2];
            cube.L[0] = temp[0]; cube.L[1] = temp[1]; cube.L[2] = temp[2];
            break;
            
        case 'D':
            // D CW: F→L→B→R→F (bottom rows)
            temp = [cube.F[6], cube.F[7], cube.F[8]];
            cube.F[6] = cube.L[6]; cube.F[7] = cube.L[7]; cube.F[8] = cube.L[8];
            cube.L[6] = cube.B[6]; cube.L[7] = cube.B[7]; cube.L[8] = cube.B[8];
            cube.B[6] = cube.R[6]; cube.B[7] = cube.R[7]; cube.B[8] = cube.R[8];
            cube.R[6] = temp[0]; cube.R[7] = temp[1]; cube.R[8] = temp[2];
            break;
            
        case 'R':
            // R CW: F→U→B→D→F (right columns)
            // Note: B face is "upside down" relative to F when looking from R
            temp = [cube.F[2], cube.F[5], cube.F[8]];
            cube.F[2] = cube.D[2]; cube.F[5] = cube.D[5]; cube.F[8] = cube.D[8];
            cube.D[2] = cube.B[6]; cube.D[5] = cube.B[3]; cube.D[8] = cube.B[0];
            cube.B[6] = cube.U[2]; cube.B[3] = cube.U[5]; cube.B[0] = cube.U[8];
            cube.U[2] = temp[0]; cube.U[5] = temp[1]; cube.U[8] = temp[2];
            break;
            
        case 'L':
            // L CW: F→D→B→U→F (left columns)
            temp = [cube.F[0], cube.F[3], cube.F[6]];
            cube.F[0] = cube.U[0]; cube.F[3] = cube.U[3]; cube.F[6] = cube.U[6];
            cube.U[0] = cube.B[8]; cube.U[3] = cube.B[5]; cube.U[6] = cube.B[2];
            cube.B[8] = cube.D[0]; cube.B[5] = cube.D[3]; cube.B[2] = cube.D[6];
            cube.D[0] = temp[0]; cube.D[3] = temp[1]; cube.D[6] = temp[2];
            break;
            
        case 'F':
            // F CW: U→R→D→L→U
            temp = [cube.U[6], cube.U[7], cube.U[8]];
            cube.U[6] = cube.L[8]; cube.U[7] = cube.L[5]; cube.U[8] = cube.L[2];
            cube.L[2] = cube.D[0]; cube.L[5] = cube.D[1]; cube.L[8] = cube.D[2];
            cube.D[0] = cube.R[6]; cube.D[1] = cube.R[3]; cube.D[2] = cube.R[0];
            cube.R[0] = temp[0]; cube.R[3] = temp[1]; cube.R[6] = temp[2];
            break;
            
        case 'B':
            // B CW: U→L→D→R→U
            temp = [cube.U[0], cube.U[1], cube.U[2]];
            cube.U[0] = cube.R[2]; cube.U[1] = cube.R[5]; cube.U[2] = cube.R[8];
            cube.R[2] = cube.D[8]; cube.R[5] = cube.D[7]; cube.R[8] = cube.D[6];
            cube.D[6] = cube.L[0]; cube.D[7] = cube.L[3]; cube.D[8] = cube.L[6];
            cube.L[0] = temp[2]; cube.L[3] = temp[1]; cube.L[6] = temp[0];
            break;
    }
}

/**
 * Do a counter-clockwise move
 */
function doMoveCCW(face) {
    rotateFaceCCW(face);
    
    let temp;
    switch (face) {
        case 'U':
            // U CCW: F→L→B→R→F (reverse of CW)
            temp = [cube.F[0], cube.F[1], cube.F[2]];
            cube.F[0] = cube.L[0]; cube.F[1] = cube.L[1]; cube.F[2] = cube.L[2];
            cube.L[0] = cube.B[0]; cube.L[1] = cube.B[1]; cube.L[2] = cube.B[2];
            cube.B[0] = cube.R[0]; cube.B[1] = cube.R[1]; cube.B[2] = cube.R[2];
            cube.R[0] = temp[0]; cube.R[1] = temp[1]; cube.R[2] = temp[2];
            break;
            
        case 'D':
            // D CCW: F→R→B→L→F
            temp = [cube.F[6], cube.F[7], cube.F[8]];
            cube.F[6] = cube.R[6]; cube.F[7] = cube.R[7]; cube.F[8] = cube.R[8];
            cube.R[6] = cube.B[6]; cube.R[7] = cube.B[7]; cube.R[8] = cube.B[8];
            cube.B[6] = cube.L[6]; cube.B[7] = cube.L[7]; cube.B[8] = cube.L[8];
            cube.L[6] = temp[0]; cube.L[7] = temp[1]; cube.L[8] = temp[2];
            break;
            
        case 'R':
            // R CCW: F→D→B→U→F (reverse)
            temp = [cube.F[2], cube.F[5], cube.F[8]];
            cube.F[2] = cube.U[2]; cube.F[5] = cube.U[5]; cube.F[8] = cube.U[8];
            cube.U[2] = cube.B[6]; cube.U[5] = cube.B[3]; cube.U[8] = cube.B[0];
            cube.B[6] = cube.D[2]; cube.B[3] = cube.D[5]; cube.B[0] = cube.D[8];
            cube.D[2] = temp[0]; cube.D[5] = temp[1]; cube.D[8] = temp[2];
            break;
            
        case 'L':
            // L CCW: F→U→B→D→F (reverse)
            temp = [cube.F[0], cube.F[3], cube.F[6]];
            cube.F[0] = cube.D[0]; cube.F[3] = cube.D[3]; cube.F[6] = cube.D[6];
            cube.D[0] = cube.B[8]; cube.D[3] = cube.B[5]; cube.D[6] = cube.B[2];
            cube.B[8] = cube.U[0]; cube.B[5] = cube.U[3]; cube.B[2] = cube.U[6];
            cube.U[0] = temp[0]; cube.U[3] = temp[1]; cube.U[6] = temp[2];
            break;
            
        case 'F':
            // F CCW: U→L→D→R→U (reverse)
            temp = [cube.U[6], cube.U[7], cube.U[8]];
            cube.U[6] = cube.R[0]; cube.U[7] = cube.R[3]; cube.U[8] = cube.R[6];
            cube.R[0] = cube.D[2]; cube.R[3] = cube.D[1]; cube.R[6] = cube.D[0];
            cube.D[0] = cube.L[2]; cube.D[1] = cube.L[5]; cube.D[2] = cube.L[8];
            cube.L[2] = temp[2]; cube.L[5] = temp[1]; cube.L[8] = temp[0];
            break;
            
        case 'B':
            // B CCW: U→R→D→L→U (reverse)
            temp = [cube.U[0], cube.U[1], cube.U[2]];
            cube.U[0] = cube.L[6]; cube.U[1] = cube.L[3]; cube.U[2] = cube.L[0];
            cube.L[0] = cube.D[6]; cube.L[3] = cube.D[7]; cube.L[6] = cube.D[8];
            cube.D[6] = cube.R[8]; cube.D[7] = cube.R[5]; cube.D[8] = cube.R[2];
            cube.R[2] = temp[0]; cube.R[5] = temp[1]; cube.R[8] = temp[2];
            break;
    }
}

/**
 * Render the cube to the DOM
 */
function renderCube() {
    const faces = ['U', 'D', 'F', 'B', 'R', 'L'];
    
    for (const face of faces) {
        const el = document.getElementById('face-' + face);
        if (!el) continue;
        
        el.innerHTML = '';
        for (let i = 0; i < 9; i++) {
            const sticker = document.createElement('div');
            sticker.className = 'sticker';
            sticker.style.backgroundColor = COLOURS[cube[face][i]];
            el.appendChild(sticker);
        }
    }
}

/**
 * Check if cube is solved
 */
function isSolved() {
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L']) {
        const colour = cube[face][0];
        for (let i = 1; i < 9; i++) {
            if (cube[face][i] !== colour) return false;
        }
    }
    return true;
}

/**
 * Get current cube state as Kociemba facelets string
 */
function getFacelets() {
    // Order: U R F D L B (9 stickers each = 54 total)
    return cube.U.join('') + cube.R.join('') + cube.F.join('') + 
           cube.D.join('') + cube.L.join('') + cube.B.join('');
}

/**
 * Set cube state from Kociemba facelets string
 * Format: 54 chars, "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB"
 */
function setFacelets(facelets) {
    if (!facelets || facelets.length !== 54) {
        console.error('[CUBE] Invalid facelets string:', facelets);
        return false;
    }
    
    // Order: U(0-8) R(9-17) F(18-26) D(27-35) L(36-44) B(45-53)
    cube.U = facelets.slice(0, 9).split('');
    cube.R = facelets.slice(9, 18).split('');
    cube.F = facelets.slice(18, 27).split('');
    cube.D = facelets.slice(27, 36).split('');
    cube.L = facelets.slice(36, 45).split('');
    cube.B = facelets.slice(45, 54).split('');
    
    renderCube();
    return true;
}

/**
 * Check if our state matches the given facelets
 */
function verifyFacelets(facelets) {
    const current = getFacelets();
    return current === facelets;
}


/**
 * Debug logging
 */
function debug(msg) {
    const el = document.getElementById('debug');
    if (el) {
        const line = document.createElement('div');
        line.textContent = msg;
        el.appendChild(line);
        el.scrollTop = el.scrollHeight;
        
        // Keep only last 20 lines
        while (el.children.length > 20) {
            el.removeChild(el.firstChild);
        }
    }
    console.log('[CUBE]', msg);
}

// Initialise on load
document.addEventListener('DOMContentLoaded', () => {
    renderCube();
    debug('Cube initialised');
});

