/* ═══════════════════════════════════════════════════════════════
   NEON AIR v5
   ─────────────────────────────────────────────────────────────
   FIX 1  Cursor: tracks mousemove every pixel. z-index max-int.
           Mouse also drives drawing (click+drag = draw).
   FIX 2  Gesture debounce: require N_CONFIRM consecutive frames
           of the same gesture before it fires. Color cooldown 1.2s.
   FIX 3  Intro: cinematic particle field on #intro-canvas.
           Animated logo glyph drawn on #logo-canvas.
   FIX 4  Input mode banner in panel shows MOUSE / HAND MODE.
   ═══════════════════════════════════════════════════════════════ */
'use strict';

/* ─── DOM ─── */
const video       = document.getElementById('webcam');
const drawCanvas  = document.getElementById('draw-canvas');
const partCanvas  = document.getElementById('particle-canvas');
const introCanvas = document.getElementById('intro-canvas');
const logoCanvas  = document.getElementById('logo-canvas');
const dCtx        = drawCanvas.getContext('2d');
const pCtx        = partCanvas.getContext('2d');
const iCtx        = introCanvas.getContext('2d');
const lCtx        = logoCanvas.getContext('2d');
const cursorEl    = document.getElementById('cursor');
const cDot        = cursorEl.querySelector('.c-dot');
const cInner      = cursorEl.querySelector('.c-inner');
const cOuter      = cursorEl.querySelector('.c-outer');
const cAura       = cursorEl.querySelector('.c-aura');
const rippleCont  = document.getElementById('ripple-container');
const flashEl     = document.getElementById('gesture-flash');
const hLed        = document.getElementById('h-led');
const hTxt        = document.getElementById('h-txt');
const loadBar     = document.getElementById('load-bar');
const loadPct     = document.getElementById('load-pct');
const loadScr     = document.getElementById('loading');
const loadMsg     = document.getElementById('load-msg');
const hudEmoji    = document.getElementById('hud-emoji');
const hudLabel    = document.getElementById('hud-label');
const hudSub      = document.getElementById('hud-sub');
const hudFill     = document.getElementById('hud-fill');
const hudRing     = document.getElementById('hud-ring');
const hudCname    = document.getElementById('hud-cname');
const panelEl     = document.getElementById('panel');
const panelTab    = document.getElementById('panel-tab');
const imDot       = document.getElementById('im-dot');
const imLabel     = document.getElementById('im-label');

/* ─── Palette ─── */
const PALETTE = [
  { hex:'#ff2d78', name:'ROSE'     },
  { hex:'#00f5ff', name:'CYAN'     },
  { hex:'#bf5fff', name:'VIOLET'   },
  { hex:'#00ff88', name:'MINT'     },
  { hex:'#ff8c00', name:'AMBER'    },
  { hex:'#ffd700', name:'GOLD'     },
  { hex:'#00bfff', name:'SKY'      },
  { hex:'#ff6ec7', name:'PINK'     },
  { hex:'#39ff14', name:'LIME'     },
  { hex:'#ff073a', name:'RED'      },
  { hex:'#7df9ff', name:'ELECTRIC' },
  { hex:'#ffffff', name:'WHITE'    },
];

/* ─── App state ─── */
const S = {
  color:    '#ff2d78', colorName: 'ROSE', colorIdx: 0,
  brushSize: 8, glowAmt: 20, fadeSpeed: 7,
  drawMode: 'neon',
  gesture: 'none',
  /* FIX 2 — debounce */
  gestureBuffer: [],          // last N detected gestures
  N_CONFIRM: 4,               // frames required to confirm gesture
  confirmedGesture: 'none',
  colorCooldown: 0,           // Date.now() ms
  pinchCooldown: 0,
  COLOR_CD:  1200,            // ms between color swaps
  PINCH_CD:   900,
  inputMode: 'mouse',         // 'mouse' | 'hand'
};

/* Drawing */
let isDrawing = false;
let prevPt    = null;
let particles = [];

/* Smoothing for hand tracking */
let smX = -1, smY = -1;
const ALPHA = 0.48;

/* Mouse state */
let mouseDown = false;
let mouseX = innerWidth / 2, mouseY = innerHeight / 2;

/* ─── Canvas resize ─── */
function resizeCanvases() {
  const W = innerWidth, H = innerHeight;
  let snap = null;
  if (drawCanvas.width > 1) {
    const t = document.createElement('canvas');
    t.width = drawCanvas.width; t.height = drawCanvas.height;
    t.getContext('2d').drawImage(drawCanvas, 0, 0);
    snap = t;
  }
  drawCanvas.width = partCanvas.width = W;
  drawCanvas.height = partCanvas.height = H;
  if (snap) dCtx.drawImage(snap, 0, 0);
  introCanvas.width  = W;
  introCanvas.height = H;
}
window.addEventListener('resize', resizeCanvases);
resizeCanvases();

/* ═══════════════════════════════════════
   DRAWING ENGINE
   Segment-by-segment onto persistent canvas.
   ═══════════════════════════════════════ */
function drawSeg(x0, y0, x1, y1) {
  const { color:col, brushSize:sz, glowAmt:gw, drawMode:mode } = S;
  dCtx.save();
  dCtx.lineCap = 'round'; dCtx.lineJoin = 'round';

  if (mode === 'neon') {
    dCtx.globalAlpha = 0.10; dCtx.shadowBlur = gw*5; dCtx.shadowColor = col;
    dCtx.strokeStyle = col; dCtx.lineWidth = sz*5; stroke(x0,y0,x1,y1);

    dCtx.globalAlpha = 0.38; dCtx.shadowBlur = gw*2; dCtx.lineWidth = sz*2.2;
    stroke(x0,y0,x1,y1);

    dCtx.globalAlpha = 1; dCtx.shadowBlur = gw; dCtx.shadowColor = '#fff';
    dCtx.strokeStyle = '#fff'; dCtx.lineWidth = Math.max(1.5, sz*0.4);
    stroke(x0,y0,x1,y1);

  } else if (mode === 'laser') {
    dCtx.globalAlpha = 0.5; dCtx.shadowBlur = gw*0.9; dCtx.shadowColor = col;
    dCtx.strokeStyle = col; dCtx.lineWidth = Math.max(1, sz*0.6); stroke(x0,y0,x1,y1);

    dCtx.globalAlpha = 1; dCtx.shadowBlur = gw*7; dCtx.shadowColor = '#fff';
    dCtx.strokeStyle = '#fff'; dCtx.lineWidth = Math.max(0.8, sz*0.12); stroke(x0,y0,x1,y1);

  } else { // smoke
    for (let i = 3; i >= 0; i--) {
      dCtx.globalAlpha = 0.04 + i*0.01;
      dCtx.shadowBlur = gw*(1+i*1.4); dCtx.shadowColor = col;
      dCtx.strokeStyle = col; dCtx.lineWidth = sz*(2+i*2); stroke(x0,y0,x1,y1);
    }
    dCtx.globalAlpha = 0.26; dCtx.shadowBlur = 0;
    dCtx.strokeStyle = col; dCtx.lineWidth = sz*0.5; stroke(x0,y0,x1,y1);
  }
  dCtx.restore();
}

function stroke(x0,y0,x1,y1) {
  dCtx.beginPath(); dCtx.moveTo(x0,y0); dCtx.lineTo(x1,y1); dCtx.stroke();
}

function decayCanvas() {
  if (S.fadeSpeed === 0) return;
  const a = 0.003 + (S.fadeSpeed/9)*0.04;
  dCtx.save();
  dCtx.globalCompositeOperation = 'destination-out';
  dCtx.globalAlpha = a;
  dCtx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);
  dCtx.restore();
}

/* ═══════════════════════════════════════
   PARTICLES
   ═══════════════════════════════════════ */
function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random()*Math.PI*2;
    const spd = 0.5 + Math.random()*3.2;
    const orbit = Math.random() < 0.28;
    particles.push({
      x, y, color,
      vx: Math.cos(ang)*spd, vy: Math.sin(ang)*spd,
      life: 1, decay: 0.013 + Math.random()*0.028,
      size: 1.2 + Math.random()*2.4,
      orbit, oAng: ang, oR: 8+Math.random()*24, oSpd: (Math.random()-.5)*.12,
      ox: x, oy: y,
    });
  }
}

function tickParticles() {
  pCtx.clearRect(0, 0, partCanvas.width, partCanvas.height);
  particles = particles.filter(p => p.life > 0.01);
  pCtx.save();
  for (const p of particles) {
    if (p.orbit) {
      p.oAng += p.oSpd; p.oR *= 0.983;
      p.ox += p.vx*.2; p.oy += p.vy*.2;
      p.x = p.ox + Math.cos(p.oAng)*p.oR;
      p.y = p.oy + Math.sin(p.oAng)*p.oR;
    } else {
      p.vx *= .93; p.vy *= .93; p.vy += .024;
      p.x += p.vx; p.y += p.vy;
    }
    p.life -= p.decay;
    pCtx.globalAlpha = p.life*.88;
    pCtx.shadowBlur = 10; pCtx.shadowColor = p.color;
    pCtx.fillStyle = p.color;
    pCtx.beginPath();
    pCtx.arc(p.x, p.y, p.size*p.life, 0, Math.PI*2);
    pCtx.fill();
  }
  pCtx.restore();
}

/* ═══════════════════════════════════════
   CURSOR
   FIX 1: Cursor element lives at z-index 2147483647.
   It is moved by BOTH mousemove (for mouse mode) and
   MediaPipe results (for hand mode).
   It is NEVER hidden — opacity always 1.
   ═══════════════════════════════════════ */
function moveCursor(x, y) {
  cursorEl.style.left = x + 'px';
  cursorEl.style.top  = y + 'px';
}

function setCursorState(state) {
  // state: 'idle' | 'drawing' | 'paused'
  cursorEl.classList.toggle('drawing', state === 'drawing');
  cursorEl.classList.toggle('paused',  state === 'paused');
}

function colorCursor(hex) {
  cursorEl.style.setProperty('--cur', hex);
  cDot.style.boxShadow    = `0 0 12px 5px ${hex}`;
  cDot.style.background   = hex;
  cInner.style.borderColor = hex + 'cc';
  cOuter.style.borderColor = hex + '55';
  cAura.style.background   = `radial-gradient(circle, ${hex} 0%, transparent 68%)`;
}

/* ═══════════════════════════════════════
   MOUSE INPUT  (FIX 1 — full mouse mode)
   ═══════════════════════════════════════ */
document.addEventListener('mousemove', e => {
  mouseX = e.clientX;
  mouseY = e.clientY;

  // Move cursor via mouse at all times
  // (hand tracking overrides this when active, but mouse always works)
  if (S.inputMode === 'mouse') {
    moveCursor(mouseX, mouseY);
    colorCursor(S.color);

    if (mouseDown) {
      setCursorState('drawing');
      if (!isDrawing) {
        isDrawing = true;
        prevPt = { x: mouseX, y: mouseY };
        ripple(mouseX, mouseY, S.color);
        spawnParticles(mouseX, mouseY, S.color, 12);
      } else if (prevPt) {
        drawSeg(prevPt.x, prevPt.y, mouseX, mouseY);
        prevPt = { x: mouseX, y: mouseY };
        if (Math.random() < 0.35) spawnParticles(mouseX, mouseY, S.color, 1);
      }
    } else {
      setCursorState('idle');
      if (isDrawing) endStroke();
    }
  }
});

document.addEventListener('mousedown', e => {
  // Don't draw when clicking on UI
  if (e.target.closest('#header, #panel, #hud, #loading')) return;
  if (S.inputMode === 'mouse') {
    mouseDown = true;
  }
});

document.addEventListener('mouseup', () => {
  mouseDown = false;
  if (isDrawing && S.inputMode === 'mouse') endStroke();
  setCursorState('idle');
});

/* Prevent context menu from breaking drawing */
document.addEventListener('contextmenu', e => e.preventDefault());

/* ═══════════════════════════════════════
   RIPPLE + FLASH
   ═══════════════════════════════════════ */
function ripple(x, y, color, delay = 0) {
  setTimeout(() => {
    const el = document.createElement('div');
    el.className = 'rip';
    el.style.cssText = `left:${x}px;top:${y}px;color:${color};box-shadow:0 0 18px ${color}`;
    rippleCont.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }, delay);
}

function flash(type) {
  flashEl.className = '';
  void flashEl.offsetWidth;
  flashEl.className = 'fl-' + type;
}

/* ═══════════════════════════════════════
   HUD
   ═══════════════════════════════════════ */
const HUD = {
  draw:  { e:'☝️', l:'DRAWING',     s:'Tracing neon light',        c:'#00f5ff' },
  pause: { e:'✋', l:'PAUSED',      s:'Brush lifted',              c:'#ff8c00' },
  color: { e:'✌️', l:'COLOR SWAP',  s:'V-sign — palette cycling',  c:'#bf5fff' },
  pinch: { e:'🤏', l:'WIPE',        s:'Clearing canvas',           c:'#ff2d78' },
  none:  { e:'👋', l:'NO HAND',     s:'Show your hand to start',   c:'rgba(255,255,255,.35)' },
  mouse: { e:'🖱️', l:'MOUSE MODE',  s:'Click and drag to draw',    c:'#00f5ff' },
};

function setHUD(key) {
  const d = HUD[key] || HUD.none;
  hudEmoji.textContent  = d.e;
  hudLabel.textContent  = d.l;
  hudLabel.style.color  = d.c;
  hudSub.textContent    = d.s;
}

function syncHUDColor() {
  hudFill.style.background   = S.color;
  hudRing.style.borderColor  = S.color + 'aa';
  hudRing.style.boxShadow    = `0 0 14px ${S.color}55`;
  hudCname.textContent = S.colorName;
  hudCname.style.color = S.color;
}

function popHUDColor() {
  syncHUDColor();
  hudCname.classList.remove('pop');
  void hudCname.offsetWidth;
  hudCname.classList.add('pop');
}

/* ═══════════════════════════════════════
   INPUT MODE BANNER
   ═══════════════════════════════════════ */
function setInputMode(mode) {
  S.inputMode = mode;
  if (mode === 'hand') {
    imDot.classList.add('hand');
    imLabel.textContent = 'HAND MODE';
    setHUD('none');
  } else {
    imDot.classList.remove('hand');
    imLabel.textContent = 'MOUSE MODE';
    setHUD('mouse');
  }
}

/* ═══════════════════════════════════════
   GESTURE DETECTION  (FIX 2 — debounced)
   ═══════════════════════════════════════ */
function fingerUp(lm, tip, pip) {
  return lm[tip].y < lm[pip].y - 0.014;
}

function rawGesture(lm) {
  const iUp = fingerUp(lm, 8,  6);
  const mUp = fingerUp(lm, 12, 10);
  const rUp = fingerUp(lm, 16, 14);
  const pUp = fingerUp(lm, 20, 18);

  const W = drawCanvas.width, H = drawCanvas.height;
  const pd = Math.hypot((lm[4].x-lm[8].x)*W, (lm[4].y-lm[8].y)*H);
  if (pd < 52 && !mUp && !rUp && !pUp) return 'pinch';

  if (iUp && mUp && rUp && pUp) return 'pause';
  if (iUp && mUp && !rUp && !pUp) return 'color';
  if (iUp && !mUp && !rUp && !pUp) return 'draw';
  return 'pause';
}

/* Push to circular buffer, return majority if all N_CONFIRM match */
function debounceGesture(raw) {
  const buf = S.gestureBuffer;
  buf.push(raw);
  if (buf.length > S.N_CONFIRM) buf.shift();
  if (buf.length < S.N_CONFIRM) return S.confirmedGesture; // not enough data yet
  // All N frames must agree
  const allSame = buf.every(g => g === buf[0]);
  if (allSame) {
    S.confirmedGesture = buf[0];
  }
  return S.confirmedGesture;
}

/* ═══════════════════════════════════════
   MEDIAPIPE RESULT
   ═══════════════════════════════════════ */
function onResults(results) {
  if (!results.multiHandLandmarks || !results.multiHandLandmarks.length) {
    if (isDrawing) endStroke();
    S.gesture = 'none';
    S.gestureBuffer = [];
    S.confirmedGesture = 'none';
    setHUD('none');
    // In hand mode: cursor stays at last known hand position
    // but we switch to mouse if hand is gone for a bit
    return;
  }

  // Hand is present — switch to hand mode
  if (S.inputMode !== 'hand') setInputMode('hand');

  const lm = results.multiHandLandmarks[0];
  const W  = drawCanvas.width, H = drawCanvas.height;

  const rawX = (1 - lm[8].x) * W;
  const rawY = lm[8].y * H;
  if (smX < 0) { smX = rawX; smY = rawY; }
  smX += ALPHA * (rawX - smX);
  smY += ALPHA * (rawY - smY);
  const x = smX, y = smY;

  // Always move cursor to hand position
  moveCursor(x, y);
  colorCursor(S.color);

  // Debounce gesture (FIX 2)
  const raw      = rawGesture(lm);
  const gesture  = debounceGesture(raw);
  S.gesture      = gesture;

  const now = Date.now();

  // Color: fires once per gesture-entry, not every frame
  if (gesture === 'color' && S.prevConfirmed !== 'color' && now > S.colorCooldown) {
    cycleColor(x, y);
    S.colorCooldown = now + S.COLOR_CD;
    flash('color');
  }

  // Pinch
  if (gesture === 'pinch' && S.prevConfirmed !== 'pinch' && now > S.pinchCooldown) {
    clearCanvas();
    ripple(x, y, '#ff2d78', 0);
    ripple(x, y, '#00f5ff', 110);
    ripple(x, y, '#bf5fff', 220);
    S.pinchCooldown = now + S.PINCH_CD;
    flash('clear');
    if (isDrawing) endStroke();
  }

  S.prevConfirmed = gesture;

  // Cursor visual state
  if (gesture === 'draw') {
    setCursorState('drawing');
    if (!isDrawing) {
      isDrawing = true; prevPt = { x, y };
      ripple(x, y, S.color);
      spawnParticles(x, y, S.color, 14);
    } else if (prevPt) {
      drawSeg(prevPt.x, prevPt.y, x, y);
      prevPt = { x, y };
      if (Math.random() < 0.38) spawnParticles(x, y, S.color, 1);
    }
  } else {
    setCursorState('paused');
    if (isDrawing) endStroke();
  }

  setHUD(gesture);
}

function endStroke() { isDrawing = false; prevPt = null; }

/* ═══════════════════════════════════════
   COLOR + CANVAS
   ═══════════════════════════════════════ */
function cycleColor(x, y) {
  S.colorIdx  = (S.colorIdx + 1) % PALETTE.length;
  applyColor(S.colorIdx);
  if (x !== undefined) spawnParticles(x, y, S.color, 20);
}

function applyColor(idx, hex, name) {
  if (hex) { S.color = hex; S.colorName = name; S.colorIdx = idx; }
  else      { const p = PALETTE[idx]; S.color = p.hex; S.colorName = p.name; S.colorIdx = idx; }
  syncColorUI();
}

function syncColorUI() {
  document.querySelectorAll('.csw').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.idx) === S.colorIdx)
  );
  const cc = document.getElementById('custom-color');
  if (cc) cc.value = S.color;
  colorCursor(S.color);
  popHUDColor();
}

function clearCanvas() {
  let step = 0;
  const go = () => {
    dCtx.save();
    dCtx.globalCompositeOperation = 'destination-out';
    dCtx.globalAlpha = 0.22;
    dCtx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);
    dCtx.restore();
    if (++step < 16) requestAnimationFrame(go);
    else dCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
  };
  go();
}

function saveCanvas() {
  const exp = document.createElement('canvas');
  exp.width = drawCanvas.width; exp.height = drawCanvas.height;
  const ec  = exp.getContext('2d');
  ec.fillStyle = '#03030a';
  ec.fillRect(0, 0, exp.width, exp.height);
  ec.drawImage(drawCanvas, 0, 0);
  ec.drawImage(partCanvas, 0, 0);
  const a = document.createElement('a');
  a.href = exp.toDataURL('image/png');
  a.download = `neon-air-${Date.now()}.png`;
  a.click();
}

/* ═══════════════════════════════════════
   MAIN RENDER LOOP
   ═══════════════════════════════════════ */
function renderLoop() {
  decayCanvas();
  tickParticles();
  requestAnimationFrame(renderLoop);
}
renderLoop();

/* ═══════════════════════════════════════
   LOGO CANVAS ANIMATION
   Spinning neon ◈ glyph
   ═══════════════════════════════════════ */
let logoAngle = 0;
function animateLogo() {
  const W = logoCanvas.width, H = logoCanvas.height;
  lCtx.clearRect(0, 0, W, H);
  lCtx.save();
  lCtx.translate(W/2, H/2);
  lCtx.rotate(logoAngle);
  lCtx.font = `bold ${W*0.72}px "Orbitron", monospace`;
  lCtx.fillStyle = '#ff2d78';
  lCtx.shadowColor = '#ff2d78';
  lCtx.shadowBlur = 14;
  lCtx.textAlign = 'center';
  lCtx.textBaseline = 'middle';
  lCtx.fillText('◈', 0, 0);
  lCtx.restore();
  logoAngle += 0.018;
  requestAnimationFrame(animateLogo);
}
animateLogo();

/* ═══════════════════════════════════════
   INTRO SCREEN — CINEMATIC PARTICLE FIELD
   ═══════════════════════════════════════ */
const introParticles = [];
const INTRO_COLORS = ['#ff2d78','#00f5ff','#bf5fff','#00ff88','#ffd700'];

function initIntroParticles() {
  const W = introCanvas.width, H = introCanvas.height;
  for (let i = 0; i < 120; i++) {
    introParticles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      size: 0.8 + Math.random() * 2.2,
      color: INTRO_COLORS[Math.floor(Math.random() * INTRO_COLORS.length)],
      alpha: 0.2 + Math.random() * 0.6,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: 0.01 + Math.random() * 0.025,
    });
  }
}

let introRunning = true;
function animateIntro() {
  if (!introRunning) return;
  const W = introCanvas.width, H = introCanvas.height;
  iCtx.clearRect(0, 0, W, H);

  // Draw connections between nearby particles
  iCtx.save();
  for (let i = 0; i < introParticles.length; i++) {
    for (let j = i + 1; j < introParticles.length; j++) {
      const a = introParticles[i], b = introParticles[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 100) {
        iCtx.globalAlpha = (1 - d/100) * 0.12;
        iCtx.strokeStyle = a.color;
        iCtx.lineWidth   = 0.5;
        iCtx.shadowBlur  = 0;
        iCtx.beginPath();
        iCtx.moveTo(a.x, a.y);
        iCtx.lineTo(b.x, b.y);
        iCtx.stroke();
      }
    }
  }
  iCtx.restore();

  // Draw + move particles
  iCtx.save();
  for (const p of introParticles) {
    p.x  += p.vx; p.y  += p.vy;
    p.pulse += p.pulseSpeed;
    if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
    if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;

    const a = p.alpha * (0.6 + 0.4 * Math.sin(p.pulse));
    iCtx.globalAlpha = a;
    iCtx.shadowBlur  = 12;
    iCtx.shadowColor = p.color;
    iCtx.fillStyle   = p.color;
    iCtx.beginPath();
    iCtx.arc(p.x, p.y, p.size, 0, Math.PI*2);
    iCtx.fill();
  }
  iCtx.restore();

  requestAnimationFrame(animateIntro);
}

/* Rotate tips */
let tipIdx = 0;
const tips = document.querySelectorAll('.ld-tip');
function rotateTips() {
  tips.forEach(t => t.classList.remove('active'));
  tipIdx = (tipIdx + 1) % tips.length;
  tips[tipIdx].classList.add('active');
}

/* ═══════════════════════════════════════
   MEDIAPIPE SETUP
   ═══════════════════════════════════════ */
const hands = new Hands({
  locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`,
});
hands.setOptions({
  maxNumHands: 1, modelComplexity: 0,
  minDetectionConfidence: 0.68, minTrackingConfidence: 0.58,
});
hands.onResults(onResults);

/* ═══════════════════════════════════════
   BOOT
   ═══════════════════════════════════════ */
async function boot() {
  initIntroParticles();
  animateIntro();

  // Tip rotation during loading
  const tipTimer = setInterval(rotateTips, 2200);

  setLoadMsg('Requesting camera access…');
  setLoadBar(15);

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = stream;
    await new Promise(res => { video.onloadedmetadata = res; });
    await video.play();

    setLoadBar(55); setLoadMsg('Loading hand tracking model…');

    // Direct rAF frame feed — no Camera wrapper
    let mpBusy = false;
    async function feedFrame() {
      if (!mpBusy && video.readyState >= 2) {
        mpBusy = true;
        try { await hands.send({ image: video }); } catch(_) {}
        mpBusy = false;
      }
      requestAnimationFrame(feedFrame);
    }

    // Warm up model
    await hands.send({ image: video });
    setLoadBar(90); setLoadMsg('Ready!');

    setTimeout(() => {
      clearInterval(tipTimer);
      introRunning = false;
      loadScr.classList.add('done');
      hLed.classList.add('on');
      hTxt.textContent = 'Hand tracking ready';
      // Start in mouse mode; hand mode activates when hand detected
      setInputMode('mouse');
      setHUD('mouse');
      // Position cursor at mouse centre immediately
      moveCursor(innerWidth/2, innerHeight/2);
      colorCursor(S.color);
      requestAnimationFrame(feedFrame);
    }, 700);

  } catch (err) {
    console.error(err);
    clearInterval(tipTimer);
    setLoadMsg('⚠ Camera denied. Falling back to mouse mode.');
    setLoadBar(100);
    // Still functional — mouse mode only
    setTimeout(() => {
      introRunning = false;
      loadScr.classList.add('done');
      hTxt.textContent = 'Mouse mode only';
      setInputMode('mouse');
      setHUD('mouse');
      moveCursor(innerWidth/2, innerHeight/2);
      colorCursor(S.color);
    }, 1800);
  }
}

function setLoadMsg(t) { loadMsg.textContent = t; }
function setLoadBar(p) {
  loadBar.style.width = p + '%';
  if (loadPct) loadPct.textContent = p + '%';
}

/* ═══════════════════════════════════════
   UI EVENTS
   ═══════════════════════════════════════ */

panelTab.addEventListener('click', () => panelEl.classList.toggle('open'));

document.querySelectorAll('.csw').forEach(btn => {
  btn.addEventListener('click', () => applyColor(parseInt(btn.dataset.idx)));
});

document.getElementById('custom-color').addEventListener('input', e => {
  const hex = e.target.value;
  S.color = hex; S.colorName = 'CUSTOM';
  document.querySelectorAll('.csw').forEach(b => b.classList.remove('active'));
  colorCursor(hex); popHUDColor();
});

function bindSlider(id, lblId, key) {
  const el = document.getElementById(id);
  const lbl = lblId ? document.getElementById(lblId) : null;
  const upd = () => {
    S[key] = parseFloat(el.value);
    if (lbl) lbl.textContent = parseInt(el.value);
    const pct = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty('--pct', pct + '%');
  };
  el.addEventListener('input', upd); upd();
}
bindSlider('brush-size', 'val-brush', 'brushSize');
bindSlider('glow-amt',   'val-glow',  'glowAmt');
bindSlider('fade-speed',  null,       'fadeSpeed');

document.querySelectorAll('.mbtn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mbtn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    S.drawMode = btn.dataset.mode;
  });
});

document.getElementById('btn-clear').addEventListener('click', () => {
  clearCanvas(); flash('clear');
  const cx = innerWidth/2, cy = innerHeight/2;
  ripple(cx, cy, '#ff2d78', 0); ripple(cx, cy, '#00f5ff', 110);
});
document.getElementById('btn-save').addEventListener('click', saveCanvas);

document.addEventListener('keydown', e => {
  if (['INPUT','TEXTAREA'].includes(e.target.tagName)) return;
  switch (e.key.toLowerCase()) {
    case 'c': clearCanvas(); flash('clear'); ripple(innerWidth/2,innerHeight/2,'#ff2d78'); break;
    case 's': saveCanvas(); break;
    case 'p': panelEl.classList.toggle('open'); break;
    case 'm': {
      const modes = ['neon','laser','smoke'];
      S.drawMode = modes[(modes.indexOf(S.drawMode)+1) % 3];
      document.querySelectorAll('.mbtn').forEach(b =>
        b.classList.toggle('active', b.dataset.mode === S.drawMode));
      break;
    }
    default: {
      const n = parseInt(e.key);
      if (!isNaN(n) && n >= 1 && n <= PALETTE.length) applyColor(n - 1);
    }
  }
});

/* ─── Init ─── */
colorCursor(S.color);
syncHUDColor();
boot();
