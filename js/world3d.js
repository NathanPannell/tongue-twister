// W3: the three.js engine behind the game. One WebGL canvas under the 2D canvas, a follow camera, sun and studio light,
// a small post pass, and automatic quality. World units: 1 = about one chameleon; y is up.
//   W3.go(() => { W3.lit(); W3.cam.follow({ back: 15 }); W3.add(group); })     runs once three.js has loaded
//   W3.cam.target(x, y, z) each frame · W3.toScreen(x, y, z) -> [px, py] or null · W3.onFrame(dt => ...)
// Colours are plain hex: ColorManagement is off and lit materials do their own tone mapping (litify), so hex in = pixels out.
const W3 = (() => {
  const URL3 = new URL('../vendor/three.min.js', document.currentScript.src).href;   // vendored: works offline and under any path
  const api = { ok: false, failed: false, THREE: null, stats: { ms: 0, calls: 0, tris: 0, dpr: 1, fps: 0, tier: 0 },
    pal: { sky: ['#7fd3ff', '#e9fbff'], ground: '#6b8f3a', accent: '#ffe066', ink: '#2a3a1a' } };
  let T, R, scene, persp, post = null, sky, G, last = performance.now();
  const t0 = last, waiters = [], frameHooks = [], MAT = {};
  const hexv = h => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const V3 = h => new T.Vector3(...hexv(h)), C3 = h => new T.Color(...hexv(h));
  const lin = h => C3(h).convertSRGBToLinear();
  const now = () => (performance.now() - t0) / 1000;

  // ---------- canvas behind the 2D canvas ----------
  const c3 = document.createElement('canvas'); c3.id = 'c3'; c3.setAttribute('aria-hidden', 'true');
  c3.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;z-index:0;display:block;pointer-events:none';
  cv.parentNode.insertBefore(c3, cv); cv.style.position = 'relative'; cv.style.zIndex = '1';

  // ---------- quality: starts high, steps down when a phone can't keep up, and remembers ----------
  const TIERS = [{ dpr: 1.5, post: true, shadowEvery: 1 }, { dpr: 1.25, post: true, shadowEvery: 1 }, { dpr: 1, post: false, shadowEvery: 2 }, { dpr: 0.8, post: false, shadowEvery: 3 }];
  let tier = 0, gov = { on: true, sum: 0, n: 0, slow: 0, before: 0, settle: 2 };
  try { tier = Math.max(0, Math.min(TIERS.length - 1, (+localStorage.getItem('tt-quality') || 0) - 1)); } catch { /* storage blocked */ }   // each visit tries one step above the last
  { const q = new URLSearchParams(location.search).get('quality'); if (q !== null && TIERS[+q]) { tier = +q; gov.on = false; } }
  const dprNow = () => Math.min(devicePixelRatio || 1, TIERS[tier].dpr);
  function setTier(n) { tier = n; api.stats.tier = n; setPost(TIERS[n].post ? POST : null); onResize(); try { localStorage.setItem('tt-quality', n); } catch { /* storage blocked */ } }
  function govern(dt) {                                  // once a second during play: under ~46 fps twice in a row = one step down
    if (!gov.on || document.hidden || typeof state === 'undefined' || state !== 'play' || paused) { gov.sum = gov.n = gov.slow = gov.before = 0; gov.settle = Math.max(gov.settle, 0.5); return; }    // a paused game draws 5 frames a second on purpose
    if (gov.settle > 0) { gov.settle -= dt; return; }    // skip start-up and the moment after a change
    gov.sum += dt; if (++gov.n && gov.sum < 1) return;
    const ms = gov.sum / gov.n * 1000; gov.sum = gov.n = 0;
    if (gov.before && ms > gov.before * 0.9) { gov.on = false; setTier(tier - 1); return; }   // no faster: the screen itself is capped (low-power mode), so undo and stop
    gov.before = 0;
    if (ms > 21.7) { if (++gov.slow >= 2 && tier < TIERS.length - 1) { gov.slow = 0; gov.before = ms; gov.settle = 0.7; setTier(tier + 1); } } else gov.slow = 0;
  }

  // ---------- GLSL noise for the sky ----------
  const NOISE = `
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.55 + n3(p * 2.03 + 7.1) * 0.3 + n3(p * 4.1 + 3.3) * 0.15; }`;

  // ---------- follow camera ----------
  const rig = { kick: 0, spd: 0, tx: 0, ty: 0, tz: 0, cx: 0, cy: 0, cz: 0, yaw: 0, lag: 6, fov: 62, height: 0, back: 15, look: 0, shakeK: 0.012 };
  function camFollow(o = {}) { Object.assign(rig, o); persp.fov = rig.fov; fitCam(); }
  function camTarget(x, y = 0, z = 0, snap) { rig.tx = x; rig.ty = y; rig.tz = z; if (snap) { rig.cx = x; rig.cy = y; rig.cz = z; } }
  function fitCam() { persp.aspect = innerWidth / innerHeight; persp.updateProjectionMatrix(); }
  function updateCam(dt) {
    const k = 1 - Math.exp(-rig.lag * dt);
    rig.kick *= Math.exp(-7 * dt); const yaw = rig.yaw;
    rig.cx += (rig.tx - rig.cx) * k; rig.cy += (rig.ty - rig.cy) * k; rig.cz += (rig.tz - rig.cz) * k;
    const sh = (typeof shake === 'number' ? shake : 0) * rig.shakeK, bk = rig.back + rig.spd * 0.12;
    persp.position.set(rig.cx + Math.sin(yaw) * bk, rig.cy + rig.height, rig.cz + Math.cos(yaw) * bk);
    const fv = rig.fov + rig.spd * 0.5 + rig.kick * 6; if (Math.abs(persp.fov - fv) > 1e-3) { persp.fov = fv; persp.updateProjectionMatrix(); }
    persp.lookAt(rig.cx - Math.sin(yaw) * rig.look, rig.cy + 0.6, rig.cz - Math.cos(yaw) * rig.look);
    if (sh) { persp.translateX((Math.random() - 0.5) * sh); persp.translateY((Math.random() - 0.5) * sh); }
    G.uFocus.value.set(rig.cx, rig.cy, rig.cz);
  }
  let proj = null;
  function toScreen(x, y, z) {                       // world -> CSS px, null when behind the camera or far off-screen
    if (!api.ok) return null; prep(); const v = proj.set(x, y, z).project(persp);
    if (v.z > 1 || v.x < -1.3 || v.x > 1.3 || v.y < -1.3 || v.y > 1.3) return null;
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }

  // ---------- post: bloom + colour grade + warm vignette + grain (one small bloom pass + one full-screen pass) ----------
  // W3.post(null) turns it off.
  const GRADES = { warm: [[1, .75, .47, .16], [.24, .08, .35, .22]], };
  function setPost(o) {
    if (post) { post.rt.dispose(); post.bt.dispose(); } if (!o) { post = null; return; }
    const pr = R.getPixelRatio(), rt = new T.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { samples: R.getContext().getContextAttributes().antialias ? 4 : 0, depthBuffer: true });
    const bt = new T.WebGLRenderTarget(Math.max(1, innerWidth * pr >> 2), Math.max(1, innerHeight * pr >> 2), { depthBuffer: false });
    const gr = GRADES[o.grade ?? 'warm'] || null, bloom = o.bloom ?? 0.2;
    const quadV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const bm = new T.ShaderMaterial({ uniforms: { tD: { value: rt.texture }, uPx: { value: new T.Vector2(4 / (innerWidth * pr), 4 / (innerHeight * pr)) }, uTh: { value: o.threshold ?? 0.9 } },
      vertexShader: quadV, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tD; uniform vec2 uPx; uniform float uTh; varying vec2 vUv;
        vec3 br(vec2 o){ vec3 c = texture2D(tD, vUv + o * uPx).rgb; float l = max(c.r, max(c.g, c.b)); return c * smoothstep(uTh, 1.0, l) * smoothstep(uTh, 1.0, l); }
        void main(){ vec3 a = br(vec2(0.0)) * 0.2;
          for (int i = 0; i < 8; i++) { float an = float(i) * 0.785398; a += br(vec2(cos(an), sin(an)) * 1.6) * 0.07 + br(vec2(cos(an + 0.39), sin(an + 0.39)) * 3.4) * 0.03; }
          gl_FragColor = vec4(a, 1.0); }` });
    const bq = new T.Mesh(new T.PlaneGeometry(2, 2), bm); bq.frustumCulled = false; const bs = new T.Scene(); bs.add(bq);
    const m = new T.ShaderMaterial({ uniforms: { tD: { value: rt.texture }, tB: { value: bt.texture }, uBloom: { value: bloom }, uRes: { value: new T.Vector2(innerWidth * pr, innerHeight * pr) },
        uGT: { value: new T.Vector4(...(gr ? gr[0] : [0, 0, 0, 0])) }, uGB: { value: new T.Vector4(...(gr ? gr[1] : [0, 0, 0, 0])) },
        uGrain: { value: o.grain ?? 0.05 }, uVig: { value: o.vignette ?? 1 }, uTime: G.uTime, uInk: { value: V3(api.pal.ink) } },
      vertexShader: quadV,
      fragmentShader: `uniform sampler2D tD, tB; uniform vec2 uRes; uniform float uGrain, uVig, uTime, uBloom; uniform vec3 uInk; uniform vec4 uGT, uGB; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 soft(vec3 a, vec3 b){ return (1.0 - 2.0 * b) * a * a + 2.0 * b * a; }
        void main(){
          vec3 c = texture2D(tD, vUv).rgb;
          float vg = smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0)) * 1.05);
          c = mix(c, c * mix(vec3(1.0), uInk * 2.2, 0.55), vg * 0.55 * uVig);
          c += texture2D(tB, vUv).rgb * uBloom;                                   // bloom: bright parts, blurred at 1/4 res, added back
          vec4 g = mix(uGB, uGT, vUv.y); c = mix(c, soft(c, g.rgb), g.a);     // grade: warm/cool light on top, tinted shadows below
          c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.1); c = (c - 0.5) * 1.05 + 0.5;   // slight saturation + contrast lift
          c += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 100.0) - 0.5) * uGrain;
          gl_FragColor = vec4(c, 1.0); }`, depthTest: false, depthWrite: false });
    const q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; const s = new T.Scene(); s.add(q);
    post = { rt, bt, bs, m, s, cam: new T.Camera(), o };
  }
  function renderPost() { R.setRenderTarget(post.rt); R.render(scene, persp); if (post.m.uniforms.uBloom.value > 0) { R.setRenderTarget(post.bt); R.render(post.bs, post.cam); } R.setRenderTarget(null); R.render(post.s, post.cam); }

  const POST = { grain: 0.03, vignette: 1 };

  // ---------- setup ----------
  function setup(THREE) {
    T = api.THREE = THREE; T.ColorManagement.enabled = false;
    R = new T.WebGLRenderer({ canvas: c3, antialias: (devicePixelRatio || 1) < 2, alpha: false, powerPreference: 'high-performance', stencil: false });   // phones rely on their pixel density instead of MSAA
    R.outputColorSpace = T.LinearSRGBColorSpace; R.setPixelRatio(dprNow()); R.setSize(innerWidth, innerHeight, false); R.info.autoReset = false;
    scene = new T.Scene(); persp = new T.PerspectiveCamera(rig.fov, innerWidth / innerHeight, 0.1, 300); proj = new T.Vector3();
    G = { uTime: { value: 0 }, uFocus: { value: new T.Vector3() }, };
    sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { uTop: { value: new T.Vector3() }, uBot: { value: new T.Vector3() }, uTime: G.uTime },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: NOISE + `uniform vec3 uTop, uBot; uniform float uTime; varying vec2 vUv;
        void main(){ vec3 c = mix(uBot, uTop, smoothstep(0.1, 0.95, vUv.y));
          float cl = smoothstep(0.62, 0.7, fbm(vec3(vUv * vec2(3.0, 5.0) + vec2(uTime * 0.01, 0.0), 1.0))) * smoothstep(0.3, 0.9, vUv.y);
          c = mix(c, mix(uTop, vec3(1.0, 0.97, 0.9), 0.6), cl * 0.5);
          c *= 0.97 + 0.06 * h31(vec3(floor(gl_FragCoord.xy), 3.0));
          gl_FragColor = vec4(c, 1.0); }`, depthWrite: false, depthTest: false }));
    sky.frustumCulled = false; sky.renderOrder = -100; scene.add(sky);
    look();
    addEventListener('resize', onResize); fitCam();
    if (TIERS[tier].post) setPost(POST); api.stats.tier = tier;
    c3.addEventListener('webglcontextlost', e => { e.preventDefault(); api.lost = true; });         // three.js restores buffers and textures itself...
    c3.addEventListener('webglcontextrestored', () => { api.lost = false; if (LIT.on) scene.environment = envFrom(api.pal, LIT.o); onResize(); });   // ...but not what was rendered into them
  }
  function look(o) {                                     // sky, ground and ink colours; callable before three.js has loaded
    Object.assign(api.pal, o || {}); if (!R) return api.pal; const L = api.pal;
    sky.material.uniforms.uTop.value.set(...hexv(L.sky[0])); sky.material.uniforms.uBot.value.set(...hexv(L.sky[1]));
    R.setClearColor(C3(L.sky[1]), 1); return L;
  }
  function onResize() { if (!R) return; R.setPixelRatio(dprNow()); R.setSize(innerWidth, innerHeight, false); fitCam(); if (post) setPost(post.o); }

  // ---------- frame (queued by the game's draw, runs once at the end of the same frame) ----------
  let queued = false, frames = 0, msAcc = 0, secAcc = 0, prepped = false, fdt = 0.016, tick = 0;
  function prep() {                                      // move the camera once per frame, at the first toScreen() or at the render
    if (prepped) return; prepped = true;
    const tn = performance.now(); fdt = Math.min(0.05, (tn - last) / 1000); govern((tn - last) / 1000); last = tn;
    updateCam(fdt); persp.updateMatrixWorld();
  }
  function frame() {
    queued = false; if (!api.ok || api.lost) return;
    const tn = performance.now(); prep(); prepped = false; const dt = fdt, tt = now();
    G.uTime.value = tt; litFrame();
    for (const f of frameHooks) f(dt, tt);
    R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = tick++ % TIERS[tier].shadowEvery === 0;
    R.info.reset(); if (post) renderPost(); else R.render(scene, persp);
    msAcc += performance.now() - tn; secAcc += dt;
    if (++frames >= 30) { Object.assign(api.stats, { ms: +(msAcc / frames).toFixed(2), calls: R.info.render.calls, tris: R.info.render.triangles, dpr: R.getPixelRatio(), fps: +(frames / secAcc).toFixed(1) }); frames = 0; msAcc = 0; secAcc = 0; }
  }
  if (typeof on === 'function') on('draw', () => { if (!queued) { queued = true; queueMicrotask(frame); } });

  // ---------- light: sun with soft shadows, sky light, studio reflections, tone mapping inside each lit material ----------
  const LIT = { on: false, o: {}, sun: null, done: new WeakMap() };
  const TONE = 'vec3 w3tone(vec3 c){ c *= W3EXPO; c = clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14), 0.0, 1.0); return mix(12.92*c, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }';
  function litify(m, o = {}) {
    if (LIT.done.has(m)) return m; LIT.done.set(m, 1);
    m.toneMapped = false; const wind = o.wind || 0, expo = (o.exposure ?? LIT.o.exposure ?? 1).toFixed(3), prevOBC = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => { if (prevOBC) prevOBC.call(m, sh, rr);   // chains: a material's own injection runs first
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', TONE.replace('W3EXPO', expo) + '\nvoid main() {')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = w3tone(gl_FragColor.rgb);');
      if (wind) { sh.uniforms.uTime = G.uTime;
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 ip = vec3(0.0);
    #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
    #endif
    float hg = max(0.0, transformed.y), ph = uTime * 1.6 + ip.x * 0.37 + ip.z * 0.53;
    transformed.x += sin(ph) * hg * hg * ${wind.toFixed(3)} * 0.06; transformed.z += cos(ph * 0.83) * hg * hg * ${wind.toFixed(3)} * 0.04; }`); }
    };
    const prevKey = m.customProgramCacheKey;   // chain: a material's own shader variant (e.g. clay bone count) must stay in the key, or programs get shared wrongly
    m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + 'w3lit' + expo + 'w' + wind;
    return m;
  }
  MAT.toy = (col, o = {}) => litify(new T.MeshPhysicalMaterial({ color: lin(col), roughness: o.rough ?? 0.42, metalness: o.metal ?? 0, clearcoat: o.coat ?? 0.6, clearcoatRoughness: 0.22, flatShading: !!o.flat, vertexColors: !!o.vc, envMapIntensity: o.env ?? 1 }), o);
  MAT.plain = (col, o = {}) => litify(new T.MeshStandardMaterial({ color: lin(col), roughness: o.rough ?? 0.9, flatShading: !!o.flat, vertexColors: !!o.vc }), o);
  function envFrom(L, o) {                               // soft studio reflections tinted by the look: sky dome + key softbox top-left + rim panel
    const es = new T.Scene(), V = h => { const c = lin(h); return new T.Vector3(c.r, c.g, c.b); };
    es.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({ side: T.BackSide, uniforms: { a: { value: V(L.sky[0]) }, b: { value: V(L.sky[1]) }, c: { value: V(L.ground) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 a, b, c; varying vec3 vP; void main(){ float y = vP.y; vec3 k = y > 0.0 ? mix(b, a, pow(y, 0.6)) : mix(b, c * 0.5, pow(-y, 0.4)); gl_FragColor = vec4(k, 1.0); }' })));
    const panel = (x, y, z, w, h, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k * 0.97, k * 0.9), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    panel(-22, 28, 14, 26, 16, o.key ?? 5); panel(26, 10, -14, 12, 24, o.rim ?? 1.8);
    const pm = new T.PMREMGenerator(R), tex = pm.fromScene(es, 0.03).texture; pm.dispose(); return tex;
  }
  function lit(o = {}) {
    if (!R || LIT.on) return; LIT.on = true; LIT.o = o; const L = api.pal;
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; scene.environment = envFrom(L, o);
    scene.add(new T.HemisphereLight(lin(L.sky[0]), lin(L.ground), o.sky ?? 0.7));
    const s = LIT.sun = new T.DirectionalLight(new T.Color(1, 0.92, 0.8), o.sun ?? 2.6), res = o.shadowRes || 1024;
    s.castShadow = true; s.shadow.mapSize.set(res, res); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.04; s.shadow.radius = 5; scene.add(s, s.target);
  }
  function litFrame() {                                  // the sun travels with the camera so shadows stay sharp all the way up
    if (!LIT.on) return; const s = LIT.sun, rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw), bx = Math.sin(rig.yaw), bz = Math.cos(rig.yaw);
    s.position.set(rig.cx - rx * 11 + bx * 2, rig.cy + (LIT.o.sunHeight ?? 10), rig.cz - rz * 11 + bz * 2); s.target.position.set(rig.cx, rig.cy, rig.cz);
    const e = LIT.o.shadowSize ?? 16.8, c = s.shadow.camera;
    if (c.right !== e) { Object.assign(c, { left: -e, right: e, top: e, bottom: -e, near: 0.5, far: 70 }); c.updateProjectionMatrix(); }
  }
  // ---------- motes: drifting glints around the camera target (GPU only, one draw call) ----------
  function motes(n = 70, o = {}) {
    const box = o.box || [21.6, 5, 21.6], pos = new Float32Array(n * 3), sd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * box[0]; pos[i * 3 + 1] = Math.random() * box[1]; pos[i * 3 + 2] = Math.random() * box[2]; sd[i] = Math.random(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aS', new T.BufferAttribute(sd, 1));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uTime: G.uTime, uFocus: G.uFocus, uBox: { value: new T.Vector3(...box) }, uCol: { value: V3(o.col || '#fff4d6') }, uSize: { value: (o.size || 7) * R.getPixelRatio() } },
      vertexShader: `uniform float uTime, uSize; uniform vec3 uFocus, uBox; attribute float aS; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uTime * 0.3 + aS * 6.0) * 0.7, uTime * 0.12 * (0.4 + aS), cos(uTime * 0.23 + aS * 4.0) * 0.7);
          p = mod(p - uFocus + uBox * 0.5, uBox) - uBox * 0.5 + uFocus; p.y = mod(position.y + uTime * 0.12 * (0.4 + aS), uBox.y) + 0.2;
          vA = (0.35 + 0.65 * sin(uTime * 1.7 + aS * 30.0) * 0.5 + 0.5) * smoothstep(0.0, 0.8, p.y) * smoothstep(uBox.y, uBox.y - 1.0, p.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uSize * (0.5 + aS); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uCol, smoothstep(0.5, 0.0, d) * vA * 0.8); }' });
    const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 8; scene.add(pts); return pts;
  }

  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(window.THREE); s.onerror = () => no(new Error('could not load ' + src)); document.head.append(s); });
  api.ready = load(URL3).then(m => { setup(m); api.ok = true; waiters.splice(0).forEach(f => f(api)); return api; })
    .catch(e => { api.failed = true; console.warn('3D is not available on this device', e); return api; });

  return Object.defineProperties(Object.assign(api, {
    go(f) { if (api.ok) f(api); else waiters.push(f); }, onFrame: f => frameHooks.push(f),
    lit, litify, look, motes, mat: MAT, lin, toScreen,
    warm() { if (R) R.compile(scene, persp); },         // compile every material at load so nothing hitches mid-climb
    add(o) { scene.add(o); return o; }, remove(o) { scene.remove(o); },
    mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; },
    cam: { follow: camFollow, target: camTarget, rig, punch(k = 1) { rig.kick += k; }, speed(v) { rig.spd = v; } },
  }), { U: { get: () => G }, scene: { get: () => scene }, renderer: { get: () => R }, camera: { get: () => persp }, canvas: { get: () => c3 } });
})();
