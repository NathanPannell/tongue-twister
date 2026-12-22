// One frame: advance the game, draw it, then draw particles and flashes on the 2D canvas. ui.js follows with the screen.
let shake = 0, flashA = 0, flashC = '#ffffff', parts = [], inked = false;
let frameDt = 1 / 60;                                     // real seconds since the last frame (game.js animates with it)
function resetJuice() { shake = flashA = 0; parts = []; }

// ---------- juice the game can ask for ----------
const flash = (c = '#ffffff', a = 0.5) => { if (!calm()) { flashC = c; flashA = Math.max(flashA, a); } };
const squash = (o, amt = 0.35) => { o.sq = amt; };
function burst(x, y, col, n = 12, sp = 1) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (6 + Math.random() * 22) * sp * U; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, col }); }
}

function update(dt) {
  frameDt = dt;
  const s = screenNow();
  if (s === 'count') countT = Math.max(0, countT - dt);
  if (state === 'play' && !paused && countT <= 0) {
    t += dt; GAME.update(dt); emit('update', dt);
  }
  if (paused) return;
  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.exp(-3.2 * dt); p.vx *= k; p.vy = p.vy * k + U * 26 * dt; p.life -= dt; }
  if (parts.length) parts = parts.filter(p => p.life > 0);
  shake = calm() ? 0 : Math.max(0, shake - dt * 30); flashA = Math.max(0, flashA - dt * 2.5);
}

let frameNo = 0;
function draw() {
  const s = screenNow(), world = s === 'play' || s === 'count' || (s === 'pause' && (menuOpen || frameNo % 12 === 0));   // paused: 5 frames a second is plenty
  frameNo++; if (!world && s === 'pause') return;                              // keep the frozen picture as it is
  if (inked) { ctx.clearRect(0, 0, W, H); inked = false; }
  if (!world) return;
  GAME.draw(); drawJuice();
  setIf('cv', inked ? '1' : '0', v => { cv.style.opacity = v; });               // an empty canvas is skipped by the compositor but still takes taps
  emit('draw', {});                                                            // the 3D world renders after this
}
function drawJuice() {
  if (parts.length) { ctx.save(); for (const p of parts) { const k = Math.max(0, Math.min(1, p.life * 1.6)); ctx.globalAlpha = k; ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, U * 0.6 * (0.4 + k), 0, 7); ctx.fill(); } ctx.restore(); inked = true; }
  if (flashA > 0) { ctx.globalAlpha = flashA; ctx.fillStyle = flashC; ctx.fillRect(0, 0, W, H); inked = true; }
  ctx.globalAlpha = 1;
}
// run f(v) only when v changed since the last call with this key: keeps per-frame code off the DOM
const seen = {};
function setIf(k, v, f) { if (seen[k] === v) return false; seen[k] = v; f(v); return true; }
