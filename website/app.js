/**
 * Smart Cube App
 * 3D visualisation with gyroscope support and automatic timer
 */

// State
let moveHistory = [];
let solveMoveCount = 0;
let lastMoveTime = null;
let lastMove = null;
let gyroEnabled = true;
let cube3dInstance = null;

// Timer state machine
const TimerState = {
    IDLE: 'idle',           // Solved, waiting
    SCRAMBLING: 'scrambling', // User is scrambling
    READY: 'ready',         // Unsolved + idle for 2s, waiting for first move
    SOLVING: 'solving',     // Timer running
    SOLVED: 'solved'        // Just solved, showing time
};

let timerState = TimerState.IDLE;
let timerStartTime = null;
let timerElapsed = 0;
let timerAnimationFrame = null;
let readyTimeout = null;
let solveHistory = [];      // Array of { time, moves, date }

const READY_DELAY_MS = 1000; // 1 second of inactivity to become ready

// Initialise on load
document.addEventListener('DOMContentLoaded', () => {
    // Initialise 3D cube
    cube3dInstance = initCube3D('cube3d');
    
    // Set initial timer state
    updateTimerDisplay();
    
    console.log('[APP] Smart Cube Timer initialised');
    console.log('[APP] Keyboard shortcuts:');
    console.log('[APP]   O = set orientation');
    console.log('[APP]   G = toggle gyro');
    console.log('[APP]   D = toggle debug panel');
});

// Connect to cube
async function connectCube() {
    const btn = document.getElementById('connectBtn');
    const status = document.getElementById('status');
    
    try {
        btn.disabled = true;
        btn.textContent = 'Connecting...';
        
        ganCube.onConnect = (name) => {
            status.classList.add('connected');
            status.querySelector('span').textContent = name;
            btn.textContent = 'Connected';
            debug('Connected to ' + name);
            
            // Request battery level
            setTimeout(() => ganCube.requestBattery(), 1000);
        };
        
        ganCube.onDisconnect = () => {
            status.classList.remove('connected');
            status.querySelector('span').textContent = 'Disconnected';
            btn.textContent = 'Connect';
            btn.disabled = false;
            document.getElementById('battery').style.display = 'none';
            debug('Disconnected');
        };
        
        ganCube.onMove = (data) => {
            handleMove(data);
        };
        
        ganCube.onFacelets = (data) => {
            // Sync 3D cube with physical cube state
            const { serial, facelets } = data;
            
            if (cube3dInstance) {
                const currentFacelets = cube3dInstance.getFacelets();
                if (currentFacelets !== facelets) {
                    console.log('[APP] State mismatch - syncing');
                    cube3dInstance.setFacelets(facelets);
                    
                    // Check if synced state is solved
                    checkSolvedState();
                }
            }
        };
        
        ganCube.onGyro = (data) => {
            if (cube3dInstance && gyroEnabled) {
                cube3dInstance.setGyroOrientation(data.quaternion);
            }
        };
        
        ganCube.onBattery = (level) => {
            const batteryEl = document.getElementById('battery');
            const levelEl = document.getElementById('batteryLevel');
            const textEl = document.getElementById('batteryText');
            
            batteryEl.style.display = 'flex';
            levelEl.style.width = level + '%';
            textEl.textContent = level + '%';
            
            debug('Battery: ' + level + '%');
        };
        
        await ganCube.connect();
        
    } catch (error) {
        console.error('[APP] Connection failed:', error);
        status.querySelector('span').textContent = 'Connection failed';
        btn.textContent = 'Connect';
        btn.disabled = false;
        debug('Error: ' + error.message);
    }
}

// Handle a move from the cube
function handleMove(data) {
    const move = typeof data === 'string' ? data : data.move;
    const serial = (data && data.serial !== undefined) ? data.serial : '?';
    const now = Date.now();
    
    // Calculate timing
    const timeSinceLast = lastMoveTime ? (now - lastMoveTime) : 0;
    
    // Update serial display
    document.getElementById('serialNum').textContent = serial;
    
    // Log
    debug('#' + serial + ' ' + move + ' (dt: ' + timeSinceLast + 'ms)');
    
    lastMoveTime = now;
    lastMove = move;
    
    // Update last move display
    const lastMoveEl = document.getElementById('lastMove');
    if (lastMoveEl) {
        lastMoveEl.textContent = move;
        // Flash effect
        lastMoveEl.style.transform = 'scale(1.2)';
        setTimeout(() => { lastMoveEl.style.transform = 'scale(1)'; }, 100);
    }
    
    // Add to history
    moveHistory.push(move);
    
    // Update history display (last 15 moves)
    const historyEl = document.getElementById('moveHistory');
    if (historyEl) {
        historyEl.textContent = moveHistory.slice(-15).join(' ');
    }
    
    // Apply to 3D cube
    if (cube3dInstance) {
        cube3dInstance.applyMove(move);
    }
    
    // Timer state machine
    handleTimerStateChange(now);
}

// Timer state machine logic
function handleTimerStateChange(now) {
    const isSolved = cube3dInstance && cube3dInstance.isSolved();
    
    // Clear any pending ready timeout
    if (readyTimeout) {
        clearTimeout(readyTimeout);
        readyTimeout = null;
    }
    
    switch (timerState) {
        case TimerState.IDLE:
            if (!isSolved) {
                // Started scrambling from solved state
                setTimerState(TimerState.SCRAMBLING);
                moveHistory = [moveHistory[moveHistory.length - 1]]; // Reset history to just this move
            }
            break;
            
        case TimerState.SCRAMBLING:
            if (isSolved) {
                // Went back to solved while scrambling
                setTimerState(TimerState.IDLE);
            } else {
                // Still scrambling - schedule ready check
                scheduleReadyCheck();
            }
            break;
            
        case TimerState.READY:
            // First move after ready = start timer!
            solveMoveCount = 1;
            timerStartTime = now;
            setTimerState(TimerState.SOLVING);
            startTimerAnimation();
            break;
            
        case TimerState.SOLVING:
            solveMoveCount++;
            updateMoveCount();
            
            if (isSolved) {
                // SOLVED!
                timerElapsed = now - timerStartTime;
                stopTimerAnimation();
                setTimerState(TimerState.SOLVED);
                recordSolve(timerElapsed, solveMoveCount);
            }
            break;
            
        case TimerState.SOLVED:
            if (!isSolved) {
                // Starting a new scramble
                setTimerState(TimerState.SCRAMBLING);
                moveHistory = [moveHistory[moveHistory.length - 1]];
            }
            break;
    }
}

// Schedule the transition to READY state after inactivity
function scheduleReadyCheck() {
    readyTimeout = setTimeout(() => {
        if (timerState === TimerState.SCRAMBLING) {
            const isSolved = cube3dInstance && cube3dInstance.isSolved();
            if (!isSolved) {
                setTimerState(TimerState.READY);
            }
        }
    }, READY_DELAY_MS);
}

// Check if cube is solved (called on facelets sync)
function checkSolvedState() {
    const isSolved = cube3dInstance && cube3dInstance.isSolved();
    
    if (timerState === TimerState.SOLVING && isSolved) {
        // Synced state shows solved during solve
        timerElapsed = Date.now() - timerStartTime;
        stopTimerAnimation();
        setTimerState(TimerState.SOLVED);
        recordSolve(timerElapsed, solveMoveCount);
    } else if (timerState === TimerState.IDLE && !isSolved) {
        // Synced to unsolved state while idle - probably connected mid-scramble
        setTimerState(TimerState.SCRAMBLING);
        scheduleReadyCheck();
    }
}

// Set timer state and update UI
function setTimerState(newState) {
    timerState = newState;
    updateTimerDisplay();
    
    const stateEl = document.getElementById('timerState');
    const timerEl = document.getElementById('timerDisplay');
    const subtitleEl = document.getElementById('timerSubtitle');
    
    // Remove all state classes
    stateEl.className = 'timer-state';
    timerEl.className = 'timer-display';
    
    switch (newState) {
        case TimerState.IDLE:
            stateEl.textContent = 'Ready';
            stateEl.classList.add('ready');
            subtitleEl.textContent = 'Scramble to begin';
            break;
            
        case TimerState.SCRAMBLING:
            stateEl.textContent = 'Scrambling';
            stateEl.classList.add('scrambling');
            subtitleEl.textContent = 'Stop for 1s when done';
            break;
            
        case TimerState.READY:
            stateEl.textContent = 'GO!';
            stateEl.classList.add('ready');
            timerEl.classList.add('ready');
            subtitleEl.textContent = 'Start solving!';
            debug('** READY - timer will start on first move **');
            break;
            
        case TimerState.SOLVING:
            stateEl.textContent = 'Solving';
            stateEl.classList.add('solving');
            timerEl.classList.add('solving');
            subtitleEl.textContent = '';
            debug('** TIMER STARTED **');
            break;
            
        case TimerState.SOLVED:
            stateEl.textContent = 'Solved!';
            stateEl.classList.add('solved');
            timerEl.classList.add('solved');
            subtitleEl.textContent = solveMoveCount + ' moves';
            debug('** SOLVED: ' + formatTime(timerElapsed) + ' **');
            break;
    }
}

// Format time as mm:ss.xx or ss.xx
function formatTime(ms) {
    const totalSeconds = ms / 1000;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    
    if (minutes > 0) {
        return minutes + ':' + seconds.toFixed(2).padStart(5, '0');
    }
    return seconds.toFixed(2);
}

// Update timer display
function updateTimerDisplay() {
    const timerEl = document.getElementById('timerDisplay');
    
    if (timerState === TimerState.SOLVING && timerStartTime) {
        timerEl.textContent = formatTime(Date.now() - timerStartTime);
    } else if (timerState === TimerState.SOLVED) {
        timerEl.textContent = formatTime(timerElapsed);
    } else if (timerState === TimerState.READY) {
        timerEl.textContent = '0.00';
    } else {
        timerEl.textContent = '0.00';
    }
}

// Update move count during solve
function updateMoveCount() {
    document.getElementById('moveCount').textContent = solveMoveCount;
    
    // Calculate TPS
    if (timerStartTime) {
        const elapsed = (Date.now() - timerStartTime) / 1000;
        if (elapsed > 0) {
            const tps = (solveMoveCount / elapsed).toFixed(1);
            document.getElementById('tps').textContent = tps;
        }
    }
}

// Start timer animation loop
function startTimerAnimation() {
    function animate() {
        if (timerState === TimerState.SOLVING) {
            updateTimerDisplay();
            updateMoveCount();
            timerAnimationFrame = requestAnimationFrame(animate);
        }
    }
    animate();
}

// Stop timer animation
function stopTimerAnimation() {
    if (timerAnimationFrame) {
        cancelAnimationFrame(timerAnimationFrame);
        timerAnimationFrame = null;
    }
}

// Record a solve
function recordSolve(time, moves) {
    const solve = {
        time: time,
        moves: moves,
        tps: (moves / (time / 1000)).toFixed(2),
        date: new Date()
    };
    
    solveHistory.unshift(solve); // Add to front
    
    // Keep last 100 solves
    if (solveHistory.length > 100) {
        solveHistory.pop();
    }
    
    updateTimesPanel();
}

// Update times panel
function updateTimesPanel() {
    const listEl = document.getElementById('timesList');
    const avgEl = document.getElementById('avgTime');
    
    if (solveHistory.length === 0) {
        listEl.innerHTML = '<li style="color: var(--text-secondary); font-size: 0.85rem;">No solves yet</li>';
        avgEl.textContent = '--';
        return;
    }
    
    // Find best time
    const bestTime = Math.min(...solveHistory.map(s => s.time));
    
    // Calculate average (last 5 or all if less)
    const recentTimes = solveHistory.slice(0, Math.min(5, solveHistory.length));
    const avg = recentTimes.reduce((sum, s) => sum + s.time, 0) / recentTimes.length;
    avgEl.textContent = 'Ao' + recentTimes.length + ': ' + formatTime(avg);
    
    // Display last 10 solves
    const displaySolves = solveHistory.slice(0, 10);
    listEl.innerHTML = displaySolves.map((solve, i) => {
        const isBest = solve.time === bestTime;
        return `<li class="${isBest ? 'best' : ''}">
            <span class="time-index">${i + 1}.</span>
            <span class="time-value">${formatTime(solve.time)}</span>
            <span class="time-moves">${solve.moves}m</span>
        </li>`;
    }).join('');
}

// Toggle gyroscope
function toggleGyro() {
    gyroEnabled = !gyroEnabled;
    
    const indicator = document.getElementById('gyroIndicator');
    if (gyroEnabled) {
        indicator.classList.add('active');
        indicator.querySelector('span').textContent = 'Gyro ON';
    } else {
        indicator.classList.remove('active');
        indicator.querySelector('span').textContent = 'Gyro OFF';
    }
    
    if (cube3dInstance) {
        cube3dInstance.toggleGyro(gyroEnabled);
    }
    
    debug('Gyro: ' + (gyroEnabled ? 'ON' : 'OFF'));
}

// Reset orientation - sets current physical orientation as "white top, green front"
function resetOrientation() {
    if (cube3dInstance) {
        cube3dInstance.resetOrientation();
        debug('Orientation set: current position = white top, green front');
    }
}

// Debug logging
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
    console.log('[APP]', msg);
}

// Keyboard controls
document.addEventListener('keydown', (e) => {
    // Debug toggle
    if (e.code === 'KeyD' && !e.shiftKey && !e.ctrlKey) {
        const debug = document.getElementById('debug');
        debug.classList.toggle('visible');
        return;
    }
    
    // G to toggle gyro
    if (e.code === 'KeyG') {
        e.preventDefault();
        toggleGyro();
    }
    
    // O to reset orientation
    if (e.code === 'KeyO') {
        e.preventDefault();
        resetOrientation();
    }
});
