// UI asset (Tongue Chameleons). Plain script, defines window.UI. Reads window.__game; never throws into the game.
// Two overlay canvases, both pointer-events:none:
//   #uiBg  (z 1, above the game canvas, below #scr): home scene, WIN / LOSE scenes (full screen art)
//   #uiFx  (z 6, above everything): death cards during play
// The game's real buttons (#play, #modes, #mute) stay on top and clickable; ui.css only restyles them.
window.UI = (() => {
  const OL = '#2b1a12', FONT = "'Lilita One',system-ui,sans-serif", BODY = "'Nunito',system-ui,sans-serif";
  const FOG = '#ffe0a8', GLOW = '#ffbf66', LEAF = ['#c9e070', '#a6c94e', '#4f8f36', '#2c5a22'];
  const DEFCOLS = ['#58c03a', '#d65fc4', '#ffb11f', '#3fb6e8', '#ff6a4d', '#9a6cf0'];
  const KEY = 'vbl-002.uicol';
  let bg, gb, fx, gf, W = 0, H = 0, lastS = '', sT0 = 0, deathRef = null, deathT0 = -9, pick = 0, pickT = -9, colsEl = null, howEl = null;
  

  const cols = () => (window.CHAM && Array.isArray(CHAM.cols) && CHAM.cols.length >= 2 ? CHAM.cols : DEFCOLS);
  const colOf = k => { const c = cols(); return c[((k | 0) % c.length + c.length) % c.length] || DEFCOLS[0]; };
  const otherK = () => (pick === 1 ? 0 : 1);
  const mixc = (h, m, a) => { try { const p = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)), A = p(h), B = p(m);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * a).toString(16).padStart(2, '0')).join(''); } catch (e) { return h; } };
  const pal = c => [mixc(c, '#fff6d8', 0.42), c, mixc(c, '#1a0c06', 0.45)];
  const sm = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const backOut = k => { k = Math.min(1, Math.max(0, k)); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const hash = i => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };

  // ---------- setup ----------
  function mk(id, z) { const c = document.createElement('canvas'); c.id = id; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;z-index:${z};pointer-events:none`; document.body.appendChild(c); return c; }
  function setup() {
    bg = mk('uiBg', 1); fx = mk('uiFx', 6); gb = bg.getContext('2d'); gf = fx.getContext('2d');
    const rs = () => { const d = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
      for (const [c, g] of [[bg, gb], [fx, gf]]) { c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); } };
    rs(); addEventListener('resize', rs);
    buildCols(); try { buildHowto(); } catch (e) {}
    requestAnimationFrame(frame);
  }
  const stopEv = el => { for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) el.addEventListener(ev, e => e.stopPropagation()); };
  function buildCols() {
    colsEl = document.createElement('div'); colsEl.id = 'uiCols'; colsEl.hidden = true; colsEl.setAttribute('role', 'radiogroup'); colsEl.setAttribute('aria-label', 'Your colour');
    for (let i = 0; i < 6; i++) { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = i; b.setAttribute('aria-label', 'Colour ' + (i + 1));
      b.addEventListener('click', () => { pick = i; pickT = performance.now() / 1000; try { localStorage.setItem(KEY, String(i)); } catch (e) {} syncCols();
        try { window.dispatchEvent(new CustomEvent('ui:col', { detail: { k: i } })); } catch (e) {} });
      colsEl.appendChild(b); }
    stopEv(colsEl);
    howEl = document.createElement('div'); howEl.id = 'uiHow'; howEl.hidden = true; howEl.textContent = 'Tap to climb · TONGUE TWIST to grab your buddy';
    document.body.append(colsEl, howEl); syncCols();
  }
  function syncCols() { if (!colsEl) return; [...colsEl.children].forEach((b, i) => { b.style.setProperty('--c', colOf(i)); b.dataset.on = i === pick ? '1' : ''; b.setAttribute('aria-checked', i === pick ? 'true' : 'false'); }); }

  // ---------- state ----------
  const G = () => window.__game || {};
  function screenState() { const g = G(); let s = ''; try { s = g.state || ''; } catch (e) {} return s; }
  function locals() { try { return (G().players || []).filter(p => !p.remote && !p.cpu); } catch (e) { return []; } }

  function frame(now) {
    requestAnimationFrame(frame);
    const t = now / 1000;
    R3.used = false; C3N = 0;
    try { howtoFrame(t); } catch (e) {}
    try { draw(t); } catch (e) { if (!frame.warned) { frame.warned = 1; window.__uiErr = String(e && e.stack); console.warn('UI draw', e); } }
  }
  function draw(t) {
    const s = screenState();
    if (s !== lastS) { if (s === 'play') playT0 = t; if (s === 'over') overAt = t; lastS = s; sT0 = t; syncCols(); }
    if (document.body.dataset.uis !== s) document.body.dataset.uis = s;
    gb.clearRect(0, 0, W, H); gf.clearRect(0, 0, W, H);
    const home = s === 'title';
    if (colsEl) colsEl.hidden = true; if (howEl) howEl.hidden = !home;
    if (home && !HT.open) { syncColsLazy(t); placeHome(); homeScene(gb, t); }
    else if (s === 'over') overScene(gb, t, t - sT0);
    render3d();
    // death cards
    let d = null; try { d = G().death || null; } catch (e) {}
    if (d && d !== deathRef) { deathRef = d; if (s === 'play') deathT0 = t; }
    if (s === 'play' && t - deathT0 < 1.5 && deathRef) deathCard(gf, deathRef, t - deathT0, t);
  }
  // keep the colour row and how-to line just above the buttons, whatever the viewport; tell the scene how much room is left
  let homeTop = 0, placeN = 0;
  function placeHome() { if (placeN++ % 8) return; try { let top = innerHeight; for (const el of document.querySelectorAll('#play, #modes button')) { if (el.hidden || !el.offsetParent) continue; const r = el.getBoundingClientRect(); if (r.height > 4 && r.top > innerHeight * 0.3) top = Math.min(top, r.top); } if (top >= innerHeight) top = innerHeight * 0.8;
    homeTop = top; if (colsEl) colsEl.style.bottom = Math.round(innerHeight - top + 40) + 'px'; if (howEl) howEl.style.bottom = Math.round(innerHeight - top + 30) + 'px'; } catch (e) {} }
  let colSyncAt = 0; function syncColsLazy(t) { if (t - colSyncAt > 1) { colSyncAt = t; syncCols(); } }

  // ---------- drawing helpers ----------
  function ball(g, x, y, rx, ry, p, lw = 3, rot = 0) {
    g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
    const gr = g.createRadialGradient(x - rx * 0.3, y - ry * 0.45, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry) * 1.15);
    gr.addColorStop(0, p[0]); gr.addColorStop(0.55, p[1]); gr.addColorStop(1, p[2]);
    g.fillStyle = gr; g.fill(); if (lw) { g.lineWidth = lw; g.strokeStyle = OL; g.stroke(); }
  }
  const flat = (g, x, y, rx, ry, c, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); g.fillStyle = c; g.fill(); };
  function leafShape(g, x, y, ang, len, p, lw = 2.5) {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.3, -len * 0.42, len * 0.75, -len * 0.36, len, 0); g.bezierCurveTo(len * 0.75, len * 0.36, len * 0.3, len * 0.42, 0, 0);
    const gr = g.createLinearGradient(0, -len * 0.4, 0, len * 0.4); gr.addColorStop(0, p[0]); gr.addColorStop(0.5, p[1]); gr.addColorStop(1, p[2]);
    g.fillStyle = gr; g.fill(); if (lw) { g.lineWidth = lw; g.strokeStyle = OL; g.stroke(); }
    g.beginPath(); g.moveTo(len * 0.06, 0); g.quadraticCurveTo(len * 0.5, -len * 0.05, len * 0.9, 0); g.strokeStyle = 'rgba(30,60,15,.45)'; g.lineWidth = Math.max(1, len * 0.035); g.stroke();
    g.restore();
  }
  function sparkle(g, x, y, r, a, c = '#fff6c4') { g.save(); g.translate(x, y); g.globalAlpha = Math.max(0, Math.min(1, a)); g.fillStyle = c;
    g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * 0.15, -r * 0.15, r, 0); g.quadraticCurveTo(r * 0.15, r * 0.15, 0, r);
    g.quadraticCurveTo(-r * 0.15, r * 0.15, -r, 0); g.quadraticCurveTo(-r * 0.15, -r * 0.15, 0, -r); g.fill(); g.restore(); }
  function title(g, str, x, y, size, fill, rot = 0, stroke = OL) {
    g.save(); g.translate(x, y); g.rotate(rot); g.font = `400 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.fillStyle = OL; g.fillText(str, 0, size * 0.09);
    g.lineWidth = size * 0.16; g.strokeStyle = stroke; g.strokeText(str, 0, 0);
    const gr = g.createLinearGradient(0, -size * 0.45, 0, size * 0.4); gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.5, fill); gr.addColorStop(1, mixc(fill, '#c0501a', 0.35));
    g.fillStyle = gr; g.fillText(str, 0, 0); g.restore();
  }
  const TC = {};
  let fontOkV = false; const fontOk = () => { if (fontOkV) return true; try { for (const f of document.fonts) if (/Lilita/.test(f.family) && f.status === 'loaded') return (fontOkV = true); } catch (e) { return (fontOkV = true); } return false; };
  function fitTitle(g, str, x, y, size, maxW, fill, rot) {   // cached bitmap per word/size, drawn with a smooth transform
    const key = str + size.toFixed(1) + maxW.toFixed(0) + fill, d = Math.min(devicePixelRatio || 1, 2);
    let e = TC[key];
    if (!e) { const m = document.createElement('canvas').getContext('2d'); m.font = `400 ${size}px ${FONT}`; let sz = size; const w0 = m.measureText(str).width; if (w0 > maxW) sz *= maxW / w0;
      const cw = Math.ceil(Math.min(w0, maxW) + sz * 0.5), chh = Math.ceil(sz * 1.5), c = document.createElement('canvas'); c.width = cw * d; c.height = chh * d;
      const cg = c.getContext('2d'); cg.setTransform(d, 0, 0, d, 0, 0); title(cg, str, cw / 2, chh / 2, sz, fill, 0);
      e = TC[key] = { c, cw, chh, ok: fontOk() }; }
    if (!e.ok && fontOk()) { delete TC[key]; return fitTitle(g, str, x, y, size, maxW, fill, rot); }
    g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(e.c, -e.cw / 2, -e.chh / 2, e.cw, e.chh); g.restore(); return size; }
  function fitTitle0(g, str, x, y, size, maxW, fill, rot) { g.font = `400 ${size}px ${FONT}`; const w = g.measureText(str).width; if (w > maxW) size *= maxW / w; title(g, str, x, y, size, fill, rot); return size; }
  function label(g, str, x, y, size, col = '#fff', maxW = 1e9) {
    g.save(); g.font = `400 ${size}px ${BODY}`; const w = g.measureText(str).width; if (w > maxW) { size *= maxW / w; g.font = `400 ${size}px ${BODY}`; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(43,26,18,.55)'; g.fillText(str, x, y + 2); g.fillStyle = col; g.fillText(str, x, y); g.restore();
  }

  // ---------- chameleon (fallback art; CHAM.portrait wins when it exists) ----------
  // Origin = body centre, facing right, s = body length in px. mood: home | win | lose | fall | trap | bird
  const hasPortrait = () => !!(window.CHAM && typeof CHAM.portrait === 'function');
  let C3N = 0;
  function cham(g, x, y, s, k, o) {
    o = o || {};
    if (can3d()) { try {
      const m = g.getTransform(), d = Math.min(devicePixelRatio || 1, 2), sx = (m.a * x + m.c * y + m.e) / d, sy = (m.b * x + m.d * y + m.f) / d, sc = Math.hypot(m.a, m.b) / d;
      const rot = Math.atan2(m.b, m.a) + (o.rot || 0), md = o.mood || 'home', mood = md === 'win' ? 'win' : md === 'home' ? 'home' : 'lose';
      if (cham3d('c' + (C3N++), k, sx, sy, s * sc * 1.25, o.t || 0, { dir: o.dir === -1 ? -1 : 1, mood, state: md === 'fall' ? 'dead' : md === 'win' ? 'fly' : 'idle', speed: 0, rz: -rot, load: o.load })) return;
    } catch (e) {} }
    if (window.CHAM && typeof CHAM.portrait === 'function') {
      g.save(); try { if (o.dir === -1) { g.translate(x, y); g.scale(-1, 1); g.translate(-x, -y); }
        CHAM.portrait(g, x, y, s, { k, mood: o.mood || 'home', t: o.t || 0 }); g.restore(); return; } catch (e) { g.restore(); }
    }
    const P = pal(colOf(k)), t = o.t || 0, mood = o.mood || 'home', sc = s / 100;
    g.save(); g.translate(x, y); g.scale(sc * (o.dir === -1 ? -1 : 1), sc); if (o.rot) g.rotate(o.rot);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const droop = mood === 'lose' ? 1 : 0;
    // tail: curl with sway
    const sway = Math.sin(t * 2) * 0.12 + (o.tailWiggle || 0);
    const cx0 = -66, cy0 = 20 + droop * 4;
    const tail = () => { g.beginPath(); g.moveTo(-36, 4);
      for (let i = 0; i <= 26; i++) { const q = i / 26, a = -0.3 + sway + q * Math.PI * 2.1, r = 26 - q * 19; g.lineTo(cx0 + Math.cos(a + Math.PI * 0.5) * -r * 0.0 + Math.cos(-a + Math.PI) * r, cy0 + Math.sin(-a + Math.PI) * r * -1); } };
    tail(); g.strokeStyle = OL; g.lineWidth = 17; g.stroke(); tail(); g.strokeStyle = P[1]; g.lineWidth = 10; g.stroke();
    g.save(); g.translate(-1, -2); tail(); g.strokeStyle = P[0]; g.globalAlpha = 0.45; g.lineWidth = 3.5; g.stroke(); g.restore();
    // back legs
    const leg = (lx, ph) => { const fx = lx + 6, fy = 30 + (o.legLift ? Math.sin(t * 9 + ph) * 3 : 0);
      g.beginPath(); g.moveTo(lx, 8); g.quadraticCurveTo(lx - 8, 22, fx, fy); g.strokeStyle = OL; g.lineWidth = 13; g.stroke(); g.strokeStyle = P[2]; g.lineWidth = 7; g.stroke();
      ball(g, fx - 3, fy + 1, 5, 4, P, 2.2); ball(g, fx + 5, fy + 1, 5, 4, P, 2.2); };
    leg(-24, 0); leg(20, 1.6);
    // body
    g.beginPath(); g.moveTo(-40, 6); g.bezierCurveTo(-44, -26, 18, -34, 40, -8); g.bezierCurveTo(44, 12, 20, 24, -6, 24); g.bezierCurveTo(-30, 24, -40, 18, -40, 6); g.closePath();
    let gr = g.createLinearGradient(0, -30, 0, 24); gr.addColorStop(0, P[0]); gr.addColorStop(0.45, P[1]); gr.addColorStop(1, P[2]);
    g.fillStyle = gr; g.fill(); g.lineWidth = 3.4; g.strokeStyle = OL; g.stroke();
    // belly stripe + bands
    g.save(); g.clip();
    g.beginPath(); g.moveTo(-40, 14); g.quadraticCurveTo(0, 30, 40, 4); g.lineTo(44, 30); g.lineTo(-44, 30); g.fillStyle = 'rgba(255,246,200,.45)'; g.fill();
    for (const bx of [-22, -4, 14]) { g.beginPath(); g.ellipse(bx, -8, 5, 18, 0.25, 0, Math.PI * 2); g.fillStyle = 'rgba(40,20,10,.16)'; g.fill(); }
    g.restore();
    // crest
    g.beginPath(); for (let i = 0; i < 6; i++) { const bx = -30 + i * 11, by = -18 - Math.sin((i + 0.5) / 6 * Math.PI) * 8; g.moveTo(bx - 4, by + 4); g.lineTo(bx, by - 4); g.lineTo(bx + 4, by + 4); }
    g.fillStyle = P[2]; g.fill();
    // front legs
    leg(-14, 3.1); leg(30, 4.4);
    // head (tilts down when sad)
    g.save(); g.translate(36, -6); g.rotate(droop * 0.35 + (mood === 'win' ? -0.18 : 0) + (o.headTilt || 0));
    g.beginPath(); g.moveTo(-10, -14); g.bezierCurveTo(4, -34, 22, -22, 30, -4); g.bezierCurveTo(36, 6, 30, 16, 14, 18); g.bezierCurveTo(-2, 20, -12, 10, -12, 0); g.closePath();
    gr = g.createLinearGradient(0, -28, 0, 18); gr.addColorStop(0, P[0]); gr.addColorStop(0.5, P[1]); gr.addColorStop(1, P[2]);
    g.fillStyle = gr; g.fill(); g.lineWidth = 3.4; g.strokeStyle = OL; g.stroke();
    // casque
    g.beginPath(); g.moveTo(-8, -12); g.quadraticCurveTo(-6, -30, 8, -26); g.strokeStyle = OL; g.lineWidth = 3; g.stroke();
    // cheek
    flat(g, 18, 9, 6, 3.5, 'rgba(255,120,120,.45)');
    // mouth
    g.beginPath();
    if (mood === 'win' || mood === 'home') { g.moveTo(10, 10); g.quadraticCurveTo(22, 18 + (mood === 'win' ? 4 : 0), 32, 6); }
    else if (mood === 'lose') { g.moveTo(12, 14); g.quadraticCurveTo(22, 6, 30, 12); }
    else { g.moveTo(14, 12); g.lineTo(30, 8); }
    g.lineWidth = 2.8; g.strokeStyle = OL; g.stroke();
    if (mood === 'win') { g.beginPath(); g.moveTo(12, 11); g.quadraticCurveTo(22, 21, 31, 8); g.quadraticCurveTo(22, 14, 12, 11); g.fillStyle = '#7a1630'; g.fill(); }
    // turret eye
    const ex = 6, ey = -10;
    ball(g, ex, ey, 14, 14, P, 3.2);
    const blink = (t % 3.7) < 0.12;
    if (mood === 'win') { g.beginPath(); g.arc(ex + 1, ey + 3, 7, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 3.2; g.strokeStyle = OL; g.stroke(); }
    else if (mood === 'fall' || mood === 'trap' || mood === 'bird') { // dizzy swirl
      g.beginPath(); for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 4 + t * 6, r = 1 + i * 0.32; const px = ex + Math.cos(a) * r, py = ey + Math.sin(a) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); }
      flat(g, ex, ey, 8.5, 8.5, '#fff'); g.lineWidth = 2; g.strokeStyle = OL; g.stroke(); }
    else {
      flat(g, ex + 1, ey, 8.5, 8.5, '#fff');
      const la = o.look != null ? o.look : 0, lx = Math.cos(la) * 3.5, ly = Math.sin(la) * 3.5;
      flat(g, ex + 1 + lx, ey + ly, 4.2, 4.2, OL); flat(g, ex + 2.5 + lx, ey - 1.5 + ly, 1.4, 1.4, '#fff');
      if (blink) { flat(g, ex + 1, ey, 9, 9, P[1]); g.beginPath(); g.moveTo(ex - 8, ey); g.lineTo(ex + 10, ey); g.lineWidth = 2.6; g.strokeStyle = OL; g.stroke(); }
      if (droop) { // heavy lid
        g.save(); g.beginPath(); g.arc(ex + 1, ey, 9, 0, Math.PI * 2); g.clip(); g.fillStyle = P[2]; g.fillRect(ex - 10, ey - 10, 22, 11); g.restore();
        g.beginPath(); g.moveTo(ex - 8, ey + 1); g.lineTo(ex + 10, ey + 1); g.lineWidth = 2.6; g.strokeStyle = OL; g.stroke(); }
    }
    g.restore();
    g.restore();
  }

  // ---------- backdrop: golden-hour jungle ----------
  const JC = {};
  function jungle(g, t, warm = 1) {      // static layer cached per size (one drawImage a frame), dust motes live
    const key = W + 'x' + H + ':' + warm, d = Math.min(devicePixelRatio || 1, 2);
    let c = JC[key];
    if (!c) { c = JC[key] = document.createElement('canvas'); c.width = Math.ceil(W * d); c.height = Math.ceil(H * d); const cg = c.getContext('2d'); cg.setTransform(d, 0, 0, d, 0, 0); jungle0(cg, 0, warm, false); }
    g.drawImage(c, 0, 0, W, H);
    for (let i = 0; i < 14; i++) { const x = (hash(i + 40) * W + t * 8 * (hash(i) - 0.5) * 2 + W) % W, y = (hash(i + 60) * H - t * 6 * (0.5 + hash(i + 2)) + H * 2) % H;
      g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + i); flat(g, x, y, 2, 2, '#fff3c0'); } g.globalAlpha = 1;
  }
  function jungle0(g, t, warm, motes) {
    const sky = g.createLinearGradient(0, 0, 0, H);
    if (warm >= 1) { sky.addColorStop(0, '#f08a3c'); sky.addColorStop(0.28, '#ffbf66'); sky.addColorStop(0.5, FOG); sky.addColorStop(0.72, '#9cbf58'); sky.addColorStop(1, '#2f5a26'); }
    else { sky.addColorStop(0, '#5a3550'); sky.addColorStop(0.35, '#a9606a'); sky.addColorStop(0.6, '#d89a78'); sky.addColorStop(0.8, '#5f7a44'); sky.addColorStop(1, '#2a3a22'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // sun
    const sx = W * 0.5, sy = H * 0.36, sr = Math.min(W, H) * 0.55;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, sr); sg.addColorStop(0, warm >= 1 ? 'rgba(255,250,210,.95)' : 'rgba(255,200,160,.55)'); sg.addColorStop(0.25, warm >= 1 ? 'rgba(255,214,140,.55)' : 'rgba(240,150,120,.25)'); sg.addColorStop(1, 'rgba(255,190,100,0)');
    g.fillStyle = sg; g.fillRect(0, 0, W, H);
    // far tree trunks (hazy)
    for (let i = 0; i < 5; i++) { const x = (hash(i + 3) * 1.2 - 0.1) * W, w = 18 + hash(i + 9) * 26;
      g.fillStyle = warm >= 1 ? 'rgba(150,95,60,.22)' : 'rgba(60,30,50,.25)'; g.fillRect(x - w / 2, 0, w, H); }
    // hanging vines
    for (let i = 0; i < 6; i++) { const x = (i + 0.5) / 6 * W + (hash(i) - 0.5) * 40, len = H * (0.12 + hash(i + 20) * 0.22), sw = Math.sin(t * 0.9 + i) * 6;
      g.beginPath(); g.moveTo(x, -5); g.quadraticCurveTo(x + sw, len * 0.5, x + sw * 1.5, len); g.strokeStyle = warm >= 1 ? '#5a7a2a' : '#3a4a2a'; g.lineWidth = 3; g.stroke();
      for (let j = 1; j < 5; j++) { const q = j / 5, vx = x + sw * 1.5 * q * q, vy = len * q; leafShape(g, vx, vy, (j % 2 ? 0.5 : 2.6) + Math.sin(t + j) * 0.1, 14 + hash(i * 7 + j) * 8, warm >= 1 ? [LEAF[0], LEAF[1], LEAF[2]] : ['#7a9a5a', '#4f6a3a', '#2f4024'], 1.6); } }
    // foreground foliage frame (corners)
    const fol = (cx, cy, n, sz, dir) => { for (let i = 0; i < n; i++) { const a = dir + (i / n - 0.5) * 2.2 + Math.sin(t * 1.3 + i + cx) * 0.04;
      leafShape(g, cx, cy, a, sz * (0.8 + hash(i + cx) * 0.5), warm >= 1 ? (i % 2 ? [LEAF[1], LEAF[2], LEAF[3]] : [LEAF[0], LEAF[1], LEAF[2]]) : ['#5f7a44', '#3f5a30', '#22301a'], 3); } };
    fol(-10, H * 0.06, 6, Math.min(W * 0.34, 150), 0.6); fol(W + 10, H * 0.08, 6, Math.min(W * 0.34, 150), Math.PI - 0.6);
    fol(-20, H * 1.0, 7, Math.min(W * 0.42, 190), -0.7); fol(W + 20, H * 1.0, 7, Math.min(W * 0.42, 190), Math.PI + 0.7);
    if (motes) for (let i = 0; i < 14; i++) { const x = (hash(i + 40) * W + t * 8 * (hash(i) - 0.5) * 2 + W) % W, y = (hash(i + 60) * H - t * 6 * (0.5 + hash(i + 2)) + H * 2) % H;
      g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + i); flat(g, x, y, 2, 2, '#fff3c0'); } g.globalAlpha = 1;
  }

  function branch(g, x0, y0, x1, y1, w, t) {
    g.lineCap = 'round';
    const path = () => { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + w * 0.6, x1, y1); };
    path(); g.strokeStyle = OL; g.lineWidth = w + 6; g.stroke();
    path(); const gr = g.createLinearGradient(0, y0 - w, 0, y0 + w); gr.addColorStop(0, '#b77a46'); gr.addColorStop(0.5, '#8a5530'); gr.addColorStop(1, '#5e3519'); g.strokeStyle = gr; g.lineWidth = w; g.stroke();
    g.save(); g.translate(0, -w * 0.25); path(); g.strokeStyle = 'rgba(255,220,160,.45)'; g.lineWidth = w * 0.18; g.stroke(); g.restore();
  }
  const by = (x0, y0, x1, y1, w, x) => { const q = (x - x0) / (x1 - x0); return (1 - q) * (1 - q) * y0 + 2 * (1 - q) * q * ((y0 + y1) / 2 + w * 0.6) + q * q * y1; };

  function bug(g, x, y, r, t) {
    g.save(); g.translate(x, y);
    const fl = Math.sin(t * 40) * 0.5;
    g.globalAlpha = 0.7; flat(g, -r * 0.5, -r * 0.8, r * 0.8, r * 0.4 * (1 + fl * 0.3), '#e8fbff', -0.5); flat(g, r * 0.5, -r * 0.8, r * 0.8, r * 0.4 * (1 - fl * 0.3), '#e8fbff', 0.5); g.globalAlpha = 1;
    const gl = g.createRadialGradient(0, r * 0.3, 0, 0, r * 0.3, r * 2.6); gl.addColorStop(0, 'rgba(255,240,120,.6)'); gl.addColorStop(1, 'rgba(255,240,120,0)'); g.fillStyle = gl; g.beginPath(); g.arc(0, r * 0.3, r * 2.6, 0, 7); g.fill();
    ball(g, 0, 0, r, r * 0.85, ['#ffef9a', '#ffc21f', '#c77a10'], 2.2); flat(g, -r * 0.3, -r * 0.35, r * 0.3, r * 0.2, 'rgba(255,255,255,.8)');
    g.restore();
  }

  // ---------- HOME ----------
  function homeScene(g, t) {
    jungle(g, t, 1);
    const u = Math.min(W / 390, H / 844) , cx = W / 2;
    // title: two stacked lines
    const ty = Math.max(86, H * 0.125);
    twistTitle(g, cx, ty, u, t);
    // stage: a branch across with two chameleons
    const lb = Math.max(86, H * 0.125) + 130 * u, hb = (homeTop || H * 0.8) - 100, stY = Math.max(lb + 60 * u, Math.min(H * 0.5, (lb + hb) / 2 + 30 * u)), bw = 22 * u + 4, x0 = -20, x1 = W + 20, y0 = stY + 10 * u, y1 = stY - 18 * u;
    // leaves on the branch (behind)
    for (let i = 0; i < 7; i++) { const lx = (i + 0.3) / 7 * W, ly = by(x0, y0, x1, y1, bw, lx); leafShape(g, lx, ly + 4, (i % 2 ? 0.7 : 2.4) + Math.sin(t * 1.7 + i) * 0.05, 30 * u + 8, [LEAF[0], LEAF[1], LEAF[2]], 2.4); }
    branch(g, x0, y0, x1, y1, bw, t);
    const s = 120 * u + 8, ax = W * 0.27, bxx = W * 0.73, ay = by(x0, y0, x1, y1, bw, ax) - bw * 0.5 - s * 0.3; let byy = by(x0, y0, x1, y1, bw, bxx) - bw * 0.5 - s * 0.3;
    // bug zipping between them; P1 tongue snaps for it every 4 s
    const cyc = t % 4, bxp = cx + Math.sin(t * 1.3) * W * 0.12, byp = stY - 120 * u + Math.sin(t * 2.7) * 18 * u;
    const pk = cols()[pick] ? pick : 0, ok = otherK();
    const mx = ax + s * 0.5, my = ay - s * 0.02;    // P1 mouth (approx, facing right)
    let tongue = 0; if (cyc > 2.6 && cyc < 3.2) tongue = Math.sin((cyc - 2.6) / 0.6 * Math.PI);
    const look1 = Math.atan2(byp - (ay - s * 0.15), bxp - (ax + s * 0.36)), look2 = Math.atan2(byp - (byy - s * 0.15), -(bxp - (bxx - s * 0.36)));
    // picked colour pop
    const cp = t - pickT; if (cp >= 0 && cp < 0.7) { const q = cp / 0.7; for (let j = 0; j < 8; j++) { const an = j / 8 * Math.PI * 2; sparkle(g, ax + Math.cos(an) * (30 + q * 70) * u, ay + Math.sin(an) * (30 + q * 60) * u, 9 * (1 - q) + 2, 1 - q); } }
    const pop = cp >= 0 && cp < 0.5 ? 1 + Math.sin(cp / 0.5 * Math.PI) * 0.14 : 1;
    const pal2 = Math.floor(t / 4) % 2 === 1, hx = bxx - s * 0.35, hy = byy - s * 0.05;   // every other snap: tongue to the friend (team hug), else the firefly
    const tx0 = pal2 ? hx : bxp, ty0 = pal2 ? hy : byp, tip = [mx + (tx0 - mx) * tongue, my + (ty0 - my) * tongue];
    if (pal2 && cyc > 2.85 && cyc < 3.6) byy -= Math.sin((cyc - 2.85) / 0.75 * Math.PI) * s * 0.35;
    const d3 = cham3d('b', ok, bxx, byy + s * 0.08, s * 1.3, t + 1.3, { dir: -1, mood: 'home', state: 'idle', speed: 0 })
      && cham3d('a', pk, ax, ay + s * 0.08, s * 1.3 * pop, t, { dir: 1, mood: 'home', state: tongue > 0 ? 'swing' : 'idle', speed: 0, tongueTo: tongue > 0.05 ? tip : null });
    if (!d3) {
    cham(g, bxx, byy + Math.sin(t * 2.2 + 1) * 1.5, s, ok, { dir: -1, mood: 'home', t: t + 1.3, look: look2 });
    cham(g, ax, ay + Math.sin(t * 2.2) * 1.5, s * pop, pk, { dir: 1, mood: 'home', t, look: look1 }); }
    if (tongue > 0 && !d3) { const tx = mx + (bxp - mx) * tongue, tyy = my + (byp - my) * tongue;
      g.lineCap = 'round'; g.beginPath(); g.moveTo(mx, my); g.lineTo(tx, tyy); g.strokeStyle = OL; g.lineWidth = 9 * u + 3; g.stroke(); g.strokeStyle = '#ff6fae'; g.lineWidth = 5 * u + 2; g.stroke();
      ball(g, tx, tyy, 7 * u + 2, 7 * u + 2, ['#ffd0e4', '#ff6fae', '#c23a78'], 2.4); }
    if (pal2 || !(cyc > 2.85 && cyc < 3.4)) bug(g, bxp, byp, 8 * u + 3, t);
    else if (cyc < 3.2) { for (let j = 0; j < 5; j++) sparkle(g, bxp + Math.cos(j * 1.3) * 18, byp + Math.sin(j * 1.3) * 18, 6, 1 - (cyc - 2.85) / 0.35); }
    if (cyc > 3.3 && cyc < 3.9) label(g, pal2 ? 'boost!' : 'gulp!', ax + s * 0.5, ay - s * 0.6, 18 * u + 6, '#fff3b0');
    // P1 / P2 tags under them
    tag(g, 'P1', ax, ay + s * 0.62, colOf(pk), u); tag(g, 'P2', bxx, byy + s * 0.62, colOf(ok), u);
  }
  // logo: TONGUE (pink) over TWISTER (purple), two tongue ribbons twisting round each other between and through the words
  function ribbon(g, x0, x1, y, amp, ph, w, colA, colB, t, front) {
    const N = 48;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath(); let started = false;
      for (let i = 0; i <= N; i++) { const q = i / N, x = x0 + (x1 - x0) * q, a = q * Math.PI * 3 + ph + t * 1.4, yy = y + Math.sin(a) * amp;
        const isFront = Math.cos(a) > 0; if (isFront !== front) { started = false; continue; }
        if (!started) { g.moveTo(x, yy); started = true; } else g.lineTo(x, yy); }
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (pass === 0) { g.strokeStyle = OL; g.lineWidth = w + 6; } else { g.strokeStyle = colA; g.lineWidth = w; }
      g.stroke();
      if (pass === 1) { g.save(); g.translate(0, -w * 0.22); g.strokeStyle = colB; g.lineWidth = w * 0.3; g.globalAlpha = 0.7; g.stroke(); g.restore(); }
    }
  }
  function twistTitle(g, cx, ty, u, t) {
    const hw = Math.min(W * 0.44, 210 * u + 30), x0 = cx - hw, x1 = cx + hw, ry = ty + 46 * u + 4, amp = 16 * u + 2, w = 11 * u + 3;
    // back halves of both tongues
    ribbon(g, x0, x1, ry, amp, 0, w, '#ff6fae', '#ffd0e4', t, false);
    ribbon(g, x0, x1, ry, amp, Math.PI, w, '#a35ee0', '#e2c4ff', t, false);
    fitTitle(g, 'TONGUE', cx, ty, 80 * u + 6, W * 0.8, '#ff7ab8', -0.06 + Math.sin(t * 1.6) * 0.02);
    fitTitle(g, 'TWISTER', cx, ty + 84 * u + 6, 80 * u + 6, W * 0.86, '#b98cff', 0.05 + Math.sin(t * 1.6 + 1) * 0.02);
    ribbon(g, x0, x1, ry, amp, 0, w, '#ff6fae', '#ffd0e4', t, true);
    ribbon(g, x0, x1, ry, amp, Math.PI, w, '#a35ee0', '#e2c4ff', t, true);
    // sticky tips
    for (const [x, c] of [[x0, ['#ffd0e4', '#ff6fae', '#c23a78']], [x1, ['#e2c4ff', '#a35ee0', '#5f2a9a']]]) ball(g, x, ry + Math.sin(t * 1.4 + (x === x0 ? 0 : Math.PI * 3)) * amp, w * 0.9, w * 0.9, c, 2.5);
  }
  function tag(g, s, x, y, c, u) { const w = 40 * u + 8, h = 22 * u + 4; g.save(); g.translate(x, y); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, h / 2);
    g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = OL; g.stroke(); g.font = `400 ${h * 0.72}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.lineWidth = 3; g.strokeText(s, 0, 1); g.fillText(s, 0, 1); g.restore(); }

  // ---------- DEATH CARDS ----------
  const CAP = { fall: ['SPLAT!', 'Chameleon pancake'], trap: ['CHOMP!', 'Flytrap snack'], bird: ['SQUAWK!', 'Bird lunch to go'] };
  function deathCard(g, d, age, t) {
    const cause = CAP[d.cause] ? d.cause : 'fall', u = Math.min(W / 390, H / 844);
    const inK = backOut(age / 0.35), outK = age > 1.2 ? sm((age - 1.2) / 0.3) : 0, sc = inK * (1 - outK * 0.3);
    const cw = Math.min(W * 0.84, 330), ch = cw * 1.02, cx = W / 2, cy = H * 0.44;
    g.save(); g.globalAlpha = 1 - outK; g.translate(cx, cy); g.rotate(-0.04 + (1 - inK) * 0.2); g.scale(sc, sc);
    // card
    g.beginPath(); g.roundRect(-cw / 2, -ch / 2 + 6, cw, ch, 26); g.fillStyle = 'rgba(43,26,18,.6)'; g.fill();
    g.beginPath(); g.roundRect(-cw / 2, -ch / 2, cw, ch, 26); let gr = g.createLinearGradient(0, -ch / 2, 0, ch / 2); gr.addColorStop(0, '#fff3d6'); gr.addColorStop(1, '#ffd79a'); g.fillStyle = gr; g.fill(); g.lineWidth = 4; g.strokeStyle = OL; g.stroke();
    // window
    const ww = cw - 28, wh = ch * 0.6, wy = -ch / 2 + 14;
    g.save(); g.beginPath(); g.roundRect(-ww / 2, wy, ww, wh, 18); g.clip();
    gr = g.createLinearGradient(0, wy, 0, wy + wh);
    if (cause === 'trap') { gr.addColorStop(0, '#3f7a34'); gr.addColorStop(1, '#1f4a22'); } else if (cause === 'bird') { gr.addColorStop(0, '#ffb35c'); gr.addColorStop(1, FOG); } else { gr.addColorStop(0, '#ffcf80'); gr.addColorStop(1, '#e79a52'); }
    g.fillStyle = gr; g.fillRect(-ww / 2, wy, ww, wh);
    const rg = g.createRadialGradient(0, wy + wh * 0.5, 0, 0, wy + wh * 0.5, ww * 0.7); rg.addColorStop(0, 'rgba(255,245,200,.55)'); rg.addColorStop(1, 'rgba(255,245,200,0)'); g.fillStyle = rg; g.fillRect(-ww / 2, wy, ww, wh);
    const k = pickedKFor(d), s = ww * 0.36, ix = 0, iy = wy + wh * 0.55;
    if (cause === 'fall') sceneFall(g, ix, iy, ww, wh, s, k, age, t);
    else if (cause === 'trap') sceneTrap(g, ix, iy, ww, wh, s, k, age, t);
    else sceneBird(g, ix, iy, ww, wh, s, k, age, t);
    g.restore();
    g.beginPath(); g.roundRect(-ww / 2, wy, ww, wh, 18); g.lineWidth = 3; g.strokeStyle = OL; g.stroke();
    // caption
    const capY = wy + wh + ch * 0.12;
    title(g, CAP[cause][0], 0, capY, Math.min(52, cw * 0.17), cause === 'trap' ? '#9be05a' : cause === 'bird' ? '#ffb347' : '#ffd23f', -0.03);
    const lives = Math.max(0, Math.min(3, d.lives | 0));
    g.font = `400 ${Math.round(cw * 0.055)}px ${BODY}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7a4a26';
    g.fillText(CAP[cause][1], 0, capY + ch * 0.1);
    // lives: hearts
    const hy = capY + ch * 0.2, hs = cw * 0.06;
    if (lives > 0) for (let i = 0; i < 3; i++) heart(g, (i - 1) * hs * 2.6, hy, hs, i < lives, age - 0.3 - i * 0.08);
    else { g.fillStyle = '#c2381f'; g.font = `400 ${Math.round(cw * 0.06)}px ${BODY}`; g.fillText('No lives left!', 0, hy); }
    g.restore();
  }
  function pickedKFor() { const l = locals(); return l.length && typeof l[0].k === 'number' ? l[0].k : pick; }
  function heart(g, x, y, s, on, age) {
    const p = on ? 1 : 1 + Math.max(0, 1 - age * 3) * 0.3; g.save(); g.translate(x, y); g.scale(s / 10 * p, s / 10 * p);
    g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-14, -2, -8, -14, 0, -6); g.bezierCurveTo(8, -14, 14, -2, 0, 8); g.closePath();
    if (on) { const gr = g.createLinearGradient(0, -12, 0, 8); gr.addColorStop(0, '#ff9ab8'); gr.addColorStop(1, '#e0284f'); g.fillStyle = gr; } else g.fillStyle = 'rgba(122,74,38,.25)';
    g.fill(); g.lineWidth = 2.2; g.strokeStyle = on ? OL : 'rgba(43,26,18,.4)'; g.stroke(); if (on) flat(g, -4, -5, 2.6, 1.6, 'rgba(255,255,255,.8)', -0.5); g.restore();
  }
  function sceneFall(g, x, y, ww, wh, s, k, age, t) {
    // ground + pancake chameleon + splat ring + stars circling
    const gy = y + wh * 0.18;
    g.fillStyle = '#7a4a26'; g.fillRect(-ww / 2, gy, ww, wh); g.fillStyle = '#a6c94e'; g.fillRect(-ww / 2, gy - 6, ww, 10);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, r = s * (0.75 + 0.1 * Math.sin(i * 3)); g.beginPath(); g.ellipse(x + Math.cos(a) * r, gy - 2 + Math.sin(a) * r * 0.16, 6 + (i % 3) * 3, 3 + (i % 2) * 2, 0, 0, 7); g.fillStyle = 'rgba(255,240,200,.7)'; g.fill(); }
    const sq = Math.min(1, age / 0.12), bounce = Math.sin(Math.min(1, age / 0.5) * Math.PI) * 0.12 * (1 - Math.min(1, age / 0.5));
    g.save(); g.translate(x, gy - 6); if (hasPortrait()) { g.scale(1 + bounce, 1 - bounce + (1 - sq) * 0.3); cham(g, 0, -s * 0.2, s * 1.25, k, { dir: 1, mood: 'fall', t }); } else { g.scale(1.35 + bounce, 0.32 - bounce * 0.5 + (1 - sq) * 0.6); cham(g, 0, -s * 0.12, s, k, { dir: 1, mood: 'fall', t }); } g.restore();
    for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; sparkle(g, x + s * 0.3 + Math.cos(a) * s * 0.3, gy - s * 0.45 + Math.sin(a) * s * 0.08, 9, 1, '#fff36b'); }
  }
  function sceneTrap(g, x, y, ww, wh, s, k, age, t) {
    // flytrap head, jaws shut, tail sticking out and wiggling
    const sz = s * 1.25, chew = Math.max(0, Math.sin(age * 14)) * (age < 0.8 ? 1 : 0.3);
    // stem
    g.beginPath(); g.moveTo(x, y + wh * 0.5); g.quadraticCurveTo(x - sz * 0.2, y + sz * 0.5, x, y + sz * 0.25); g.strokeStyle = OL; g.lineWidth = 16; g.stroke(); g.strokeStyle = '#4f8f36'; g.lineWidth = 10; g.stroke();
    leafShape(g, x, y + sz * 0.62, 2.7, sz * 0.5, [LEAF[0], LEAF[1], LEAF[2]], 2.6); leafShape(g, x, y + sz * 0.55, 0.3, sz * 0.5, [LEAF[0], LEAF[1], LEAF[2]], 2.6);
    // tail out of the right corner of the mouth
    const P = pal(colOf(k)), wig = Math.sin(t * 9) * 0.35;
    g.save(); g.translate(x + sz * 0.5, y - sz * 0.02); g.rotate(-0.2 + wig);
    const L = sz * 0.3, R = sz * 0.16, tl = () => { g.beginPath(); g.moveTo(-12, 0); g.lineTo(L, 0); for (let i = 1; i <= 30; i++) { const q = i / 30, an = q * Math.PI * 2.3, r = R * (1 - q * 0.72); g.lineTo(L + Math.sin(an) * r, -R + Math.cos(an) * r + (R - r) * 0); } };
    tl(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = OL; g.lineWidth = sz * 0.11 + 6; g.stroke(); tl(); g.strokeStyle = P[1]; g.lineWidth = sz * 0.11; g.stroke(); tl(); g.strokeStyle = P[0]; g.globalAlpha = 0.5; g.lineWidth = sz * 0.03; g.stroke(); g.globalAlpha = 1;
    g.restore();
    // jaws (two halves, shut, lumpy because full)
    g.save(); g.translate(x, y - sz * 0.05);
    const half = (sgn) => { g.beginPath(); g.moveTo(-sz * 0.62, 0); g.bezierCurveTo(-sz * 0.6, sgn * sz * (0.6 + chew * 0.05), sz * 0.6, sgn * sz * (0.6 + chew * 0.05), sz * 0.62, 0); g.closePath();
      const gr = g.createLinearGradient(0, sgn * sz * 0.6, 0, 0); gr.addColorStop(0, sgn < 0 ? '#c9e070' : '#2c5a22'); gr.addColorStop(1, '#6aa83c'); g.fillStyle = gr; g.fill(); g.lineWidth = 3.4; g.strokeStyle = OL; g.stroke(); };
    half(1); half(-1);
    // red lip line and teeth crossing
    g.beginPath(); g.moveTo(-sz * 0.6, 0); g.lineTo(sz * 0.6, 0); g.strokeStyle = '#d23a4a'; g.lineWidth = 6; g.stroke(); g.strokeStyle = OL; g.lineWidth = 2; g.stroke();
    for (let i = 0; i < 9; i++) { const tx = -sz * 0.5 + i * sz * 0.125, up = i % 2 ? -1 : 1; g.beginPath(); g.moveTo(tx - 5, 0); g.lineTo(tx, up * 13); g.lineTo(tx + 5, 0); g.fillStyle = '#fff8e0'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = OL; g.stroke(); }
    // happy closed eyes on the trap, munch
    for (const ex of [-sz * 0.2, sz * 0.2]) { g.beginPath(); g.arc(ex, -sz * 0.3, 8, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 3; g.strokeStyle = OL; g.stroke(); }
    flat(g, -sz * 0.35, -sz * 0.18, 9, 5, 'rgba(255,120,120,.5)'); flat(g, sz * 0.35, -sz * 0.18, 9, 5, 'rgba(255,120,120,.5)');
    flat(g, -sz * 0.2, -sz * 0.45, sz * 0.14, sz * 0.05, 'rgba(255,255,255,.35)', -0.2);
    g.restore();
    if (age < 0.6) label(g, 'munch', x - sz * 0.55, y - sz * 0.75, 18, '#fff3b0');
  }
  function sceneBird(g, x, y, ww, wh, s, k, age, t) {
    // a round orange bird flapping, the chameleon dangling from its beak by the tail
    const fy = Math.sin(t * 8) * 5, bx = x - s * 0.1 + Math.sin(t * 2) * 6, byy = y - wh * 0.24 + fy;
    // clouds
    for (let i = 0; i < 3; i++) { const cxx = -ww / 2 + ((i * 0.37 + t * 0.05) % 1) * ww * 1.2, cyy = y - wh * 0.4 + i * 30; flat(g, cxx, cyy, 30, 12, 'rgba(255,255,255,.55)'); flat(g, cxx + 18, cyy - 6, 20, 10, 'rgba(255,255,255,.55)'); }
    // dangling chameleon (upside down, swinging from the beak point)
    const beakX = bx + s * 0.62, beakY = byy + s * 0.08, sw = Math.sin(t * 3.4) * 0.25;
    if (hasPortrait()) { g.save(); g.translate(beakX, beakY); g.rotate(sw * 0.6); g.translate(-s * 0.05, s * 0.58); g.scale(1, -1); cham(g, 0, 0, s * 1.05, k, { dir: 1, mood: 'bird', t }); g.restore(); }
    else { g.save(); g.translate(beakX, beakY); g.rotate(sw);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(10, s * 0.25, 0, s * 0.42); g.lineCap = 'round'; g.strokeStyle = OL; g.lineWidth = 13; g.stroke(); g.strokeStyle = pal(colOf(k))[1]; g.lineWidth = 7; g.stroke();
    g.translate(0, s * 0.82); g.rotate(Math.PI / 2); cham(g, 0, 0, s * 0.95, k, { dir: -1, mood: 'bird', t, rot: 0 });
    g.restore(); }
    // bird
    g.save(); g.translate(bx, byy);
    const flap = Math.sin(t * 16);
    g.save(); g.rotate(-0.4 - flap * 0.6); leafShape(g, -s * 0.1, -s * 0.15, -2.2, s * 0.55, ['#ffb878', '#f06a2a', '#a8361a'], 3); g.restore();
    ball(g, 0, 0, s * 0.48, s * 0.4, ['#ffc58a', '#f2752e', '#b23a1a'], 3.4);
    flat(g, s * 0.05, s * 0.12, s * 0.28, s * 0.2, 'rgba(255,230,180,.7)');
    // tail feathers
    for (let i = 0; i < 3; i++) leafShape(g, -s * 0.42, -s * 0.05, Math.PI + 0.3 - i * 0.3, s * 0.32, ['#5fd0ff', '#2a8ed8', '#1a4a8a'], 2.6);
    // beak clamped
    g.beginPath(); g.moveTo(s * 0.4, -s * 0.06); g.lineTo(s * 0.7, s * 0.06); g.lineTo(s * 0.4, s * 0.16); g.closePath(); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 3; g.strokeStyle = OL; g.stroke();
    g.beginPath(); g.moveTo(s * 0.42, s * 0.06); g.lineTo(s * 0.68, s * 0.06); g.lineWidth = 2; g.stroke();
    // smug eye
    flat(g, s * 0.22, -s * 0.14, s * 0.1, s * 0.1, '#fff'); g.beginPath(); g.arc(s * 0.22, -s * 0.14, s * 0.1, 0, 7); g.lineWidth = 2.5; g.stroke();
    flat(g, s * 0.25, -s * 0.12, s * 0.05, s * 0.05, OL); g.fillStyle = '#b23a1a'; g.fillRect(s * 0.1, -s * 0.26, s * 0.24, s * 0.06);
    // crest
    leafShape(g, s * 0.05, -s * 0.36, -1.9, s * 0.22, ['#5fd0ff', '#2a8ed8', '#1a4a8a'], 2.4);
    g.restore();
    if (age < 0.7) label(g, 'yoink!', x + ww * 0.28, y - wh * 0.38, 18, '#fff3b0');
  }



  // ---------- HOW TO PLAY: fullscreen on first launch, "?" on home reopens it ----------
  const HT = { el: null, cv: null, g: null, open: false, t0: 0, step: 0 };
  const STEPS = ['Climb your colour: tap to tongue up to your next branch', 'Gap? Hit TONGUE TWIST to grab your buddy and get hauled up', 'Take turns helping, dodge birds and flytraps, reach the top fast'];
  function buildHowto() {
    const q = document.createElement('button'); q.id = 'uiQ'; q.type = 'button'; q.textContent = '?'; q.setAttribute('aria-label', 'How to play'); q.hidden = true;
    q.addEventListener('click', () => openHowto()); stopEv(q); document.body.appendChild(q); HT.q = q;
    const el = document.createElement('div'); el.id = 'uiHowto'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'How to play');
    el.innerHTML = '<canvas></canvas><div class="htCard"><div class="htDots"></div><p class="htLine"></p><button type="button" class="htGo">Next</button><button type="button" class="htSkip">skip</button></div>';
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'keydown', 'keyup']) el.addEventListener(ev, e => e.stopPropagation());
    el.querySelector('.htGo').addEventListener('click', () => { if (HT.step >= STEPS.length - 1) closeHowto(); else { HT.step++; HT.t0 = performance.now() / 1000; HT.line = 0; } }); el.querySelector('.htSkip').addEventListener('click', closeHowto);
    document.body.appendChild(el); HT.el = el; HT.cv = el.querySelector('canvas'); HT.g = HT.cv.getContext('2d');
    let seen = null; try { seen = localStorage.getItem('tt-howto'); } catch (e) { seen = '1'; }
    if (!seen) openHowto();
  }
  function openHowto() { if (!HT.el) return; HT.open = true; HT.step = 0; HT.line = 0; HT.el.hidden = false; HT.t0 = performance.now() / 1000; }
  function closeHowto() { HT.open = false; if (HT.el) HT.el.hidden = true; try { localStorage.setItem('tt-howto', '1'); } catch (e) {} }
  function howtoFrame(t) {
    if (HT.q) HT.q.hidden = !(screenState() === 'title') || HT.open;
    if (!HT.open) return;
    const c = HT.cv, d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    const g = HT.g; g.setTransform(d, 0, 0, d, 0, 0);
    const sw = W, sh = H; W = w; H = h;
    try {
      jungle(g, t, 1);
      g.fillStyle = 'rgba(43,26,18,.35)'; g.fillRect(0, 0, w, h);
      const age = t - HT.t0, step = HT.step, LOOP = 3.2, k = (age % LOOP) / LOOP;
      if (!HT.line) { HT.line = 1; HT.el.querySelector('.htLine').textContent = STEPS[step];
        HT.el.querySelector('.htGo').textContent = step === STEPS.length - 1 ? "Let's climb!" : 'Next';
        HT.el.querySelector('.htDots').innerHTML = STEPS.map((_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join(''); }
      const u = Math.min(w / 390, h / 844), cx = w / 2, s = 100 * u + 18, gap = 120 * u + 20, base = h * 0.56;
      title(g, 'HOW TO PLAY', cx, h * 0.08, Math.min(w * 0.12, 48), '#ffd23f', -0.03);
      // branch ladder: green-moss on the left, purple-moss on the right, scrolling as the lizards climb
      const ladder = (scroll) => { for (let i = -1; i < 6; i++) { const y = base - i * gap + scroll, left = i % 2 === 0;
        for (const side of [0, 1]) { const x0 = side ? cx + 10 * u : -10, x1 = side ? w + 10 : cx - 10 * u, yy = y + (side ? gap / 2 : 0); if (yy < h * 0.15 || yy > h * 0.66) continue;
          branch(g, x0, yy, x1, yy - 6, 14 * u + 4, t); g.beginPath(); g.moveTo(x0 + 10, yy - 7 * u); g.lineTo(x1 - 10, yy - 13 * u); g.lineCap = 'round'; g.strokeStyle = side ? '#a35ee0' : '#6fc23a'; g.lineWidth = 6 * u + 2; g.stroke(); } } };
      const tongueLine = (x0, y0, x1, y1, q) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); g.lineCap = 'round'; g.strokeStyle = OL; g.lineWidth = 10; g.stroke(); g.strokeStyle = '#ff6fae'; g.lineWidth = 6; g.stroke(); };
      const gx = cx - 95 * u, px = cx + 95 * u;
      if (step === 0) {
        // green taps: tongue shoots to the next green branch, then hauls up; ladder scrolls down
        const shoot = sm(Math.min(1, k / 0.3)), pull = sm((k - 0.35) / 0.5), scroll = pull * gap;
        ladder(scroll);
        const y0 = base - s * 0.32, yN = base - gap - s * 0.32 + scroll, cy = y0 + (yN - y0) * pull + Math.sin(pull * Math.PI) * -20 * u;
        if (k < 0.85) tongueLine(gx + s * 0.3, cy - s * 0.1, gx + 20 * u, base - gap + scroll - 8, k < 0.35 ? shoot : 1 - pull);
        cham(g, gx, cy, s, 0, { dir: 1, mood: pull > 0 && pull < 1 ? 'win' : 'home', t });
        cham(g, px, base + gap / 2 - s * 0.32, s * 0.9, 1, { dir: -1, mood: 'home', t: t + 1 });
        const tp = (t * 2) % 1; flat(g, cx, h * 0.6, (14 + tp * 16) * u + 6, (14 + tp * 16) * u + 6, `rgba(255,255,255,${0.7 - tp * 0.6})`); label(g, 'tap!', cx, h * 0.6, 20 * u + 6, '#fff8e0');
      } else if (step === 1) {
        // purple is stuck at a gap: TONGUE TWIST, its tongue grabs green above and green hauls it up (piggyback)
        ladder(0);
        const gy = base - gap - s * 0.32, shoot = sm(Math.min(1, k / 0.3)), haul = sm((k - 0.4) / 0.45);
        const py0 = base + gap / 2 - s * 0.32, pyy = py0 + (gy - s * 0.35 - py0) * haul, pxx = px + (gx + 10 * u - px) * haul;
        cham(g, gx, gy, s, 0, { dir: 1, mood: 'home', t });
        if (k < 0.9) tongueLine(pxx - s * 0.3, pyy - s * 0.1, gx, gy, k < 0.4 ? shoot : 1);
        cham(g, pxx, pyy, s * 0.9, 1, { dir: -1, mood: haul > 0.05 ? 'win' : 'home', t: t + 1 });
        g.save(); g.translate(cx, h * 0.6); const sq = k < 0.15 ? 0.9 : 1; g.scale(1 / sq, sq); g.beginPath(); g.roundRect(-110 * u - 10, -22 * u - 6, 220 * u + 20, 44 * u + 12, 999);
        const bgr = g.createLinearGradient(0, -24, 0, 24); bgr.addColorStop(0, '#ffd84a'); bgr.addColorStop(1, '#f07a12'); g.fillStyle = bgr; g.fill(); g.lineWidth = 3; g.strokeStyle = OL; g.stroke(); g.restore();
        title(g, 'TONGUE TWIST', cx, h * 0.6, 22 * u + 6, '#ffffff', 0);
      } else {
        // take turns: they leapfrog, a bird swoops by, then burst into the sky
        const burst = sm((k - 0.72) / 0.2);
        ladder(k * gap * 1.5);
        const half = k < 0.36, a = half ? sm(k / 0.36) : 1, b2 = half ? 0 : sm((k - 0.36) / 0.36);
        const gyy = base - s * 0.32 - a * gap * 0.7 - b2 * gap * 0.3 - burst * h * 0.3, pyy = base + gap / 2 - s * 0.32 - b2 * gap * 1.1 - burst * h * 0.3;
        cham(g, gx, gyy, s * 0.95, 0, { dir: 1, mood: 'win', t });
        cham(g, px, pyy, s * 0.9, 1, { dir: -1, mood: 'win', t: t + 1 });
        const bxp = w * (1.15 - k * 1.5), byp = h * 0.3; g.save(); g.translate(bxp, byp); g.scale(-1, 1); ball(g, 0, 0, 30 * u + 6, 24 * u + 5, ['#ffc58a', '#f2752e', '#b23a1a'], 3);
        g.beginPath(); g.moveTo(24 * u + 6, -4); g.lineTo(46 * u + 8, 4); g.lineTo(24 * u + 6, 12); g.closePath(); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 3; g.strokeStyle = OL; g.stroke(); flat(g, 10 * u, -7 * u, 5 * u + 2, 5 * u + 2, '#fff'); flat(g, 12 * u, -6 * u, 2.5 * u + 1, 2.5 * u + 1, OL); g.restore();
        if (burst > 0) { g.globalAlpha = burst * 0.85; const sg = g.createRadialGradient(cx, h * 0.15, 10, cx, h * 0.15, h * 0.7); sg.addColorStop(0, '#fffbe0'); sg.addColorStop(0.4, '#8fd0ff'); sg.addColorStop(1, 'rgba(63,155,232,0)'); g.fillStyle = sg; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
          for (let i = 0; i < 8; i++) sparkle(g, cx + Math.cos(i * 0.8 + t) * 120 * u, h * 0.25 + Math.sin(i * 0.8 + t) * 60 * u, 10 * burst, burst); }
      }
    } catch (e) {} finally { W = sw; H = sh; }
  }

  // ---------- 3D layer: own THREE renderer on #ui3d (between #uiBg and the screens), CHAM.build chameleon. 2D art stays as fallback. ----------
  const R3 = { c: null, r: null, scene: null, cam: null, g: null, k: -1, failed: false, on: false, mode: '' };
  function w3() { try { const C = window.CLAY, W = C && C.W3; return W && W.ok && W.THREE ? W : null; } catch (e) { return null; } }
  function can3d() { return !R3.failed && !!w3() && !!(window.CHAM && typeof CHAM.build === 'function' && typeof CHAM.pose === 'function'); }
  function init3d() {
    if (R3.r) return true; const W = w3(); if (!W) return false;
    try { const T = W.THREE;
      R3.c = document.createElement('canvas'); R3.c.id = 'ui3d'; R3.c.setAttribute('aria-hidden', 'true');
      R3.c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;display:none';
      bg.after(R3.c);
      R3.r = new T.WebGLRenderer({ canvas: R3.c, alpha: true, antialias: true, powerPreference: 'low-power' });
      R3.r.setClearColor(0x000000, 0); try { R3.r.outputColorSpace = T.LinearSRGBColorSpace; R3.r.toneMapping = T.NoToneMapping; } catch (e) {} R3.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      R3.scene = new T.Scene();
      try { if (W.scene && W.scene.environment) R3.scene.environment = W.scene.environment; } catch (e) {}
      R3.scene.add(new T.HemisphereLight(0xfff0d8, 0x6a4a2a, 0.9));
      const sun = new T.DirectionalLight(0xfff0c8, 1.6); sun.position.set(4, 3, 5); R3.scene.add(sun);
      const rim = new T.DirectionalLight(0xffc070, 0.8); rim.position.set(-3, 2, -4); R3.scene.add(rim);
      R3.cam = new T.PerspectiveCamera(32, 1, 0.1, 100); R3.cam.position.set(0, 0, 9); R3.cam.lookAt(0, 0, 0);
      return true;
    } catch (e) { R3.failed = true; return false; }
  }
  function show3d(on) { R3.on = on; if (R3.c) R3.c.style.display = on ? 'block' : 'none'; }
  // pose a chameleon (slot = 'a' | 'b' | 'win') at screen (sx, sy), body length px; render3d() draws all used slots once per frame
  R3.gs = {};
  function cham3d(slot, k, sx, sy, px, t, o) {
    if (!can3d() || !init3d()) return false;
    try { const W = w3();
      let e = R3.gs[slot];
      if (!e || e.k !== k) { if (e && e.g) R3.scene.remove(e.g); const gg = CHAM.build(W, window.CLAY, k); if (!gg) { R3.failed = true; return false; } e = R3.gs[slot] = { g: gg, k }; R3.scene.add(gg);
        try { gg.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { if (m.name === 'tongue' ) continue; if ('transmission' in m) m.transmission = 0; if (!m.userData.uiKeepAlpha && m.opacity >= 0.99) { m.transparent = false; m.opacity = 1; } } }); } catch (e2) {} }
      const cw = innerWidth, ch = innerHeight; if (R3.w !== cw || R3.h !== ch) { R3.w = cw; R3.h = ch; R3.r.setSize(cw, ch, false); R3.cam.aspect = cw / ch; R3.cam.updateProjectionMatrix(); }
      const vh = 2 * Math.tan(R3.cam.fov * Math.PI / 360) * R3.cam.position.z, upp = vh / ch;
      const gx = (sx - cw / 2) * upp, gy = -(sy - ch / 2) * upp, sc = px * upp / 3.0;
      e.g.position.set(gx, gy, 0); e.g.scale.setScalar(sc);
      let tongue = null; if (o.tongueTo) tongue = { x: (o.tongueTo[0] - sx) * upp / sc, y: -(o.tongueTo[1] - sy) * upp / sc, z: 0 };
      CHAM.pose(e.g, { t, state: o.state || 'fly', mood: o.mood || 'win', speed: o.speed == null ? 1 : o.speed, dir: o.dir || 1, ang: 0, tongue, load: o.load || 0 });
      e.g.rotation.x = o.rx || 0; e.g.rotation.z = o.rz || 0;
      e.g.visible = true; e.used = true; R3.used = true; return true;
    } catch (e) { R3.failed = true; show3d(false); return false; }
  }
  function render3d() {
    if (!R3.r) return;
    if (!R3.used) { if (R3.on) show3d(false); return; }
    try { const z = HT.open ? '41' : screenState() === 'play' ? '7' : '1'; if (R3.c.style.zIndex !== z) R3.c.style.zIndex = z;
      for (const id in R3.gs) { const e = R3.gs[id]; e.g.visible = !!e.used; e.used = false; } R3.r.render(R3.scene, R3.cam); show3d(true); } catch (e) { R3.failed = true; show3d(false); }
  }

  // ---------- WIN / LOSE ----------
  const WHY_W = { sky: 'We burst into the sky!', flower: 'We made it to the top!', higher: 'Teamwork to the top!', out: 'One of us made it!' };
  const WHY_L = { sky: 'The water caught us', flower: 'So close to the top', higher: 'The water caught us', out: 'Out of lives' };
  let playT0 = 0, overAt = 0;
  function winTime(r) { let sec = null; try { if (r && isFinite(+r.time) && +r.time > 0) sec = +r.time; else if (r && isFinite(+r.t) && +r.t > 0) sec = +r.t; } catch (e) {}
    if (sec == null && playT0 && overAt > playT0) sec = overAt - playT0; if (sec == null) return ''; if (sec > 1000) sec /= 1000; sec = Math.round(sec);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  function result() { let r = null; try { r = G().result || null; } catch (e) {} return r; }
  let split3d = false;
  function overScene(g, t, age) {
    const r = result(), L = locals();
    let md = ''; try { md = String(G().mode || ''); } catch (e) {} const two = L.length >= 2 && /same|local|split|hotseat/i.test(md); split3d = two;
    if (!two) { half(g, 0, 0, W, H, !!(r && r.win), r, t, age, L[0], 0); return; }
    // same phone: P1 bottom half, P2 top half rotated 180
    const p1win = playerWins(L, 0, r), p2win = playerWins(L, 1, r);
    g.save(); g.beginPath(); g.rect(0, H / 2, W, H / 2); g.clip(); g.translate(0, H / 2); half(g, 0, 0, W, H / 2, p1win, r, t, age, L[0], 1); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, W, H / 2); g.clip(); g.translate(W, H / 2); g.rotate(Math.PI); half(g, 0, 0, W, H / 2, p2win, r, t, age, L[1], 2); g.restore();
    g.fillStyle = OL; g.fillRect(0, H / 2 - 3, W, 6);
  }
  function playerWins(L, i, r) {
    const a = L[i], b = L[1 - i];
    if (a && b && typeof a.maxY === 'number' && typeof b.maxY === 'number' && a.maxY !== b.maxY) {
      if ((a.lives | 0) <= 0 && (b.lives | 0) > 0) return false; if ((b.lives | 0) <= 0 && (a.lives | 0) > 0) return true;
      return a.maxY > b.maxY; }
    return i === 0 ? !!(r && r.win) : !(r && r.win);
  }
  function half(g, X, Y, w, h, win, r, t, age, p, split) {
    const saveW = W, saveH = H; W = w; H = h;
    try {
      const u = Math.min(w / 390, h / 844) * (split ? 1.55 : 1), cx = w / 2, k = p && typeof p.k === 'number' ? p.k : pick;
      const why = r && r.why || 'higher';
      if (win) skyScene(g, w, h, t, age, k, u); else jungle(g, t, 0);
      if (win) {
        title(g, winTime(r) || 'WE WIN!', cx, split ? h * 0.2 : h * 0.18, Math.min(w * 0.2, 86 * u), '#ffd23f', -0.05 + Math.sin(t * 2) * 0.02);
        label(g, winTime(r) ? 'WE WIN! ' + (WHY_W[why] || '') : (WHY_W[why] || WHY_W.higher), cx, (split ? h * 0.2 : h * 0.18) + 58 * u, 20 * u + 4, '#fff8e0', w * 0.86);
        confettiDraw(g, w, h, t, age);
      } else {
        // lose: low branch, sulking chameleon, little rain cloud
        const s = Math.min(w * 0.42, h * 0.24), bx0 = -20, bx1 = w + 20, b0 = h * 0.66, b1 = h * 0.7, bw = 20 * u + 4;
        branch(g, bx0, b0, bx1, b1, bw, t);
        const yy = by(bx0, b0, bx1, b1, bw, cx) - bw * 0.5 - s * 0.28;
        const k2 = k === 1 ? 0 : 1, x2 = cx + s * 0.48, y2 = by(bx0, b0, bx1, b1, bw, x2) - bw * 0.5 - s * 0.25;
        cham(g, x2, y2 + Math.sin(t * 1.1 + 1) * 2, s * 0.85, k2, { dir: -1, mood: 'lose', t: t + 0.8 });
        cham(g, cx - s * 0.42, yy + Math.sin(t * 1.2) * 2, s * 0.9, k, { dir: 1, mood: 'lose', t });
        // cloud + drops
        const cy = yy - s * 0.75; for (const [ox, oy, rr] of [[-30, 6, 26], [0, -6, 32], [32, 6, 24]]) ball(g, cx + ox * u * 1.2 + s * 0.2, cy + oy * u, rr * u * 1.2, rr * u, ['#d9d2e0', '#a89cb8', '#6e6280'], 2.6);
        for (let i = 0; i < 6; i++) { const dx = cx + s * 0.2 + (i - 2.5) * 14 * u, dy = cy + 30 * u + ((t * 140 + i * 37) % (s * 0.6)); flat(g, dx, dy, 2.4, 6, 'rgba(140,190,255,.85)'); }
        // a fallen leaf drifting
        leafShape(g, w * 0.2 + Math.sin(t) * 20, (t * 30) % h, t, 22 * u, [LEAF[0], LEAF[1], LEAF[2]], 2);
        title(g, 'WE LOSE', cx, split ? h * 0.2 : h * 0.18, Math.min(w * 0.18, 80 * u), '#b9a6d8', 0.04);
        label(g, WHY_L[why] || WHY_L.higher, cx, (split ? h * 0.2 : h * 0.18) + 56 * u, 20 * u + 4, '#fff0e0', w * 0.86);
      }
      // heights
      if (false) {
        const yy = h * 0.71, tot = (+r.me || 0) + (+r.them || 0), txt = `Team fruit: ${tot}`;
        label(g, txt, cx, yy, 18 * u + 4, '#fff8e0', w * 0.86);
      } else if (split && p && typeof p.maxY === 'number') label(g, `${Math.floor(p.maxY)} m`, cx, h * 0.84, 22 * u, '#fff8e0');
    } finally { W = saveW; H = saveH; }
  }
  // WIN: burst out of the canopy into open blue sky, soaring past a big warm sun, leaves scattering, light flood
  function skyScene(g, w, h, t, age, k, u) {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#3f9be8'); sky.addColorStop(0.55, '#8fd0ff'); sky.addColorStop(0.85, '#ffe6b0'); sky.addColorStop(1, '#ffd08a');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const sx = w * 0.72, sy = h * 0.4, sr = Math.min(w, h) * 0.2;
    g.save(); g.translate(sx, sy); g.rotate(t * 0.12);
    for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(-h * 0.06, -h * 1.2); g.lineTo(h * 0.06, -h * 1.2); g.closePath(); g.fillStyle = 'rgba(255,250,215,.18)'; g.fill(); }
    g.restore();
    const halo = g.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 3); halo.addColorStop(0, 'rgba(255,240,180,.85)'); halo.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = halo; g.fillRect(0, 0, w, h);
    ball(g, sx, sy, sr, sr, ['#fffbe0', '#ffd86a', '#ffad33'], 0);
    // soft clouds drifting by
    for (let i = 0; i < 4; i++) { const cxx = ((hash(i + 2) * 1.4 - t * 0.04 * (1 + i * 0.3)) % 1.4 + 1.4) % 1.4 * w - w * 0.2, cyy = h * (0.15 + hash(i + 7) * 0.55), cr = (30 + hash(i) * 30) * u;
      g.globalAlpha = 0.85; flat(g, cxx, cyy, cr * 1.6, cr * 0.6, '#ffffff'); flat(g, cxx + cr * 0.5, cyy - cr * 0.4, cr * 0.9, cr * 0.6, '#ffffff'); flat(g, cxx - cr * 0.6, cyy - cr * 0.2, cr * 0.7, cr * 0.5, '#fff6e0'); g.globalAlpha = 1; }
    // canopy top far below, bursting
    for (let i = 0; i < 9; i++) { const lx = (i + 0.5) / 9 * w; ball(g, lx, h * 1.0 + Math.sin(i * 2) * 10, 60 * u + 20, 50 * u + 16, ['#a6c94e', '#4f8f36', '#2c5a22'], 3); }
    // scattering leaves, flung up and out
    for (let i = 0; i < 16; i++) { const q = ((age * 0.35 + hash(i)) % 1), a = -Math.PI / 2 + (hash(i + 3) - 0.5) * 2.4, d = q * h * 0.9;
      const lx = w * 0.42 + Math.cos(a) * d, ly = h * 0.95 + Math.sin(a) * d + q * q * h * 0.3;
      g.globalAlpha = 1 - q * 0.6; leafShape(g, lx, ly, t * (2 + hash(i) * 3) + i, (14 + hash(i + 11) * 14) * u, [LEAF[0], LEAF[1], LEAF[2]], 2); }
    g.globalAlpha = 1;
    // speed lines
    for (let i = 0; i < 6; i++) { const ly = h * (0.4 + i * 0.06), lx = ((t * 600 + i * 173) % (w * 1.6)) - w * 0.3; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx - 80 * u, ly + 30 * u); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.stroke(); }
    // soaring chameleon: arcs up across the sky, body tilted, tongue flapping behind
    const s = Math.min(w * 0.42, h * 0.24), pop = backOut((age - 0.1) / 0.5), fx = w * 0.56 + Math.sin(t * 0.9) * w * 0.06, fy = h * 0.56 + Math.sin(t * 1.8) * 10 * u - (1 - Math.min(1, age / 0.6)) * h * 0.4;
    const k2 = k === 1 ? 0 : 1, fx2 = fx - s * 0.85, fy2 = fy - s * 0.42 + Math.sin(t * 1.8 + 1.2) * 8 * u;
    if (!split3d && cham3d('win2', k2, fx2, fy2, s * Math.max(0.01, pop) * 1.05, t + 0.7, { mood: 'win', rz: 0.3 + Math.sin(t * 1.8 + 1) * 0.06 })) {}
    else cham(g, fx2, fy2, s * 0.85 * Math.max(0.01, pop), k2, { dir: 1, mood: 'win', t: t + 0.7, rot: -0.3, legLift: 1 });
    if (!split3d && cham3d('win', k, fx, fy, s * Math.max(0.01, pop) * 1.25, t, { mood: 'win', rz: 0.25 + Math.sin(t * 1.8) * 0.06 })) {
      for (let i = 0; i < 4; i++) sparkle(g, fx + Math.cos(t * 3 + i * 1.6) * s * 0.8, fy + Math.sin(t * 3 + i * 1.6) * s * 0.55, 8 + 4 * Math.sin(t * 6 + i), 0.9); return; }
    // tongue streamer
    g.beginPath(); g.moveTo(fx + s * 0.4, fy - s * 0.02);
    for (let i = 1; i <= 12; i++) { const q = i / 12; g.lineTo(fx + s * 0.4 - q * s * 1.3, fy + q * s * 0.5 + Math.sin(t * 10 - q * 7) * s * 0.1 * q); }
    g.lineCap = 'round'; g.strokeStyle = OL; g.lineWidth = s * 0.08 + 5; g.stroke(); g.strokeStyle = '#ff6fae'; g.lineWidth = s * 0.08; g.stroke();
    cham(g, fx, fy, s * Math.max(0.01, pop), k, { dir: 1, mood: 'win', t, rot: -0.35, legLift: 1 });
    for (let i = 0; i < 4; i++) sparkle(g, fx + Math.cos(t * 3 + i * 1.6) * s * 0.7, fy + Math.sin(t * 3 + i * 1.6) * s * 0.5, 8 + 4 * Math.sin(t * 6 + i), 0.9);
  }
  function flower(g, x, y, r, t) {
    g.save(); g.translate(x, y); g.rotate(Math.sin(t * 0.8) * 0.05);
    // stem + leaves
    g.beginPath(); g.moveTo(0, r * 0.3); g.quadraticCurveTo(r * 0.15, r * 1.2, 0, r * 2.4); g.strokeStyle = OL; g.lineWidth = r * 0.14 + 6; g.stroke(); g.strokeStyle = '#4f8f36'; g.lineWidth = r * 0.14; g.stroke();
    leafShape(g, 0, r * 1.0, 0.4, r * 0.8, [LEAF[0], LEAF[1], LEAF[2]], 3); leafShape(g, 0, r * 1.3, 2.8, r * 0.8, [LEAF[0], LEAF[1], LEAF[2]], 3);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + t * 0.2; g.save(); g.rotate(a);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(r * 0.5, -r * 0.45, r * 1.05, -r * 0.3, r * 1.05, 0); g.bezierCurveTo(r * 1.05, r * 0.3, r * 0.5, r * 0.45, 0, 0);
      const gr = g.createLinearGradient(0, 0, r, 0); gr.addColorStop(0, '#ff3d8a'); gr.addColorStop(0.6, '#ff8ac0'); gr.addColorStop(1, '#ffd0e6'); g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = OL; g.stroke(); g.restore(); }
    ball(g, 0, 0, r * 0.38, r * 0.38, ['#fff3a0', '#ffc21f', '#d07a10'], 3.2);
    for (let i = 0; i < 8; i++) flat(g, Math.cos(i * 2.4) * r * 0.2, Math.sin(i * 2.4) * r * 0.2, 2.2, 2.2, 'rgba(140,70,10,.5)');
    g.restore();
  }
  function confettiDraw(g, w, h, t, age) {
    const C = ['#ffd23f', '#ff3d8a', '#5fd0ff', '#9be05a', '#ffffff', '#ff8a1f'];
    for (let i = 0; i < 40; i++) { const x = (hash(i) * w + Math.sin(t * 1.5 + i) * 18), sp = 60 + hash(i + 5) * 90, y = ((hash(i + 9) * h * 1.2 + age * sp) % (h * 1.1)) - h * 0.05;
      g.save(); g.translate(x, y); g.rotate(t * (2 + hash(i) * 4) + i); g.scale(1, Math.cos(t * 5 + i)); g.fillStyle = C[i % C.length]; g.fillRect(-5, -3, 10, 6); g.restore(); }
  }

  if (document.body) setup(); else addEventListener('DOMContentLoaded', setup);
  return { get howtoOpen() { return HT.open; }, openHowto: () => openHowto(), get col() { return pick; }, cols: () => cols().slice(), version: 1 };
})();
