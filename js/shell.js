// The app shell: shared state, storage, sound switch, input and the one state machine. Screens and HUD are drawn by ui.js.
// Everything here is global on purpose: game.js, net.js and the 3D files read these names (see docs/CONTRACT.md).
const query = new URLSearchParams(location.search);
const THEME = {
  name: 'Tongue Twister', key: 'tt-', ink: '#2b1a12', fg: '#ffffff', bg: '#2c5a22', accent: '#ffd23f', danger: '#ff5a6e',
  players: ['#5bd23a', '#9a5cff', '#ff5fae', '#2fb0ff'],
};
const MODES = [
  { id: 'cpu', players: 2, cpu: [1] },
  { id: 'friend', players: 2, remote: [1], onPick: () => NET.open(), onRestart: () => NET.open(NET.room, true) },
];
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => motionQuery.matches;                    // true: no shake, flashes, confetti or sweeping movement

// ---------- 2D canvas over the 3D world: particles and short words; also the surface that takes taps ----------
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W, H, U, CX, CY;                                       // U: layout unit that works in portrait and landscape
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  U = Math.min(W / 80, H / 100); CX = W / 2; CY = H / 2;
}
addEventListener('resize', resize); resize();

// ---------- storage (blocked in some iframes, so every call may fail) ----------
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(THEME.key + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(THEME.key + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ---------- calls into art and audio: a missing or throwing asset never stops the game ----------
const assetWarned = {};
function asset(name, fn, ...a) {
  const o = window[name]; if (!o || typeof o[fn] !== 'function') return undefined;
  try { return o[fn](...a); } catch (e) { if (!assetWarned[name + fn]) { assetWarned[name + fn] = 1; console.warn('asset ' + name + '.' + fn + ' threw:', e); } return undefined; }
}

// ---------- sound: the context is created on the first tap or key ----------
let AC = null, muted = !!store.get('muted', false) || query.get('mute') === '1' || !!navigator.webdriver;   // automated browsers start silent
function audio() {                                         // safe to call on every touch
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    asset('MUSIC', 'init', AC, AC.destination, { muted }); if (state === 'title') asset('MUSIC', 'menu');
  }
  if (AC.state !== 'running') AC.resume().catch(() => {});
}
for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, audio, { capture: true, passive: true });
function setMuted(v) { muted = !!v; store.set('muted', muted); asset('MUSIC', 'mute', muted); }
const uiSound = () => asset('MUSIC', 'sfx', 'ui');
const buzz = p => { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); };

// ---------- events and the seeded random generator (rng() for anything both players must see the same) ----------
const hooks = {};
const on = (k, f) => (hooks[k] = hooks[k] || []).push(f);           // 'start' 'over' 'home' 'update' 'draw'
const emit = (k, ...a) => (hooks[k] || []).forEach(f => f(...a));
let seed = 1;
function rng() { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }

// ---------- state ----------
let state = 'title', mode = 'cpu', paused = false;         // state: title | play | over
let inputLock = false;                                     // net.js sets this while its lobby owns the screen
let players = [], t = 0;
let countT = 0, menuOpen = false, helpOpen = false, ready = false, broken = '';
const modeDef = () => MODES.find(m => m.id === mode) || MODES[0];
const localPlayer = () => players.find(p => !p.remote && !p.cpu);

// The state machine: which screen is up follows from the state above, and nothing else decides it. ui.js shows it.
function screenNow() {
  if (broken) return 'broken';
  if (state === 'play') return paused || menuOpen ? 'pause' : countT > 0 ? 'count' : 'play';
  if (inputLock) return 'lobby';
  if (state === 'over') return 'result';
  return !ready ? 'loading' : helpOpen ? 'help' : 'home';
}

function start(m, s) {
  audio(); mode = m; state = 'play'; paused = false; menuOpen = false; helpOpen = false; countT = 0; t = 0;
  resetJuice(); seed = s === undefined ? (Math.random() * 2 ** 31) | 0 : s;
  const md = modeDef();
  players = Array.from({ length: md.players }, (_, i) => ({ id: i + 1, col: THEME.players[i], sq: 0, remote: (md.remote || []).includes(i), ...GAME.newPlayer(i, md.players) }));
  asset('MUSIC', 'duck', false); GAME.init(); emit('start', m);
}
function gameOver() { if (state !== 'play') return; state = 'over'; paused = false; menuOpen = false; emit('over'); }

const withFriend = () => players.some(p => p.remote);       // false again once a CPU has taken over from a friend who left

// ---------- actions: the only way the UI changes the game ----------
const COLOURS = () => (window.CHAM && Array.isArray(CHAM.cols) && CHAM.cols.length > 1 ? CHAM.cols : THEME.players);
const look = { me: 0, buddy: 1 };                          // colour indexes; always different
function setLook(k) { look.me = ((k | 0) % COLOURS().length + COLOURS().length) % COLOURS().length; if (look.buddy === look.me || state === 'title') look.buddy = look.me === 1 ? 0 : 1; }
setLook(store.get('col', 0));
const actions = {
  play(m = 'cpu') {
    const md = MODES.find(x => x.id === m) || MODES[0]; audio();
    if (md.onPick) return md.onPick();
    start(md.id); if (!store.get('played', false)) { countT = 1.75; store.set('played', true); }          // 3-2-1-Go once; replays start at once
  },
  again() { audio(); if (state === 'play' && !withFriend()) { state = 'over'; NET.close(); return start('cpu'); }          // Restart in the pause menu; a friend who left is not waited for
    const md = modeDef(); if (md.onRestart) { state = 'over'; md.onRestart(); } else start(mode); },
  home() { NET.close(); asset('MUSIC', 'stop'); asset('MUSIC', 'menu'); state = 'title'; paused = false; menuOpen = false; helpOpen = false; players = []; emit('home'); },
  // with a friend the climb can't freeze (the other phone goes on), so only the menu opens
  pause() { if (state !== 'play' || paused || menuOpen) return; if (withFriend()) menuOpen = true; else { paused = true; countT = 0; } asset('MUSIC', 'duck', true); },
  resume() { if (!paused && !menuOpen) return; paused = false; menuOpen = false; asset('MUSIC', 'duck', false); },
  twist() { if (screenNow() === 'play') GAME.twist(GAME.me(), true); },
  mute(v = !muted) { audio(); setMuted(v); },
  colour(k) { setLook(k); store.set('col', look.me); },
};

// ---------- input: tap or hold anywhere = climb, swipe down = drop, keys below ----------
function press() {
  audio(); const s = screenNow(); if (s === 'count') countT = 0; else if (s !== 'play') return;       // a tap during 3-2-1 skips it
  const p = localPlayer(); if (p) { GAME.press(p); }
}
function letGo(dx = 0, dy = 0, held = 0) { const p = localPlayer(); if (state === 'play' && p && GAME.release) GAME.release(p, dx, dy, held); }
function drop() { const p = localPlayer(); if (screenNow() !== 'play' || !p || p.out || GAME.over) return; if (GAME.down) GAME.down(p); else GAME.drag(p, 0, 80); }

const touches = new Map(), secs = e => (performance.now() - e.t) / 1000;
cv.addEventListener('pointerdown', e => { e.preventDefault(); lastInput = e.pointerType === 'touch' ? 'touch' : 'mouse'; touches.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); press(); });
cv.addEventListener('pointermove', e => { const s = touches.get(e.pointerId), p = localPlayer(); if (s && p && screenNow() === 'play') GAME.drag(p, e.clientX - s.x, e.clientY - s.y); });
const endTouch = e => { const s = touches.get(e.pointerId); if (!s) return; touches.delete(e.pointerId); letGo(e.clientX - s.x, e.clientY - s.y, secs(s)); };
cv.addEventListener('pointerup', endTouch); cv.addEventListener('pointercancel', endTouch);
cv.addEventListener('contextmenu', e => e.preventDefault());

let lastInput = matchMedia('(hover: hover) and (pointer: fine)').matches ? 'mouse' : 'touch', keyHeld = null;
const CLIMB = ['Space', 'ArrowUp', 'KeyW'], DROP = ['ArrowDown', 'KeyS'], TWIST = ['KeyT', 'Enter', 'ShiftLeft', 'ShiftRight'];
addEventListener('keydown', e => {                         // capture + stop: while playing, no other listener sees a game key twice
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input[type=text],textarea'))) return;
  const c = e.code, s = screenNow(), onButton = e.target.closest && e.target.closest('button,a,input');
  if (c === 'KeyM') { if (!e.repeat) { actions.mute(); } return; }
  if (c === 'KeyP' || c === 'Escape') {
    if (e.repeat) return;
    if (s === 'pause') actions.resume(); else if (s === 'play' || s === 'count') actions.pause(); else if (s === 'help') helpOpen = false; else return;
    e.stopImmediatePropagation(); return;
  }
  if (s !== 'play' && s !== 'count') return;
  const act = CLIMB.includes(c) ? 'climb' : DROP.includes(c) ? 'drop' : TWIST.includes(c) ? 'twist' : ''; if (!act) return;
  if (onButton) onButton.blur();                           // Space must climb, not press the pause button again
  e.preventDefault(); e.stopImmediatePropagation(); lastInput = 'key'; if (e.repeat) return;
  if (act === 'climb') { keyHeld = { c, t: performance.now() }; press(); } else if (act === 'drop') drop(); else actions.twist();
}, true);
addEventListener('keyup', e => { if (keyHeld && keyHeld.c === e.code) { const h = secs(keyHeld); keyHeld = null; e.stopImmediatePropagation(); if (state === 'play') e.preventDefault(); letGo(0, 0, h); } }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden && !withFriend()) actions.pause(); });
