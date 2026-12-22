// Screens and HUD. Reads window.__game (hud, death, result, look), shows the screen named by screenNow(), changes the game only through actions.
//   art      icons and painted scenery      stage   3D chameleons on their own canvas, for the home, win and lose pictures
//   screens  what each screen says          hud     gauge, tips, twist button, stamps
const UI = (() => {
  const $ = id => document.getElementById(id), el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k, ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const pulse = (t, a, b) => t > a && t < b ? Math.sin((t - a) / (b - a) * Math.PI) : 0;          // 0..1..0 between times a and b
  const hash = i => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };
  const INK = THEME.ink;

  // ================= art: icons =================
  const svg = (box, body) => `<svg viewBox="0 0 ${box}" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
  const SPEAKER = '<path d="M5 12v8h6l8 6V6l-8 6z" fill="#fff"/>';
  const ICON = {
    sound: svg('32 32', SPEAKER + '<path d="M23 12a6 6 0 0 1 0 8" stroke-width="6"/><path d="M23 12a6 6 0 0 1 0 8" stroke="#fff"/>'),
    muted: svg('32 32', SPEAKER + '<path d="M23 12l6 8M29 12l-6 8" stroke-width="6"/><path d="M23 12l6 8M29 12l-6 8" stroke="#fff"/>'),
    pause: svg('32 32', '<rect x="7" y="5" width="7" height="22" rx="3" fill="#fff"/><rect x="18" y="5" width="7" height="22" rx="3" fill="#fff"/>'),
    hand: svg('48 56', '<path d="M19 31V9a5.500 5.500 0 0 1 11 0v14l9 2.300c4.200 1.100 6 3.700 5.400 7.800l-1.700 10.400c-.9 5.200-4 8-9.200 8H25c-3.700 0-6.300-1.300-8.500-4.300L7.200 36.600c-1.600-2.400-1.100-5.200 1.100-6.700 2.100-1.400 4.800-1 6.500.9z" fill="#fff" stroke-width="3.500"/>'),
    flower: svg('40 40', [0, 72, 144, 216, 288].map(a => `<ellipse cx="20" cy="9.500" rx="7.500" ry="8.500" fill="#ff8fc4" transform="rotate(${a} 20 20)"/>`).join('') + '<circle cx="20" cy="20" r="6.500" fill="#ffd23f"/>'),
    trap: svg('48 48', '<path class="jaw1" d="M8 25C10 6 38 4 43 20z" fill="#86d046"/><path class="jaw2" d="M8 25c2 19 30 21 35 5z" fill="#4f9a2c"/><path d="M8 25l35-5v10z" fill="#d9385e"/>'),
    bird: svg('48 48', '<path d="M8 26c0-10 8-16 17-15 9 0 14 7 14 14 0 9-7 15-16 15S8 34 8 26z" fill="#ff8a3c"/><path d="M38 21l9 4-9 4z" fill="#ffd23f"/><circle cx="31" cy="20" r="3" fill="#fff"/><path d="M12 24c6-2 12 1 14 8-7 3-13 0-14-8z" fill="#ffb878"/>'),
    // you, your buddy, and the path: tongue to them, then slung up past them
    twist: svg('48 48', '<path d="M11 38C12 26 17 23 26 24" stroke-width="9"/><path d="M11 38C12 26 17 23 26 24" stroke="#ffd0e6" stroke-width="4"/><path d="M33 29C42 24 42 15 37 8" stroke-width="10"/><path d="M29 13l7-10 9 8z" stroke-width="7"/><path d="M33 29C42 24 42 15 37 8M31 12l5.500-7.500L43 10z" stroke="#fff" stroke-width="4" fill="#fff" fill-opacity="0"/><circle cx="11" cy="38" r="7.500" fill="var(--me)"/><circle cx="27" cy="25" r="7.500" fill="var(--bud)"/>'),
  };
  const burstPath = (n, r0, r1) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const a = i / n * Math.PI, r = i % 2 ? r0 : r1 * (0.9 + 0.16 * hash(i + n)); return `${(80 + Math.cos(a) * r).toFixed(1)} ${(80 + Math.sin(a) * r).toFixed(1)}`; }).join('L') + 'z';
  const teeth = (y, d) => Array.from({ length: 6 }, (_, i) => `<path d="M${46 + i * 13} ${y - i * 1.2}l5 ${d}l6 ${-d - 1}" fill="#fffbe6" stroke-width="2.500"/>`).join('');
  const STAMP = {
    twist: ['TWIST!', '#ffe06a', '#ff8fc4', '<path d="M44 122C6 88 62 62 82 84s46 6 32-30" stroke-width="28"/><path d="M44 122C6 88 62 62 82 84s46 6 32-30" stroke="#ff6fae" stroke-width="19"/><circle cx="112" cy="48" r="16" fill="#ff6fae"/><path d="M104 44q4-7 11-6" stroke="#ffd0e6" stroke-width="5"/><path d="M40 108q-6-14 8-22" stroke="#ffb3d6" stroke-width="5"/>'],
    trap: ['CHOMP!', '#ffe06a', '#9be05a', `<path d="M80 96c-4 18-2 30 4 44" stroke-width="13"/><path d="M80 96c-4 18-2 30 4 44" stroke="#4f9a2c" stroke-width="7"/>
      <g class="jaw2"><path d="M34 78c4 42 82 44 94-4z" fill="#4f9a2c"/>${teeth(84, 11)}</g>
      <g class="jaw1"><path d="M34 80C36 26 118 22 128 72z" fill="#8edb4a"/><path d="M52 58c6-13 18-20 32-22" stroke="#d6ff9c" stroke-width="6"/><path d="M34 80l94-8" stroke="#d9385e" stroke-width="7"/><path d="M34 80l94-8" stroke-width="2.500"/>
      <path d="M70 58q6-8 12 0M94 55q6-8 12 0" stroke-width="4"/><ellipse cx="66" cy="68" rx="6" ry="3.500" fill="#ff8f9f" stroke="none"/><ellipse cx="112" cy="64" rx="6" ry="3.500" fill="#ff8f9f" stroke="none"/></g>`],
    bird: ['SQUAWK!', '#a9e4ff', '#ffb347', `<path d="M34 84L14 74l6 14-10 8 22 4z" fill="#2f8fe0"/><path d="M30 86c0-28 22-44 48-42 26 1 40 20 40 40 0 25-20 40-45 40S30 110 30 86z" fill="#ff8a3c"/><path d="M52 104c10 16 40 18 52 0-8-10-42-12-52 0z" fill="#ffd9a6" stroke="none"/>
      <path d="M72 45c-6-12 2-20 6-22 0 8 6 8 10 6-1 7 4 9 8 8-2 6-8 10-14 10z" fill="#2f8fe0"/>
      <path d="M112 66l34-10-20 20z" fill="#ffd23f"/><path d="M112 78l26 14-28 6z" fill="#ffb021"/><circle cx="97" cy="70" r="11" fill="#fff"/><circle cx="101" cy="72" r="4.500" fill="${INK}"/><path d="M84 56l22 5" stroke-width="5"/>
      <path class="wing" d="M78 86C58 60 34 62 18 48c0 30 22 56 58 56z" fill="#ffb878"/>`],
    flood: ['GLUG!', '#d9f6ff', '#6fd0ff', `<path d="M14 104c10-9 20-9 30 0s20 9 30 0 20-9 30 0 20 9 42-2v14c0 14-14 24-66 24s-66-10-66-24z" fill="#2fb4ee"/><path d="M52 96C40 70 44 50 34 34M80 92c0-30 2-44 2-64M108 96c10-24 6-42 18-58" stroke-width="12"/><path d="M52 96C40 70 44 50 34 34M80 92c0-30 2-44 2-64M108 96c10-24 6-42 18-58" stroke="#7fdcff" stroke-width="6"/>
      <circle cx="60" cy="50" r="9" fill="#e9fbff"/><circle cx="102" cy="40" r="7" fill="#e9fbff"/><circle cx="66" cy="22" r="5" fill="#e9fbff"/>`],
  };
  const dataUrl = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;

  // ================= art: scenery, painted once per size and kind =================
  const css = (n, v) => $('scene').style.setProperty(n, v);
  let sun = { x: 0, y: 0, r: 60 };
  function gradient(g, stops, x0, y0, x1, y1, r) { const q = r === undefined ? g.createLinearGradient(x0, y0, x1, y1) : g.createRadialGradient(x0, y0, 0, x0, y0, r); stops.forEach(([k, c]) => q.addColorStop(k, c)); return q; }
  function layer(scale, draw) {                              // painting small and scaling up is a soft blur that works in every browser
    const c = document.createElement('canvas'); c.width = Math.max(2, Math.ceil(innerWidth * scale)); c.height = Math.max(2, Math.ceil(innerHeight * scale));
    const g = c.getContext('2d'); g.scale(c.width / innerWidth, c.height / innerHeight); draw(g, innerWidth, innerHeight); return c;
  }
  function blob(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0, 0, 7); g.fill(); }
  const PAINT = {
    home(out, w, h) {
      const m = Math.max(w, h);
      out(0.05, g => { g.fillStyle = gradient(g, [[0, '#f59a45'], [0.3, '#ffc873'], [0.55, '#ffe3a6'], [0.78, '#a9c55f'], [1, '#4c7f35']], 0, 0, 0, h); g.fillRect(0, 0, w, h);
        g.fillStyle = gradient(g, [[0, 'rgba(255,252,225,1)'], [0.25, 'rgba(255,238,170,.75)'], [1, 'rgba(255,220,140,0)']], w * 0.5, h * 0.46, 0, 0, m * 0.42); g.fillRect(0, 0, w, h); });
      out(0.1, g => { for (let i = 0; i < 9; i++) { const x = (i + hash(i) * 0.8) / 9 * w, tw = (14 + hash(i + 9) * 22) * m / 900; g.fillStyle = `rgba(150,96,52,${0.16 + hash(i + 4) * 0.14})`; g.beginPath(); g.moveTo(x - tw, h); g.quadraticCurveTo(x - tw * 0.4, h * 0.5, x - tw * 0.5, 0); g.lineTo(x + tw * 0.5, 0); g.quadraticCurveTo(x + tw * 0.4, h * 0.5, x + tw, h); g.fill(); } });
      out(0.09, g => { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) { const x = w * (0.1 + i * 0.22), d = m * 0.09; g.fillStyle = gradient(g, [[0, 'rgba(255,240,180,.3)'], [1, 'rgba(255,240,180,0)']], 0, 0, 0, h * 0.8); g.beginPath(); g.moveTo(x, -10); g.lineTo(x + d, -10); g.lineTo(x + d * 2.4 - w * 0.12, h * 0.85); g.lineTo(x - w * 0.16, h * 0.85); g.fill(); } });
      out(0.12, g => { for (let i = 0; i < 46; i++) { const top = i % 2, x = hash(i) * w, edge = Math.abs(x / w - 0.5) * 2, y = top ? -m * 0.02 + hash(i + 70) * h * (0.03 + 0.11 * edge) : h * (1.02 - hash(i + 30) * (0.06 + 0.14 * edge)); blob(g, x, y, m * (0.05 + hash(i + 50) * 0.05), ['#5f9a37', '#79b043', '#3f7a2f', '#8fbf4d'][i % 4]); } });
    },
    sky(out, w, h) {
      out(0.1, g => { g.fillStyle = gradient(g, [[0, '#2f92ea'], [0.5, '#84ceff'], [0.82, '#ffe9bd'], [1, '#ffcf87']], 0, 0, 0, h); g.fillRect(0, 0, w, h);
        g.fillStyle = gradient(g, [[0, 'rgba(255,248,205,1)'], [0.3, 'rgba(255,236,160,.6)'], [1, 'rgba(255,225,150,0)']], sun.x, sun.y, 0, 0, sun.r * 3.4); g.fillRect(0, 0, w, h); });
      out(1, g => { g.fillStyle = gradient(g, [[0, '#fffbe4'], [0.6, '#ffe07a'], [1, '#ffbf3f']], sun.x - sun.r * 0.25, sun.y - sun.r * 0.3, 0, 0, sun.r * 1.35); g.beginPath(); g.arc(sun.x, sun.y, sun.r, 0, 7); g.fill(); });
      out(0.16, g => { for (let i = 0; i < 40; i++) { const x = (i + hash(i)) / 40 * w * 1.1 - w * 0.05; blob(g, x, h * (1.01 + hash(i + 8) * 0.04) + (i % 3) * 8, Math.max(46, w * 0.06) * (0.8 + hash(i + 3) * 0.5), ['#4f8f36', '#6fae42', '#8cc552', '#3c7a30'][i % 4]); } });
    },
    dusk(out, w, h) {
      const m = Math.max(w, h);
      out(0.05, g => { g.fillStyle = gradient(g, [[0, '#4a4a86'], [0.35, '#a36c94'], [0.62, '#f2a47c'], [1, '#ffcf96']], 0, 0, 0, h); g.fillRect(0, 0, w, h); g.fillStyle = gradient(g, [[0, 'rgba(255,226,170,.9)'], [1, 'rgba(255,200,140,0)']], w * 0.5, h * 0.62, 0, 0, m * 0.36); g.fillRect(0, 0, w, h); });
      out(0.1, g => { for (let i = 0; i < 9; i++) { const x = (i + hash(i + 3) * 0.8) / 9 * w, tw = (16 + hash(i + 9) * 24) * m / 900; g.fillStyle = `rgba(74,40,82,${0.18 + hash(i + 4) * 0.16})`; g.fillRect(x - tw / 2, 0, tw, h); } });
      out(0.12, g => { for (let i = 0; i < 24; i++) blob(g, hash(i) * w, -m * 0.03 + hash(i + 70) * h * 0.09, m * (0.05 + hash(i + 50) * 0.05), ['#3d5a4a', '#4c6f50', '#2f4a44'][i % 3]); });
    },
  };
  function paint(kind) {
    const c = $('paint'), d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight; c.width = w * d; c.height = h * d;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; $('scene').dataset.kind = kind;
    PAINT[kind]((scale, draw) => g.drawImage(layer(Math.min(scale * 700 / Math.max(w, h), 1) * (scale === 1 ? d * Math.max(w, h) / 700 : 1), draw), 0, 0, c.width, c.height), w, h);
  }

  // ================= stage: 3D chameleons in pixel coordinates (x right, y down, like the page) =================
  // The 3D models animate from W3.onFrame, which only runs while the tree is drawn; keep those callbacks so the stage can run them too.
  const steps = [], onFrame = W3.onFrame; W3.onFrame = f => { steps.push(f); return onFrame(f); };
  const step = (dt, t) => { for (const f of steps) f(dt, t); };
  const S = { r: null, scene: null, cam: null, w: 0, h: 0, dt: 1 / 60, t: 0, ahead: 0, actors: {}, sets: {}, box: { x0: -1.5, x1: 1.5, y0: -0.6, y1: 0.8 } };
  function initStage() {
    const T = W3.THREE, r = S.r = new T.WebGLRenderer({ canvas: $('stage'), alpha: true, antialias: true });
    r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.NoToneMapping; r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    S.scene = new T.Scene(); S.cam = new T.PerspectiveCamera(26, 1, 1, 10); S.shot = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    const env = new T.Scene(), ball = new T.Mesh(new T.SphereGeometry(50, 24, 12), new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying float y; void main(){ y = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y > 0. ? mix(vec3(1.,.8,.52), vec3(.62,.78,.95), pow(y,.6)) : mix(vec3(1.,.8,.52), vec3(.16,.24,.08), pow(-y,.4)), 1.); }' }));
    const lamp = new T.Mesh(new T.PlaneGeometry(26, 16), new T.MeshBasicMaterial({ color: new T.Color(5, 4.8, 4.4), side: 2 })); lamp.position.set(-20, 28, 18); lamp.lookAt(0, 0, 0); env.add(ball, lamp);
    const pm = new T.PMREMGenerator(r); S.scene.environment = pm.fromScene(env, 0.03).texture; S.scene.environmentIntensity = 0.8; pm.dispose();
    S.scene.add(new T.HemisphereLight(0xfff0d8, 0x5a6a2a, 0.9));
    S.sun = new T.DirectionalLight(0xfff0cc, 2.1); S.sun.castShadow = true; S.sun.shadow.mapSize.set(1024, 1024); S.sun.shadow.radius = 5; S.sun.shadow.bias = -0.002; S.scene.add(S.sun, S.sun.target);
    const rim = new T.DirectionalLight(0xffc070, 0.9); rim.position.set(-3, 2, -4); S.scene.add(rim);
  }
  function sizeStage() {
    const w = S.w = innerWidth, h = S.h = innerHeight, c = S.cam, z = h / 2 / Math.tan(c.fov * Math.PI / 360);
    S.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); S.r.setSize(w, h, false); c.aspect = w / h; c.position.z = z; c.near = z * 0.3; c.far = z * 2; c.updateProjectionMatrix();
  }
  const px = x => x - S.w / 2, py = y => S.h / 2 - y;
  function lightAt(x, y, size) {                             // the shadow map covers just the picture, so shadows stay crisp
    const L = S.sun, c = L.shadow.camera; L.target.position.set(px(x), py(y), 0); L.position.set(px(x) - size * 0.5, py(y) + size * 1.3, size * 1.1);
    c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = size * 4; c.updateProjectionMatrix();
  }
  function actor(id, k) {                                    // one built chameleon per role and colour, kept for the next time
    const key = id + k; let a = S.actors[key];
    if (!a) { const g = CHAM.build(W3, k); if (!g) return null; g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); a = S.actors[key] = { g, k }; }
    return a;
  }
  // stand a chameleon with its feet at (x, y), len px long
  function place(a, x, y, len, t, o = {}) {
    if (!a) return; const s = len / (S.box.x1 - S.box.x0), g = a.g, gx = px(x) - (o.dir || 1) * (S.box.x0 + S.box.x1) / 2 * s, gy = py(y) + (o.fly ? 0 : -S.box.y0 * s) + (o.up || 0);
    a.used = true; if (!g.parent) S.scene.add(g); g.scale.setScalar(s); g.rotation.set(0, 0, 0); g.position.set(gx, gy, o.z || 0);
    const to = o.tongue ? { x: (px(o.tongue[0]) - gx) / s, y: (py(o.tongue[1]) - gy) / s, z: 0 } : null;
    CHAM.pose(g, { t, state: o.state || 'idle', mood: o.mood, speed: 0, dir: o.dir || 1, ang: 0, vy: o.vy || 0, tongue: to, look: null, load: o.load || 0 });
    g.rotation.z = o.rot || 0;
  }
  function clearStage(set) {                                 // off-stage chameleons leave the scene, so nothing animates them
    for (const k in S.actors) { const a = S.actors[k]; if (!a.used) S.scene.remove(a.g); a.used = false; }
    for (const k in S.sets) S.sets[k].visible = k === set;
  }
  function renderStage(set) { step(S.dt, S.t); clearStage(set); S.r.render(S.scene, S.cam); }
  // a still picture: pose(place) is run until the springs settle; view is [x0, y0, x1, y1] in page pixels
  function picture(w, h, view, set, pose) {
    const T = W3.THREE, rt = new T.WebGLRenderTarget(w, h, { samples: 4 }), c = S.shot, was = S.r.shadowMap.enabled; S.r.shadowMap.enabled = false;
    c.left = px(view[0]); c.right = px(view[2]); c.top = py(view[1]); c.bottom = py(view[3]); c.position.z = 2000; c.updateProjectionMatrix();
    for (let i = 0; i < 50; i++) { S.ahead += 1 / 60; S.t += 1 / 60; pose(S.t); step(1 / 60, S.t); }      // the stage clock only ever moves forward: springs and tongues depend on it
    clearStage(set);
    const buf = new Uint8Array(w * h * 4); S.r.setRenderTarget(rt); S.r.clear(); S.r.render(S.scene, c); S.r.readRenderTargetPixels(rt, 0, 0, w, h, buf); S.r.setRenderTarget(null); rt.dispose(); S.r.shadowMap.enabled = was;
    const out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, j = (y * w + x) * 4, al = buf[i + 3]; for (let q = 0; q < 3; q++) im.data[j + q] = al ? Math.min(255, buf[i + q] * 255 / al) : 0; im.data[j + 3] = al; }
    g.putImageData(im, 0, 0); out.pixels = im.data; return out;
  }
  function measure() {                                       // the model's real outline, so its feet touch the branch whatever cham.js builds
    const n = 120, u = 6 / n, a = actor('me', look.me); if (!a) return; S.box = { x0: -0.5, x1: 0.5, y0: 0, y1: 1 };
    const c = picture(n, n, [S.w / 2 - 300, S.h / 2 - 300, S.w / 2 + 300, S.h / 2 + 300], '', t => place(a, S.w / 2, S.h / 2, 100, t)), b = { x0: 9, x1: -9, y0: 9, y1: -9 };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (c.pixels[(y * n + x) * 4 + 3] > 90) { const X = (x + 0.5) * u - 3, Y = 3 - (y + 0.5) * u; b.x0 = Math.min(b.x0, X); b.x1 = Math.max(b.x1, X); b.y0 = Math.min(b.y0, Y); b.y1 = Math.max(b.y1, Y); }
    if (b.x1 > b.x0 + 0.5) S.box = b;
  }
  const faces = {};
  function face(k) {                                         // the real chameleon's head, for the gauge and the arrow
    if (!S.r) return ''; if (faces[k]) return faces[k];
    const b = S.box, L = 200, u = L / (b.x1 - b.x0), side = L * 0.56, x1 = S.w / 2 + L / 2 + side * 0.04, y0 = S.h / 2 - (b.y1 - b.y0) * u - side * 0.06;
    return faces[k] = `url(${picture(96, 96, [x1 - side, y0, x1, y0 + side], '', t => place(actor('me', k), S.w / 2, S.h / 2, L, t)).toDataURL()})`;
  }

  function still(k, w, h) {                                  // one whole chameleon on a clear background, for the friend lobby
    if (!S.r) return null; const b = S.box, L = Math.min(w * 0.86, h * 0.84 * (b.x1 - b.x0) / (b.y1 - b.y0)), cx = S.w / 2, feet = S.h / 2 + h * 0.44;
    return picture(w, h, [cx - w / 2, S.h / 2 - h / 2, cx + w / 2, S.h / 2 + h / 2], '', t => place(actor('me', k), cx, feet, L, t));
  }

  // ---------- things for the pictures: leaves, a mossy branch, a floating log ----------
  const lin = h => new W3.THREE.Color(h).convertSRGBToLinear();
  function leafGeo() {                                       // pointed, softly folded, with a pale midrib and faint veins
    if (S.leaf) return S.leaf; const T = W3.THREE, g = new T.PlaneGeometry(1, 2, 44, 18), p = g.attributes.position, col = [], a = lin('#3b8a2b'), b = lin('#9ad348'), rib = lin('#d6f08a');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.5, v = p.getY(i), av = Math.abs(v), wd = 0.24 * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.7)), 0.9) + 0.006, vein = 0.5 + 0.5 * Math.cos((x * 11 - av * 3) * Math.PI * 2);
      p.setXYZ(i, x, v * wd, v * v * 0.1 * Math.sin(Math.PI * x) - x * x * 0.2 - 0.006 * Math.pow(vein, 4) * Math.min(1, av * 5));
      const c = a.clone().lerp(b, 0.3 + 0.45 * x + 0.15 * (1 - av)).lerp(rib, Math.max(0, 1 - av * 9) * 0.7 + Math.pow(vein, 8) * 0.18); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return S.leaf = g;
  }
  function leaf(x, y, z, len, rot, tilt = 0, tint = '#ffffff') { const m = S.leafMats = S.leafMats || {}, mat = m[tint] || (m[tint] = Object.assign(W3.mat.toy(tint, { vc: true, rough: 0.4, coat: 0.4 }), { side: 2 })), q = new W3.THREE.Mesh(leafGeo(), mat); q.position.set(x, y, z); q.rotation.set(tilt, tilt * 0.6, rot); q.scale.setScalar(len); q.castShadow = q.receiveShadow = true; return q; }
  function limb(points, r, moss) {                           // a bark tube through the points, moss on top
    const T = W3.THREE, curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))), n = 220, m = 32, g = new T.TubeGeometry(curve, n, r, m, false), p = g.attributes.position, nm = g.attributes.normal, col = [], A = lin('#6d4021'), B = lin('#a8703c'), M = lin('#7cc03c'), c = new T.Color();
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const q = i * (m + 1) + j, a = j % m, w = a / m * Math.PI * 2, x = i / n * 90, bump = 1 + 0.05 * Math.sin(w * 6 + Math.sin(x * 0.25) * 2) + 0.035 * Math.sin(w * 11 + x * 0.3) + 0.03 * Math.sin(x * 0.9 + w * 2), up = nm.getY(q), ctr = curve.getPointAt(i / n);
      p.setXYZ(q, lerp(ctr.x, p.getX(q), bump), lerp(ctr.y, p.getY(q), bump), lerp(ctr.z, p.getZ(q), bump));
      c.copy(A).lerp(B, 0.5 + 0.5 * Math.sin(w * 6 + Math.sin(x * 0.25) * 2)); if (moss) c.lerp(M, 0.92 * ease((up - 0.36 - 0.13 * Math.sin(x * 0.7) - 0.08 * Math.sin(x * 1.9 + 1)) / 0.14 + 0.5)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); const me = new T.Mesh(g, W3.mat.plain('#ffffff', { vc: true, rough: 0.85 })); me.castShadow = me.receiveShadow = true; me.userData.curve = curve; return me;
  }
  function swapSet(name, group) { const old = S.sets[name]; if (old) { S.scene.remove(old); old.traverse(o => { if (o.isMesh && o.geometry !== S.leaf && o.geometry !== S.ballGeo) o.geometry.dispose(); }); } S.sets[name] = group; S.scene.add(group); }
  function leafCorners() {
    const box = document.querySelector('.leaves'), n = Math.round(clamp(Math.min(innerWidth * 0.5, innerHeight * 0.36), 130, 330)), d = Math.min(devicePixelRatio || 1, 2); box.textContent = '';
    const g = new W3.THREE.Group(); for (let i = 0; i < 17; i++) { const back = i < 8, q = back ? i / 7 : (i - 8) / 8; g.add(leaf(px(S.w / 2 - 225), py(S.h / 2), i * 12, (back ? 330 : 230) + hash(i) * 90, (q - 0.5) * 2.7 + (hash(i + 2) - 0.5) * 0.2, (hash(i + 5) - 0.5) * 0.7, back ? '#5f9a58' : ['#ffffff', '#cfe8a0', '#a4cc7c'][i % 3])); } swapSet('corner', g);
    const c = picture(420, 420, [S.w / 2 - 210, S.h / 2 - 210, S.w / 2 + 210, S.h / 2 + 210], 'corner', () => {}); S.scene.remove(g); delete S.sets.corner;
    const put = (x, y, rot, k) => { const q = document.createElement('canvas'), z = Math.round(n * k); q.width = q.height = Math.round(z * d * 0.8); q.getContext('2d').drawImage(c, 0, 0, q.width, q.height); q.style.cssText = `width:${z}px;height:${z}px;left:${x}px;top:${y - z / 2}px;transform:rotate(${rot}deg)`; box.append(q); };
    const w = innerWidth, h = innerHeight; for (const [sx, sy, rot, k] of [[0, 0, 40, 1.1], [1, 0, 141, 1.05], [0, 1, -44, 1.15], [1, 1, 223, 1.2]]) put(sx * w - n * 0.12 * (sx ? 0 : 1) + (sx ? n * 0.12 : 0), sy * h, rot, k);
  }

  // ---------- the pictures ----------
  const spotOf = id => { const r = document.querySelector(`#${id} .spot`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2 }; };
  const HOME = { len: 100, popT: -9 };
  function buildHome() {
    const s = spotOf('home'), side = innerWidth > innerHeight && innerHeight <= 540, T = W3.THREE, len = HOME.len = Math.min(s.h * 0.86, s.w * 0.44, 330), base = Math.min(s.y + s.h * 0.5 + len * 0.46, s.y + s.h - len * 0.24), r = len * 0.1;
    const x0 = side ? s.x + s.w * 0.02 : -80, x1 = innerWidth + 80, g = new T.Group(), yAt = q => base + Math.sin(q * Math.PI) * len * 0.05 - q * len * 0.1;
    const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map(q => [px(lerp(x0, x1, q)), py(yAt(q) + r), (hash(q * 9) - 0.5) * r]); g.add(limb(pts, r, true));
    const n = Math.round(clamp(innerWidth / len * 2.2, 5, 14)); for (let i = 0; i < n; i++) { const q = (i + 0.35 + hash(i) * 0.4) / n; if (Math.abs(lerp(x0, x1, q) - s.cx) < len * 1.05 && i % 2) continue; g.add(leaf(px(lerp(x0, x1, q)), py(yAt(q) + r * (i % 2 ? 0.6 : 1.7)), r * 0.7, len * (0.26 + hash(i + 3) * 0.14), i % 2 ? 0.9 + hash(i) : -0.9 - hash(i), 0.4)); }
    const bug = new T.Group(), gold = new T.Mesh(S.ballGeo = S.ballGeo || new T.SphereGeometry(1, 20, 14), W3.mat.toy('#ffc21f', { coat: 1 })), glowTex = document.createElement('canvas'); glowTex.width = glowTex.height = 64; const gg = glowTex.getContext('2d'); gg.fillStyle = gradient(gg, [[0, 'rgba(255,240,140,.9)'], [1, 'rgba(255,220,100,0)']], 32, 32, 0, 0, 32); gg.fillRect(0, 0, 64, 64);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(glowTex), depthWrite: false })), wing = W3.mat.toy('#ffffff'); wing.transparent = true; wing.opacity = 0.75; glow.scale.setScalar(5.5); gold.scale.set(1.15, 0.9, 0.9); bug.add(glow, gold);
    bug.wings = [-1, 1].map(sd => { const q = new T.Mesh(S.ballGeo, wing); q.scale.set(0.42, 0.95, 0.12); q.position.set(sd * 0.35, 1, 0); q.rotation.z = -sd * 0.6; bug.add(q); return q; }); bug.scale.setScalar(len * 0.05); g.add(bug); g.bug = bug;
    swapSet('home', g); Object.assign(HOME, { s, ax: s.cx - len * 0.54, bx: s.cx + len * 0.54, yA: yAt((s.cx - len * 0.54 - x0) / (x1 - x0)), yB: yAt((s.cx + len * 0.54 - x0) / (x1 - x0)) }); lightAt(s.cx, base, len * 1.7);
  }
  // A nine second game: you snap at the firefly and miss, your buddy misses too, then you boop each other
  function homeFrame(t) {
    const H0 = HOME, len = H0.len, c = t % 9, still = calm() ? 0 : 1, me = actor('me', look.me), bud = actor('bud', look.buddy), h = len * (S.box.y1 - S.box.y0) / (S.box.x1 - S.box.x0);
    const dodge = Math.max(pulse(c, 1.9, 2.7), pulse(c, 3.7, 4.5)), fx = H0.s.cx + Math.sin(t * 1.1) * len * 0.3 * still, fy = H0.yA - h * 1.12 + Math.sin(t * 2.3) * len * 0.06 * still - dodge * len * 0.22;
    const aim = [H0.s.cx + Math.sin((t - c % 1.8) * 1.1) * len * 0.3, H0.yA - h * 1.08], pop = pulse(t - H0.popT, 0, 0.45);
    let ta = null, tb = null, upA = pop * len * 0.3, upB = 0; const ld = pulse(t - H0.popT, 0.4, 0.62) * 0.7;
    if (still) { if (c > 1.9 && c < 2.3) ta = aim; if (c > 3.7 && c < 4.1) tb = aim; if (c > 5.6 && c < 6.05) ta = [H0.bx - len * 0.36, H0.yB - h * 0.62]; if (c > 7 && c < 7.45) tb = [H0.ax + len * 0.36, H0.yA - h * 0.62]; upB += pulse(c, 5.75, 6.25) * len * 0.2; upA += pulse(c, 7.15, 7.65) * len * 0.2; }
    place(me, H0.ax, H0.yA + 2, len, t, { mood: 'home', dir: 1, tongue: ta, up: upA, load: ld }); place(bud, H0.bx, H0.yB + 2, len, t + 1.3, { mood: 'home', dir: -1, tongue: tb, up: upB });
    const b = S.sets.home.bug; b.position.set(px(fx), py(fy), len * 0.1); b.rotation.z = Math.sin(t * 1.1 + 1.5) * 0.25; b.wings.forEach((q, i) => { q.rotation.y = Math.sin(t * 60) * 0.7 * (i ? 1 : -1); });
    renderStage('home');
  }
  function winFrame(t, age) {                                // swoop in from below, then cruise back and forth past the sun
    const s = WIN.s, len = WIN.len, k = 1 - Math.pow(1 - clamp(age / 1.3, 0, 1), 3), a = calm() ? 0 : 1, fx = s.cx + Math.sin(t * 0.7) * s.w * 0.06 * a, fy = s.y + s.h * 0.6 + Math.sin(t * 1.7) * len * 0.07 * a;
    const at = (dx, dy, p) => [lerp(-len, fx + dx, k) + Math.cos(t * 1.1 + p) * len * 0.05 * a, lerp(innerHeight + len, fy + dy, k) - Math.sin(k * Math.PI) * len * 0.5 + Math.sin(t * 1.9 + p) * len * 0.06 * a];
    const A = at(len * 0.2, len * 0.2, 0), B = at(-len * 0.3, -len * 0.34, 1.7), tilt = (1 - k) * 0.7;
    place(actor('bud', look.buddy), B[0], B[1], len * 0.86, t + 0.7, { fly: true, state: 'fly', mood: 'win', vy: 30, rot: 0.2 + tilt + Math.sin(t * 1.8 + 1) * 0.06 * a, z: -len * 0.3 });
    place(actor('me', look.me), A[0], A[1], len, t, { fly: true, state: 'fly', mood: 'win', vy: 30, rot: 0.16 + tilt + Math.sin(t * 1.8) * 0.06 * a, z: len * 0.2 });
    renderStage('');
  }
  const WIN = {}, LOSE = {};
  function layoutWin() { const s = WIN.s = spotOf('result'); WIN.len = Math.min(s.w * (innerWidth > innerHeight ? 0.45 : 0.5), s.h * 0.62, 380); sun = { x: s.cx + WIN.len * 0.34, y: s.y + s.h * 0.4, r: WIN.len * 0.36 }; css('--sunx', sun.x + 'px'); css('--suny', sun.y + 'px'); lightAt(s.cx, s.y + s.h / 2, WIN.len * 2); }
  function buildLose() {                                     // the pair drift off on a log, soggy but fine
    const s = LOSE.s = spotOf('result'), len = LOSE.len = Math.min(s.w * 0.36, s.h * 0.66, 270), T = W3.THREE, g = new T.Group(), log = limb([-1.18, -0.6, 0, 0.6, 1.18].map(x => [x * len, Math.cos(x * 2) * len * 0.015, 0]), len * 0.17, true); g.add(log);
    for (const sd of [-1, 1]) { const cap = new T.Mesh(new T.CircleGeometry(len * 0.17, 24), W3.mat.plain('#e2b06e')); cap.position.set(sd * len * 1.18, 0, 0); cap.rotation.y = sd * 1.2; g.add(cap); } g.add(leaf(len * 0.98, len * 0.12, 0, len * 0.4, 1, 0.3), leaf(len * 0.98, len * 0.12, 0, len * 0.32, 2, -0.3));
    LOSE.y = s.y + s.h * 0.5 + len * 0.42; css('--sea', LOSE.y + 'px'); swapSet('lose', g); lightAt(s.cx, LOSE.y - len * 0.4, len * 1.7);
  }
  function loseFrame(t) {
    const s = LOSE.s, len = LOSE.len, a = calm() ? 0 : 1, bob = Math.sin(t * 1.5) * len * 0.03 * a, tilt = Math.sin(t * 1.1) * 0.035 * a, g = S.sets.lose; g.position.set(px(s.cx), py(LOSE.y) + bob, 0); g.rotation.z = tilt;
    const top = d => LOSE.y - bob - len * 0.155 - Math.sin(tilt) * d; place(actor('me', look.me), s.cx - len * 0.56, top(-len * 0.56), len * 0.94, t, { state: 'sad', mood: 'lose', dir: 1, rot: tilt }); place(actor('bud', look.buddy), s.cx + len * 0.56, top(len * 0.56), len * 0.94, t + 0.8, { state: 'sad', mood: 'lose', dir: -1, rot: tilt });
    renderStage('lose');
  }

  // ================= screens =================
  const G = () => window.__game;
  const press = (id, f) => $(id).addEventListener('click', () => { uiSound(); f(); });
  function hueName(hex) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), mx = Math.max(...c), d = mx - Math.min(...c) || 1, h = 60 * (mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4); return [[18, 'Red'], [40, 'Orange'], [66, 'Yellow'], [145, 'Green'], [185, 'Teal'], [250, 'Blue'], [292, 'Purple'], [345, 'Pink'], [361, 'Red']].find(x => h < x[0])[1]; }
  function build() {
    const wave = (ph, front, lap) => { let d = ''; for (let x = -10, up = false; x <= 760; x += 2) { const a = x / 300 * Math.PI * 2 + ph, c = Math.cos(a) * (front ? 1 : -1); if (c > -lap) { d += (up ? 'L' : 'M') + x + ' ' + (50 + Math.sin(a) * 19).toFixed(1); up = true; } else up = false; } return d; };
    // both tongues in one strip: far halves first, near halves over them; the ends overlap a little so no seam shows
    const strip = dataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 100" fill="none">${[false, true].map(front => [[0, '#ff6fae', '#ffd3e6'], [Math.PI, '#a35ee0', '#e6ccff']].map(([ph, c, hi]) => `<path d="${wave(ph, front, front ? 0 : 0.12)}" stroke="${INK}" stroke-width="21"/><path d="${wave(ph, front, 0.12)}" stroke="${c}" stroke-width="14"/><path d="${wave(ph, front, 0.12)}" stroke="${hi}" stroke-width="3.500" transform="translate(0 -3.500)"/>`).join('')).join('')}</svg>`);
    const logo = document.querySelector('.logo'), end = (cls, x, c, late) => `<span class="${cls}" style="left:${x};--c:${c};animation-delay:${late ? -3.3 : -1.1}s"></span>`;
    logo.innerHTML = `<span class="w w1" data-t="TONGUE"><i>TONGUE</i></span><span class="w w2" data-t="TWISTER"><i>TWISTER</i></span><span class="strip"><i></i></span>`
      + end('end', '0', '#a35ee0', true) + end('end', '100%', '#ff6fae', true) + end('end tip', '0', '#ff6fae', false) + end('end tip', '100%', '#a35ee0', false);
    [...logo.children].forEach(e => e.setAttribute('aria-hidden', 'true')); logo.querySelector('.strip i').style.backgroundImage = strip;
    css('--cloud', dataUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -12 210 96"><defs><linearGradient id="a" x2="0" y2="1"><stop offset=".3" stop-color="#fff"/><stop offset="1" stop-color="#d3ebff"/></linearGradient></defs><path d="M38 78a26 26 0 0 1-3-52 42 42 0 0 1 77-8 32 32 0 0 1 48 16 23 23 0 0 1 11 44z" fill="url(#a)"/></svg>'));
    css('--wave', dataUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 900" preserveAspectRatio="none"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#3fc0f2" stop-opacity=".9"/><stop offset=".5" stop-color="#1c78c4"/><stop offset="1" stop-color="#12457e"/></linearGradient></defs><path d="M0 12C50 0 100 0 150 12S250 24 300 12V900H0z" fill="url(#a)"/><path d="M0 12C50 0 100 0 150 12S250 24 300 12" fill="none" stroke="#d8f6ff" stroke-width="5"/></svg>'));
    document.querySelector('.motes').innerHTML = Array.from({ length: 10 }, (_, i) => `<i style="left:${hash(i) * 96}%;top:${30 + hash(i + 20) * 60}%;animation-delay:${-hash(i + 40) * 9}s"></i>`).join('');
    COLOURS().forEach((c, i) => { const b = el('input'); Object.assign(b, { type: 'radio', name: 'colour', value: i }); b.setAttribute('aria-label', hueName(c)); b.style.setProperty('--c', c); b.addEventListener('change', () => { actions.colour(i); HOME.popT = S.t; uiSound(); }); $('cols').append(b); });
    press('play', () => actions.play('cpu')); press('friend', () => actions.play('friend')); press('help', () => { helpOpen = true; }); press('gotIt', () => { helpOpen = false; });
    press('again', () => actions.again()); press('rHome', () => actions.home()); press('pHome', () => actions.home()); press('resume', () => actions.resume()); press('restart', () => actions.again()); press('pauseBtn', () => actions.pause());
    $('reload').addEventListener('click', () => location.reload()); $('pauseBtn').innerHTML = ICON.pause; document.querySelector('#gauge .top').innerHTML = ICON.flower;
    for (const b of document.querySelectorAll('.snd')) b.addEventListener('click', () => { actions.mute(); uiSound(); });
    const tw = $('twistBtn'); tw.querySelector('i').innerHTML = ICON.twist; tw.querySelector('em').innerHTML = `${ICON.hand}<kbd>T</kbd>`;                              // acts on touch down; click only for keyboards and screen readers
    tw.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio(); actions.twist(); }); tw.addEventListener('click', e => { if (e.detail === 0) actions.twist(); });
    for (const b of document.querySelectorAll('#hud button')) for (const ev of ['pointerdown', 'pointerup']) b.addEventListener(ev, e => e.stopPropagation());
  }
  const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  function words(r) {                                        // the result in three short lines
    const top = typeof T !== 'undefined' && T.FINISH ? T.FINISH / 5 : 104, up = Math.round(r.height || 0), left = Math.max(1, Math.round(top - up)), d = G().death, hit = d && t - d.t < 14 ? d.cause : '';
    if (r.win) return { title: 'You made it!', time: r.time > 0 ? clock(r.time) : '', best: !!r.newBest, line: r.finisher === 'buddy' ? 'Your buddy got there first. That counts!' : r.twists >= 3 ? `${r.twists} tongue twists. What a team!` : 'Up through the leaves, together!' };
    const close = up > top * 0.6;
    return { title: close || r.why === 'time' ? 'Splash! So close' : 'Splash!', time: '', best: false, line: r.why === 'time' ? 'The water beat you to the top.' : hit === 'flood' && d.gap ? 'Stuck at a gap? Tap Tongue Twist!' : close ? `Only ${left} m from the top!` : hit === 'trap' ? 'Flytraps open on a beat. Wait, then go!' : hit === 'bird' ? 'Let the birds pass, then climb.' : `You climbed ${up} m. Stay above the water!` };
  }
  function showResult() {
    const r = G().result || { win: false, why: 'flood', height: 0 }, w = words(r); $('rTitle').textContent = w.title; $('rTime').textContent = w.time; $('rTime').hidden = !w.time; $('rBest').hidden = !w.best; $('rLine').textContent = w.line;
    $('again').textContent = 'Climb again'; $('live').textContent = [w.title, w.time, w.best ? 'New best!' : '', w.line].filter(Boolean).join(' '); overAt = performance.now() / 1000; if (r.win) confetti();
  }
  const STEPS = [
    ['Tap to climb', 'Hold for a soft landing', '<kbd>Space</kbd>', ICON.hand, (p, t) => { p.me(0.3, 0.86, t, { tongue: [0.86, 0.12] }); }],
    ['Gap? Tongue Twist!', 'Your buddy slings you up', '<kbd>T</kbd>', '', (p, t) => { p.me(0.27, 0.95, t, { tongue: [0.66, 0.42] }); p.bud(0.72, 0.52, t); }],
    ['Swipe down to drop', 'Dodge flytraps and birds', '<kbd>Down</kbd>', ICON.hand, (p, t) => { p.me(0.4, 0.72, t, { state: 'fall', mood: '', rot: -0.7 }); }],
    ['Beat the water', 'One up top, you both win', '', '', (p, t) => { p.me(0.27, 0.8, t); p.bud(0.74, 0.62, t); }],
  ];
  function buildHelp() {                                     // pictures are taken from the same 3D chameleons, in the player's colours
    document.querySelector('.steps').innerHTML = STEPS.map(s => `<li><div class="pic">${s[3]}</div><div>${s[0]}${s[2] ? ` <span class="keys">${s[2]}</span>` : ''}<small>${s[1]}</small></div></li>`).join('');
    if (!S.r) return; const w = 236, h = 184, x0 = S.w / 2 - w / 2, y0 = S.h / 2 - h / 2, set = document.querySelectorAll('.steps .pic');
    STEPS.forEach((s, i) => { const at = (id, k, dir) => (x, y, t, o = {}) => place(actor(id, k), x0 + x * w, y0 + y * h, w * 0.46, t, { mood: 'home', dir, ...o, tongue: o.tongue && [x0 + o.tongue[0] * w, y0 + o.tongue[1] * h] });
      const pose = { me: at('me', look.me, 1), bud: at('bud', look.buddy, -1) }, c = picture(w * 2, h * 2, [x0, y0, x0 + w, y0 + h], '', t => s[4](pose, t)); if (i === 3) { const g = c.getContext('2d'); g.fillStyle = 'rgba(40,160,230,.85)'; g.beginPath(); g.moveTo(0, h * 2); for (let x = 0; x <= w * 2; x += 8) g.lineTo(x, h * 1.62 + Math.sin(x / 34) * 8); g.lineTo(w * 2, h * 2); g.fill(); } set[i].prepend(c); });
  }
  function confetti() {
    if (calm() || document.querySelector('.confetti')) return;
    for (let i = 0; i < 40; i++) { const c = el('i', 'confetti'); c.style.cssText = `left:${Math.random() * 100}vw;background:${['#ffd23f', '#ff5fa6', '#38b6ff', '#7fe05a', '#fff'][i % 5]};--x:${(Math.random() - 0.5) * 160}px;--a:${(Math.random() - 0.5) * 900}deg;--d:${1.6 + Math.random() * 1.4}s;animation-delay:${Math.random() * 0.4}s`; document.body.append(c); setTimeout(() => c.remove(), 3600); }
  }

  let screen = '', overAt = 0, playAt = -9, size = '', hideT = 0;
  const COVER = ['loading', 'home', 'help', 'lobby', 'result', 'broken'];
  function show(s) {                                         // called once per change of screen
    const was = screen; screen = s; document.body.dataset.screen = s;
    const vis = { home: s === 'home' || s === 'loading', result: s === 'result', pause: s === 'pause', howto: s === 'help', broken: s === 'broken', count: s === 'count', hud: s === 'play' || s === 'count' };
    for (const id in vis) $(id).hidden = !vis[id];
    if (s === 'home') { $('home').classList.toggle('first', was === 'loading'); const b = $('cols').children[look.me + 1]; if (b) b.checked = true; }
    if (s === 'result') showResult(); else if (s !== 'pause') $('live').textContent = '';
    if (s === 'help') buildHelp();
    if (s === 'broken') $('bLine').textContent = broken === 'webgl' ? 'This game is drawn in 3D and needs WebGL 2, which is missing or switched off here. Try a current Chrome, Edge, Safari or Firefox.' : 'Part of the game did not load. Check your connection and try again.';
    if ((s === 'play' || s === 'count') && was !== 'pause') { startHud(); if (S.r) clearStage(''); }
    const h = document.querySelector(s === 'result' ? '#rTitle' : s === 'pause' ? '#pTitle' : s === 'help' ? '#hTitle' : 'none'); if (h) h.focus({ preventScroll: true }); else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    clearTimeout(hideT); if (COVER.includes(s)) { $('scene').hidden = false; scenery(true); } else hideT = setTimeout(() => { $('scene').hidden = true; }, 350);      // after its fade: hidden scenery must cost nothing during a climb
  }
  const kindNow = () => screen !== 'result' ? 'home' : G().result && G().result.win ? 'sky' : 'dusk';
  let kind = '';
  function scenery(force) {                                  // (re)build the picture for this screen and window size
    const k = kindNow(), sz = innerWidth + 'x' + innerHeight; if (!force && sz === size && k === kind) return;
    const resized = sz !== size; size = sz; if (S.r && (S.w !== innerWidth || S.h !== innerHeight)) sizeStage();
    if (S.r) { if (k === 'home') { if (resized || !S.sets.home || kind !== k) buildHome(); } else if (k === 'sky') layoutWin(); else buildLose(); if (resized || !document.querySelector('.leaves canvas')) leafCorners(); }
    if (resized || k !== kind) paint(k); kind = k;
  }

  // ================= HUD =================
  const pos = (e, x, y, extra = '') => { const v = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${extra}`; if (e.v !== v) { e.v = v; e.style.transform = v; } };
  const flag = (e, c, v) => { if (e['f_' + c] !== v) { e['f_' + c] = v; e.classList.toggle(c, v); } };
  const at3 = p => p && W3.toScreen(p.x * 0.2, p.y * 0.2 + 0.3, 0.5);
  let gaugeH = 0, tipKey = '', tipOff = 0, stampRef = [], stampEnd = 0;
  function startHud() {
    playAt = performance.now() / 1000; stampRef = [G().death, G().sticker]; tipKey = ''; for (const id of ['tip', 'stamp', 'arrow', 'tagMe', 'tagBud', 'danger']) for (const c of ['on', 'tap', 'down']) flag($(id), c, false);
    $('twistBtn').hidden = true; seen.twist = undefined; const c = COLOURS(), me = localPlayer(), k = me && Number.isInteger(me.k) ? me.k : look.me, o = players.find(p => p !== me), q = o && Number.isInteger(o.k) ? o.k : look.buddy;
    $('hud').style.setProperty('--me', c[k]); $('hud').style.setProperty('--bud', c[q]);
    for (const [e, i] of [[document.querySelector('#gauge .me'), k], [document.querySelector('#gauge .bud'), q], [document.querySelector('#arrow .face'), q]]) { e.style.setProperty('--c', c[i]); e.style.backgroundImage = face(i); }
  }
  const mine = () => lastInput === 'touch';
  const TIPS = {
    climb: () => mine() ? ['tap', ICON.hand + 'Tap to climb'] : ['', '<kbd>Space</kbd> or click to climb'],
    swipe: () => mine() ? ['down', ICON.hand + 'Swipe down to drop'] : ['', '<kbd>Down</kbd> to drop'],
    wait: () => ['', 'Wait for your buddy'], trap: () => ['', ICON.trap + 'Let it open first'], bird: () => ['', ICON.bird + 'Let the bird pass'], cheer: () => ['', 'Cheer your buddy on!'],
  };
  function hud(now) {
    const h = G().hud, me = localPlayer(), bud = players.find(p => p !== me); if (!h || !me) return;
    if (!gaugeH) gaugeH = $('gauge').offsetHeight; const y = v => -clamp(v, 0, 1) * gaugeH;
    pos(find('#gauge .me'), -9, y(h.progress)); pos(find('#gauge .bud'), 9, y(h.buddy)); const sea = find('.sea'), w = (100 - clamp(h.water, 0, 1) * 100).toFixed(1); if (sea.v !== w) { sea.v = w; sea.style.transform = `translateY(${w}%)`; }
    flag($('hud'), 'done', !!G().result);
    const near = +h.danger > 0.5 || h.danger === true; flag($('gauge'), 'danger', near); flag($('danger'), 'on', near);
    const A = at3(me), B = at3(bud), early = now - playAt < 4 && !me.out; tag($('tagMe'), A, early);     if (h.buddyName) setIf('bud', h.buddyName, v => { $('tagBud').textContent = v; });
    arrow(B, h, bud); tag($('tagBud'), B, early && !$('arrow').f_on);
    setIf('twist', !h.canTwist ? 0 : h.atGap ? 2 : 1, v => { const b = $('twistBtn'); b.hidden = !v; b.classList.toggle('gap', v === 2); });
    flag($('twistBtn'), 'teach', h.tip === 'twist'); setIf('miss', h.misses || 0, v => { if (v) $('twistBtn').animate([{ rotate: '0deg' }, { rotate: '-5deg', scale: 1.12 }, { rotate: '5deg', scale: 1.12 }, { rotate: '0deg' }], 260); });     // a tap that cannot reach: this is the way
    tip(now, G().result || countT > 0 ? '' : me.out ? (bud && bud.remote && !bud.out ? 'cheer' : '') : h.tip, A, B); stamp(now, A);
  }
  function tag(e, p, onNow) { flag(e, 'on', !!(p && onNow)); if (p && onNow) pos(e, clamp(p[0], 30, innerWidth - 104), p[1] - Math.max(46, innerHeight * 0.062), ' translate(-50%,-50%)'); }
  function arrow(B, h, bud) {
    const W1 = innerWidth, H1 = innerHeight, m = $('arrow').f_on ? -8 : 16, out = bud && !bud.out && (!B || B[0] < -m || B[0] > W1 + m || B[1] < 16 - m || B[1] > H1 + m);      // a margin, so it can't flicker at the edge
    flag($('arrow'), 'on', !!out); if (!out) return;
    const up = h.buddy > h.progress, tx = B ? B[0] : W1 * 0.62, ty = B ? B[1] : up ? -200 : H1 + 200, x = clamp(tx, 40, W1 - 100), y2 = clamp(ty, 48, H1 - 48); pos($('arrow'), x, y2); const a = Math.round(Math.atan2(tx - x, y2 - ty) * 180 / Math.PI); setIf('arrow', a, v => $('arrow').style.setProperty('--a', v + 'deg'));
  }
  function beside(e, l, first) {                             // the first lesson sits next to the branch it is about, hand first
    const p = at3(l); if (!p) { if (first) pos(e, 0, innerHeight * 0.3, ' translate(-50%,-50%)'); return; } const w = e.offsetWidth / 2, left = p[0] > innerWidth / 2, x = p[0] + (left ? -1 : 1) * (w + 44);
    flag(e, 'left', left); pos(e, clamp(x, w + 12, innerWidth - w - 12) - innerWidth / 2, clamp(p[1], 60, innerHeight - 60), ' translate(-50%,-50%)');
  }
  function tip(now, key, A, B) {
    const e = $('tip'); key = TIPS[key] ? key : ''; if (key) tipOff = now + 0.35;
    if (!key) { if (now > tipOff || G().hud.tip === 'twist') { flag(e, 'on', false); tipKey = ''; } return; } if (key === 'climb') beside(e, G().hud.aim); if (key === tipKey) return; tipKey = key;
    const [cls, html] = TIPS[key](); e.innerHTML = html; if (key === 'climb') { beside(e, G().hud.aim, true); flag(e, 'tap', cls === 'tap'); flag(e, 'down', false); flag(e, 'on', true); return; } flag(e, 'left', false); flag(e, 'tap', cls === 'tap'); flag(e, 'down', cls === 'down'); flag(e, 'on', true);
    const spots = [0.17, 0.3, 0.8].map(k => k * innerHeight), room = q => Math.min(...[A, B].filter(Boolean).map(p => Math.abs(p[1] - q)), 170), best = spots.reduce((a, b) => room(b) > room(a) + 8 ? b : a); pos(e, 0, best, ' translate(-50%,-50%)');
  }
  function stamp(now, A) {
    const e = $('stamp'), now2 = [G().death, G().sticker], d = now2.find((x, i) => x && x !== stampRef[i]); if (stampEnd && now > stampEnd) { stampEnd = 0; flag(e, 'on', false); e.textContent = ''; }
    if (!d) return; stampRef = now2; const s = STAMP[d.cause]; if (!s) return;
    const r = e.offsetWidth / 2, p = A || [innerWidth / 2, innerHeight / 2], side = p[0] < innerWidth / 2 ? 1 : -1, high = d.cause === 'twist';          // a twist flies up and across: its sticker goes above, over bare trunk
    pos(e, high ? innerWidth / 2 : clamp(p[0] + side * (r + 62), r + 6, innerWidth - r - 46), clamp(p[1] - r * (high ? 3 : 1.15), r + 10, innerHeight - r - 90));
    e.innerHTML = `<div><svg viewBox="0 0 160 160" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><path d="${burstPath(13, 60, 78)}" fill="${s[1]}" stroke-width="5"/>${s[3]}</svg><b style="color:${s[2]}">${s[0]}</b></div>`; stampEnd = now + 0.92; flag(e, 'on', true);
  }

  // ================= frame =================
  const found = {}, find = q => found[q] || (found[q] = document.querySelector(q));
  function frame(now, dt) {
    S.dt = dt; S.t = now + S.ahead;
    const s = screenNow(); setIf('muted', muted, v => { for (const b of document.querySelectorAll('.snd')) { b.innerHTML = v ? ICON.muted : ICON.sound; b.setAttribute('aria-pressed', !v); } });
    setIf('touch', mine(), v => document.body.classList.toggle('touch', v));
    if (s !== screen) show(s); if (s === 'pause') setIf('open', menuOpen, v => { $('restart').hidden = v; $('pLine').hidden = !v; });        // changes under an open menu when a friend leaves
    if (s === 'play' || s === 'count') { hud(now); if (s === 'count') setIf('n', countT > 1.3 ? 3 : countT > 0.85 ? 2 : countT > 0.4 ? 1 : 'Go!', n => { const b = $('count').lastElementChild; b.textContent = n; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); if (n === 'Go!') asset('MUSIC', 'sfx', 'go'); else asset('MUSIC', 'sfx', 'countdown', n); }); else seen.n = null; return; }
    if (s === 'pause') return;
    if (size !== innerWidth + 'x' + innerHeight) scenery(false);
    if (!S.r || !ready) return;
    try { if (kind === 'home') homeFrame(S.t); else if (kind === 'sky') winFrame(S.t, now - overAt); else loseFrame(S.t); } catch (e) { if (!frame.warned) { frame.warned = 1; console.warn('stage', e); } }
  }
  addEventListener('resize', () => { gaugeH = 0; });
  async function prepare() {                                 // everything the home screen needs, behind the loading picture
    await Promise.resolve(document.fonts && document.fonts.load(`40px 'Lilita One'`)).catch(() => {});      // a blocked font must not cost us the 3D pictures
    try { initStage(); sizeStage(); measure(); size = ''; scenery(true); face(look.me); face(look.buddy); homeFrame(S.t); } catch (e) { console.warn('stage failed', e); S.r = null; }
    for (let i = 0; i < 2; i++) { emit('draw', {}); await new Promise(r => requestAnimationFrame(r)); }      // draw the tree once now, so the first climb doesn't stutter
  }
  build();
  return { frame, prepare, still };
})();
window.UI = UI;
