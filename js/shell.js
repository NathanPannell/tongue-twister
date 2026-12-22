// ===================================================================
// THEME: every name, colour and line of copy lives here, so a theming
// twist is an edit to this object only.
// ===================================================================
const THEME = {
  name: 'Tongue Twister',
  howTo: ['HOLD to shoot your sticky tongue and swing.', 'LET GO to slingshot up. Burst into the sky first!'],
  hint: 'HOLD = tongue · RELEASE = fling',
  fg: '#ffffff',
  key: 'vbl-002.',                                          // localStorage prefix
  music: false,                                             // procedural music loop during play (respects mute)
  // LOOK: one word sets the UI flavor, polish pass, palette and backdrop together (table below, packs/art/STYLES.md).
  // 'candy' (glossy 2D, Royal Match) | 'toy' (3D, Brawl Stars) | 'material' (MAT pack) | 'dusk' (silhouettes + parallax, Alto's) | 'cozy' (warm, light)
  // ?look=dusk previews one. Anything set in THEME itself wins over the look: bg, accent, danger, players, hintCol, sky, ground, layers, light, ui, polish.
  look: 'candy',
  customUI: true,                                           // ui.js + ui.css (orchestrator) own home, death cards, WIN/LOSE
};
const LOOKS = {
  candy:    { ui: 'arcade', bg: '#2b1d5c', accent: '#ffd34d', danger: '#ff5a6e', players: ['#77ccff', '#ff8ad8', '#7fffb0', '#ffb347'], hintCol: '#cfe',
              polish: { grade: 'warm', bloom: 0.25, vignette: 0.35, dust: 16, light: 0.45 } },
  toy:      { ui: 'arcade', bg: '#3a2440', accent: '#ffcc33', danger: '#ff5a3c', players: ['#e5384f', '#5f9a7e', '#ffb31f', '#7cc6e8'], hintCol: '#fff',
              polish: { grade: 'warm', bloom: 0.2, vignette: 0.3, dust: 0, light: 0.35 } },          // pair with W3.look('clay' | 'candy')
  material: { ui: 'clay', bg: '#2e1832', accent: '#ffb31f', danger: '#e5384f', players: ['#ff6b8b', '#6bd5ff', '#ffd45c', '#8be28b'], hintCol: '#fff',
              polish: { grade: 'warm', bloom: 0.1, vignette: 0.22, dust: 0, light: 0.3 } },          // pair with MAT.style('jelly' | ...)
  dusk:     { ui: 'zen', bg: '#e98a6f', accent: '#fff1c9', danger: '#3a1d4a', players: ['#2a1d3d', '#5b2a4e', '#1d3557', '#3d2a1d'], hintCol: '#fff',
              sky: ['#3d3270', '#f6a77e'], ground: '#24183a', layers: 'mountains',
              polish: { grade: 'dusk', bloom: 0.3, vignette: 0.4, dust: 30, light: 0.7 } },
  cozy:     { ui: 'clay', bg: '#f3e1c0', accent: '#ff9f43', danger: '#d9534f', players: ['#e76f51', '#2a9d8f', '#e9c46a', '#8d6cab'], hintCol: '#5a3d2b', light: true,
              sky: ['#bfe3e0', '#fbe9c6'], ground: '#7fa36b', layers: 'hills',
              polish: { grade: 'warm', bloom: 0.06, vignette: 0.2, dust: 10, light: 0.3 } },
};
(() => {                                                    // fill in what THEME doesn't set from the chosen look
  const k = new URLSearchParams(location.search).get('look') || THEME.look, L = LOOKS[k] || LOOKS.candy, own = new URLSearchParams(location.search).get('look') ? {} : THEME;
  for(const [key, v] of Object.entries(L)) if(!(key in own)) THEME[key] = v;
  THEME.look = LOOKS[k] ? k : 'candy';
})();
// Modes shown on the title screen. Remove 'duo' if it doesn't fit the game.
const MODES = [
  { id: 'cpu', label: 'Play with CPU', players: 2, cpu: [1] },
  { id: 'friend', label: 'Play with a Friend', players: 2, remote: [1], onPick: () => NET.open(), onRestart: () => NET.open(NET.room, true) },
];

// ---------- canvas + unit ----------
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W, H, U, CX, CY;
function resize(){
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight; cv.width = W*dpr; cv.height = H*dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  U = Math.min(W/80, H/100); CX = W/2; CY = H/2;   // U: layout unit, works in portrait and landscape
}
addEventListener('resize', resize); resize();

// ---------- storage ----------
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(THEME.key + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(THEME.key + k, JSON.stringify(v)); } catch {} },
};

// ---------- UI kit: HUD and screens as styled HTML over the canvas ----------
// The game only sets state; uiFrame() turns it into a score pill, toasts and one card per screen.
// Packs add a line to the current card with uiLine(s, ...textArgs) (falls back to canvas text in 'canvas' mode).
const UIK = (() => {
  const flavor = new URLSearchParams(location.search).get('ui') || THEME.ui || 'glass';
  const on = flavor !== 'canvas';
  const FONTS = { arcade: 'Lilita+One', clay: 'Fredoka:wght@500;600;700', glass: 'Outfit:wght@500;700;800', zen: 'Josefin+Sans:wght@300;400;600' };
  const flavorOk = FONTS[flavor] ? flavor : 'arcade';
  if(on){
    document.body.classList.add('uk', 'ui-' + flavorOk); if(THEME.light){ document.body.classList.add('lightbg'); document.body.style.setProperty('--ink', THEME.hintCol); }
  }
  const display = { arcade: "'Lilita One',system-ui,sans-serif", clay: "'Fredoka',system-ui,sans-serif", glass: "'Outfit',system-ui,sans-serif", zen: "'Josefin Sans',system-ui,sans-serif" }[flavorOk];
  const font = !on ? 'system-ui,-apple-system,Segoe UI,sans-serif' : flavorOk === 'zen' ? display : "'Nunito',system-ui,sans-serif";   // canvas text (floats, pack lines) uses the body font
  return { on, flavor: flavorOk, font, display, notes: [], last: {} };
})();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SPK = m => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>${m ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M16.5 8.5a5 5 0 0 1 0 7M19.5 5.5a9 9 0 0 1 0 13"/>'}</svg>`;

// ---------- audio (created on first input) ----------
const muteBtn = document.getElementById('mute');
let AC = null, muted = store.get('muted', false) || /[?&]mute=1/.test(location.search) || !!navigator.webdriver;   // ?mute=1 and automated browsers start silent
const setMute = () => { if(UIK.on){ muteBtn.innerHTML = SPK(muted); muteBtn.setAttribute('aria-pressed', muted); } else muteBtn.textContent = muted ? '🔇 Muted' : '🔊 Sound'; };
setMute();
function audio(){ if(!AC){ try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } if(AC && AC.state === 'suspended') AC.resume(); }
function tone(f, d=0.08, type='sine', vol=0.15, slide=0, delay=0){
  if(muted || !AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
}
const sfx = {
  press: (i=0) => tone(420 - i*90, 0.06, 'triangle', 0.08, 200),
  point: (n=1) => tone(660 + Math.min(n,12)*60, 0.12, 'sine', 0.14),
  hurt:  () => tone(220, 0.25, 'square', 0.12, -100),
  boom:  () => { tone(160, 0.5, 'sawtooth', 0.2, -130); tone(90, 0.6, 'square', 0.1, -50); },
  start: () => { tone(440, 0.1, 'triangle', 0.1); tone(660, 0.12, 'triangle', 0.1, 0, 0.09); },
  level: () => { tone(520, 0.15, 'triangle', 0.1); tone(780, 0.2, 'triangle', 0.1, 0, 0.12); },
};
const buzz = p => { if(navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); };

// ---------- juice (pack 7): hit-stop, flash, squash, music ----------
let hitT = 0, flashA = 0, flashC = '#ffffff';
const hitstop = s => { hitT = Math.max(hitT, s); };                 // freeze the game for s seconds on impact
let slowK = 1, slowT = 0;
const slowmo = (k = 0.3, s = 0.7) => { slowK = k; slowT = s; };     // run the game at k speed for s real seconds (deaths, near misses, finales)
const flash = (c = '#ffffff', a = 0.5) => { flashC = c; flashA = Math.max(flashA, a); };
const squash = (o, amt = 0.35) => { o.sq = amt; };                   // set on impact/jump; decays in update
const sqScale = o => { const q = o.sq || 0; return [1 + q, 1 - q]; }; // ctx.scale(...sqScale(o)) when drawing o
const music = (() => {
  let timer = null, step = 0, next = 0;
  const bass = [0, 0, 7, 0, 5, 0, 3, 5], arp = [12, 15, 19, 22, 19, 15, 12, 10], hz = n => 110 * Math.pow(2, n / 12);
  function tick(){
    if(!AC) return;
    if(muted || paused || state !== 'play'){ next = AC.currentTime + 0.05; return; }
    const spb = 60 / (112 + level * 6) / 2;                          // eighth notes, faster each level
    while(next < AC.currentTime + 0.12){
      const d = Math.max(0, next - AC.currentTime);
      if(step % 2 === 0) tone(hz(bass[(step >> 1) % 8]), spb * 1.6, 'triangle', 0.06, 0, d);
      if(level >= 2) tone(hz(arp[step % 8]), spb * 0.6, 'square', 0.016, 0, d);
      if(step % 4 === 2) tone(1800, 0.02, 'square', 0.012, -1200, d);
      next += spb; step++;
    }
  }
  return { start(){ if(THEME.music && !timer){ next = AC ? AC.currentTime + 0.05 : 0; step = 0; timer = setInterval(tick, 40); } },
           stop(){ clearInterval(timer); timer = null; } };
})();

// ---------- DOM buttons ----------
const modesEl = document.getElementById('modes'), shareBtn = document.getElementById('share');
const scrEl = document.getElementById('scr'), actsEl = document.getElementById('acts'), playBtn = document.getElementById('play'), hudEl = document.getElementById('hud'), toastEl = document.getElementById('toast'), hintEl = document.getElementById('hint');
if(UIK.on){ actsEl.appendChild(modesEl); actsEl.appendChild(shareBtn);
  playBtn.addEventListener('pointerdown', e => e.stopPropagation());
  playBtn.addEventListener('click', e => { e.stopPropagation(); audio(); if(paused){ paused = false; last = performance.now(); return; } if(state === 'over') (modeDef().onRestart || start)(mode); else (MODES[0].onPick || start)(MODES[0].id); });
  scrEl.addEventListener('pointerdown', e => { if(e.target.closest('button,input,a')) return; e.preventDefault(); press(0); }); }
for(const el of [muteBtn, modesEl, shareBtn]) el.addEventListener('pointerdown', e => e.stopPropagation());
muteBtn.addEventListener('click', e => { e.stopPropagation(); muted = !muted; store.set('muted', muted); setMute(); audio(); asset('MUSIC', 'mute', muted); });
function buildModes(){                       // called after packs load, so packs can add modes
  modesEl.innerHTML = '';
  MODES.forEach((m, i) => {
    const b = document.createElement('button');
    b.innerHTML = m.label + (m.sub ? `<small>${m.sub}</small>` : '');
    b.style.setProperty('--c', THEME.players[i % THEME.players.length]); if(!UIK.on) b.style.background = THEME.players[i % THEME.players.length];
    b.addEventListener('click', e => { e.stopPropagation(); (m.onPick || start)(m.id); });
    modesEl.appendChild(b);
  });
  modesEl.hidden = MODES.length < 2 || state === 'play';
}

// ---------- share card (pack 6): picture of the result + native share sheet ----------
let snap = null;                              // copy of the canvas at the moment of game over
async function shareCard(){
  const c = document.createElement('canvas'); c.width = c.height = 1080; const g = c.getContext('2d');
  g.fillStyle = THEME.bg; g.fillRect(0, 0, 1080, 1080);
  if(snap){ const s = Math.min(1000 / snap.width, 600 / snap.height), w = snap.width * s, h = snap.height * s;
    g.globalAlpha = 0.85; g.drawImage(snap, (1080 - w) / 2, 300 + (600 - h) / 2, w, h); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 4; g.strokeRect((1080 - w) / 2, 300 + (600 - h) / 2, w, h); }
  const T = (str, y, size, col = THEME.fg, wt = 800) => { g.fillStyle = col; g.font = `${wt} ${size}px system-ui,Segoe UI,sans-serif`; g.textAlign = 'center'; g.fillText(str, 540, y); };
  T(THEME.name, 120, 84);
  T(resultLine(), 230, 64, THEME.accent);
  T(location.host, 1000, 40, 'rgba(255,255,255,.75)', 600);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], `${THEME.key.replace(/\W/g, '') || 'score'}.png`, { type: 'image/png' });
  const text = shareText();
  try {
    if(navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: THEME.name, text }); return 'Shared!'; }
    if(navigator.share){ await navigator.share({ title: THEME.name, text, url: location.origin }); return 'Shared!'; }
  } catch (e) { if(e && e.name === 'AbortError') return null; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  try { await navigator.clipboard.writeText(text); } catch {}
  return 'Image saved · link copied';
}
shareBtn.addEventListener('click', async e => {
  e.stopPropagation(); const label = await shareCard(); if(label) shareBtn.textContent = label;
});

// ---------- assets (two-chat mode): call published art/audio safely ----------
// asset('RATS', 'build', W3, 0) calls window.RATS.build(...) if that file is loaded and returns undefined if it is
// missing or throws, so gameplay always has a fallback and a bad asset can't crash a round. See CONTRACT.md.
const assetWarned = {};
function asset(name, fn, ...a){ const o = window[name]; if(!o || typeof o[fn] !== 'function') return undefined;
  try { return o[fn](...a); } catch(e){ if(!assetWarned[name + fn]){ assetWarned[name + fn] = 1; console.warn('asset ' + name + '.' + fn + ' threw:', e); } return undefined; } }
const hasAsset = name => typeof window[name] === 'object' && window[name] !== null;

// ---------- hooks for packs ----------
const hooks = {};
const on = (k, f) => (hooks[k] = hooks[k] || []).push(f);           // 'start' 'update' 'kill' 'over' 'draw' 'press'
const emit = (k, ...a) => (hooks[k] || []).forEach(f => f(...a));
// Seeded RNG: use rng() (not Math.random) for anything every player must see the same: spawns, levels, layouts.
let seed = 1;
function rng(){ seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }

// ---------- core state ----------
let state = 'title';          // title | play | over
let mode = MODES[0].id, paused = false;
let players = [], t = 0, overT = 0, shake = 0, parts = [], floats = [], level = 1, levelT = 0, newBest = false;
let best = store.get('best', 0);
const series = [0, 0, 0, 0];
const modeDef = () => MODES.find(m => m.id === mode) || MODES[0];

function start(m, s){
  audio(); mode = m; state = 'play'; paused = false; t = 0; overT = 0; shake = 0; hitT = 0; flashA = 0;
  parts = []; floats = []; level = 1; levelT = 2; newBest = false; snap = null;
  seed = s === undefined ? (Math.random() * 2 ** 31) | 0 : s;
  const md = modeDef();
  players = Array.from({ length: md.players }, (_, i) => ({
    id: i + 1, col: THEME.players[i], score: 0, combo: 0, alive: true, inv: 0, sq: 0,
    remote: (md.remote || []).includes(i),             // remote players are driven by a pack (online), not by GAME physics
    ...GAME.newPlayer(i, md.players),
  }));
  GAME.init();
  modesEl.hidden = true; shareBtn.hidden = true; sfx.start(); music.start();
  emit('start', m);
}
function kill(p){
  if(!p.alive) return;
  p.alive = false; sfx.boom(); shake = 14; buzz([60, 40, 120]); hitstop(0.12); flash(THEME.danger, 0.35);
  emit('kill', p);
  if(players.length > 1 && players.some(q => q.alive)) floatText(`P${p.id} is out!`, CX, CY, p.col, 1.5);
  if(players.every(q => !q.alive)) gameOver();
}
function gameOver(){
  snap = document.createElement('canvas'); snap.width = cv.width; snap.height = cv.height; snap.getContext('2d').drawImage(cv, 0, 0);
  music.stop(); state = 'over'; overT = 0; shareBtn.hidden = false; shareBtn.textContent = players.length > 1 ? 'Share result' : 'Share score';
  if(players.length === 1 && players[0].score > best){ best = players[0].score; newBest = true; store.set('best', best); }
  if(players.length > 1){ const w = winner(); if(w) series[w.id - 1]++; }
  emit('over');
}
function winner(){ const s = [...players].sort((a, b) => b.score - a.score); return s[0].score > s[1].score ? s[0] : null; }
function resultLine(){
  if(players.length > 1){ const w = winner(); return (w ? `P${w.id} wins · ` : 'Draw · ') + players.map(p => p.score).join(' – '); }
  return `Score ${players[0] ? players[0].score : 0}`;
}
function shareText(){
  if(players.length > 1) return `${THEME.name}: ${players.map(p => `P${p.id} ${p.score}`).join(' vs ')}. Play: ${location.origin}`;
  return `I scored ${players[0] ? players[0].score : 0} in ${THEME.name}. Beat me: ${location.origin}`;
}
function addScore(p, n, x, y){ p.score += n; if(x !== undefined) floatText('+' + n, x, y, p.col); }

// ---------- input: keyboard + pointer, split by player ----------
// P1: Space/Enter/A/W/S/D/arrows-left/up/ShiftLeft  ·  P2: L/K/J/I/ArrowRight/ShiftRight  · pointer: left/right half
const P1_KEYS = ['KeyA','KeyS','KeyD','KeyW','ShiftLeft','ArrowLeft','ArrowUp'];
const P2_KEYS = ['KeyL','KeyK','KeyJ','KeyI','ShiftRight','ArrowRight','ArrowDown'];
let inputLock = false;                         // packs set this while a lobby or dialog owns the screen
function press(who){
  audio();
  if(inputLock) return;
  if(paused){ paused = false; last = performance.now(); return; }
  if(state === 'title'){ (MODES[0].onPick || start)(MODES[0].id); return; }
  if(state === 'over') return;                                // Rematch / Home buttons only
  const locals = players.filter(q => !q.remote);
  const p = locals.length === 1 ? locals[0] : locals[who] || locals[0];
  if(p && p.alive){ GAME.press(p); emit('press', p); }
}
addEventListener('keydown', e => {
  if(e.repeat) return;
  if(document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
  const c = e.code;
  if(c === 'KeyM'){ muteBtn.click(); return; }
  if(c === 'KeyP' || c === 'Escape'){ if(state === 'play') paused = !paused; return; }
  if(state !== 'play'){ const n = +c.replace(/\D/g, ''); if(c.startsWith('Digit') && MODES[n - 1]){ (MODES[n - 1].onPick || start)(MODES[n - 1].id); return; } }
  if(players.filter(q => !q.remote).length > 1 && state === 'play'){
    if(P1_KEYS.includes(c) || c === 'Space'){ e.preventDefault(); press(0); return; }
    if(P2_KEYS.includes(c) || c === 'Enter'){ e.preventDefault(); press(1); return; }
    return;
  }
  if(['Space','Enter',...P1_KEYS,...P2_KEYS].includes(c)){ e.preventDefault(); press(0); }
});
// Tabletop: one phone lying flat. P1 owns the bottom half, P2 the top half (seen upside down from across the table).
const touches = new Map();
const halfOf = y => players.filter(q => !q.remote && !q.cpu).length > 1 && y < H/2 ? 1 : 0;
const localDir = (who, dx, dy) => who === 1 ? [-dx, -dy] : [dx, dy];      // P2's up is the screen's down
cv.addEventListener('pointerdown', e => { e.preventDefault(); const who = halfOf(e.clientY);
  touches.set(e.pointerId, { who, x: e.clientX, y: e.clientY, t: performance.now() }); press(who); });
cv.addEventListener('pointermove', e => { const s = touches.get(e.pointerId); if(!s || state !== 'play' || !GAME.drag) return;
  const p = players.filter(q => !q.remote)[s.who]; if(p && p.alive) GAME.drag(p, ...localDir(s.who, e.clientX - s.x, e.clientY - s.y)); });
const endTouch = e => { const s = touches.get(e.pointerId); touches.delete(e.pointerId); if(!s || state !== 'play' || !GAME.release) return;
  const p = players.filter(q => !q.remote)[s.who]; if(p && p.alive) GAME.release(p, ...localDir(s.who, e.clientX - s.x, e.clientY - s.y), (performance.now() - s.t) / 1000); };
cv.addEventListener('pointerup', endTouch); cv.addEventListener('pointercancel', endTouch);
document.addEventListener('visibilitychange', () => { if(document.hidden && state === 'play' && !modeDef().remote) paused = true; });

// ---------- juice helpers ----------
function burst(x, y, col, n=12, sp=1){
  for(let i = 0; i < n; i++){ const a = Math.random()*Math.PI*2, v = (20 + Math.random()*60)*sp*U/10;
    parts.push({ x, y, vx: Math.cos(a)*v, vy: Math.sin(a)*v, life: 0.5 + Math.random()*0.4, col }); }
}
function floatText(s, x, y, col='#fff', life=0.8){ floats.push({ s, x, y, col, life }); }
function uiLine(s, ...a){ if(UIK.on){ if(s) UIK.notes.push(s); } else text(s, ...a); }   // packs: an extra line on the title / game-over card
function text(s, x, y, size, col=THEME.fg, weight=700, align='center'){
  ctx.fillStyle = col; ctx.font = `${weight} ${size}px ${UIK.font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y, W*0.94);   // maxWidth: long lines squeeze instead of running off a phone
}
const difficulty = () => Math.min(1, t / 60);            // 0 → 1 over the first minute
const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random()*1.5 + 0.3 }));
