// WORLD: the tree, its branches, flytraps, birds, water, goal and sky. Everything is generated here; no image files, no models.
//
// How it works
// - One small palette texture holds the colour script: every row is a role (sky, light, shade, leaf, bark), every column a height
//   from the forest floor (0) to above the canopy (1.1). All shaders read it by height, so zones blend and always agree.
// - "Toys" are what you play with (branches, traps, birds, the goal). They keep their own colour in every zone and are the only
//   things with an ink outline. The outline is merged into the same geometry, so each toy is one draw call.
// - "Scenery" is cut into height chunks (trunk, props, painted cards). Chunks outside the view are culled.
// - Nothing decorative sits in front of the play plane (z = 0), and nothing decorative looks like a branch you could climb.
var WORLD = (function () {
  'use strict';
  const TR = { z: -7.3, r: 4.8 };                          // main trunk: axis at x = 0, z = TR.z
  const CH = 24;                                           // height of one scenery chunk
  const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const COL = { left: '#5bd23a', right: '#9a5cff' };       // used when the game does not say whose branch it is

  // ------------------------------------------------------------------ colour script
  //          floor      warm trunk  bright middle  dark canopy  breaking through  open sky
  const STOPS = [0.04, 0.27, 0.52, 0.79, 0.90, 0.97];
  const SCRIPT = {
    skyLow:  ['#6fa99c', '#f0b060', '#93dbd2', '#1c4653', '#5fa08c', '#a9defa'],
    skyHigh: ['#b9dcae', '#ffe0a0', '#dff6d4', '#2f7a6c', '#eef0b4', '#2f8fe8'],
    key:     ['#fdf3cc', '#ffe2a4', '#fffbe8', '#b4e4cc', '#fff0b8', '#fff2cc'],
    shade:   ['#5f8088', '#a0646c', '#8094a8', '#35487c', '#6a7c98', '#8c96c4'],
    leafLit: ['#86bf6c', '#d9b550', '#9fd862', '#3f9c80', '#86c45c', '#a4dc56'],
    leafDim: ['#2c6658', '#94703a', '#4a9c78', '#133e4e', '#2a7458', '#35945c'],
    barkLit: ['#b07a50', '#cc8450', '#c4966a', '#7a5c72', '#b08468', '#d8a266'],
    barkDim: ['#4a3836', '#74382a', '#7a5048', '#2b2442', '#583a44', '#844e3a']
  };
  const ROWS = Object.keys(SCRIPT);

  // ------------------------------------------------------------------ small helpers
  let K = null, warned = false;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const step = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const rgb = h => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const safe = f => function () { try { return f.apply(null, arguments); } catch (e) { if (!warned) { warned = true; try { console.warn('WORLD', e); } catch (_) {} } return null; } };
  function rnd(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function script(row, h) { const c = SCRIPT[row]; let i = 0; while (i < STOPS.length - 2 && h > STOPS[i + 1]) i++; return mix3(rgb(c[i]), rgb(c[i + 1]), step(STOPS[i], STOPS[i + 1], h)); }

  // ------------------------------------------------------------------ geometry builder
  // aC = colour (toys: multiplier of the owner colour when tinted) + gloss or kind; aD = [ink, owner tint, part, flex]
  class Geo {
    constructor() { this.P = []; this.N = []; this.C = []; this.D = []; this.I = []; }
    get n() { return this.P.length / 3; }
    // closed surface: f(u, v) -> [x, y, z], u wraps, v runs from pole to pole
    surf(nu, nv, f, o = {}) {
      const base = this.n, col = o.col || [1, 1, 1], pts = [], T = K.T, v3 = new T.Vector3();
      const put = (u, v) => { const p = f(u, v); if (o.m) { v3.set(p[0], p[1], p[2]).applyMatrix4(o.m); pts.push([v3.x, v3.y, v3.z, u, v, p]); } else pts.push([p[0], p[1], p[2], u, v, p]); };
      put(0, 0); for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) put(i / nu, j / nv); put(0, 1);
      const tri = [], id = (i, j) => j <= 0 ? 0 : j >= nv ? pts.length - 1 : 1 + (j - 1) * nu + (i % nu);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1); if (j > 0) tri.push(a, b, c); if (j < nv - 1) tri.push(b, d, c); }
      const N = new Float32Array(pts.length * 3); let vol = 0;
      for (let t = 0; t < tri.length; t += 3) { const a = pts[tri[t]], b = pts[tri[t + 1]], c = pts[tri[t + 2]];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; vol += (a[0] - pts[0][0]) * nx + (a[1] - pts[0][1]) * ny + (a[2] - pts[0][2]) * nz;
        for (let q = 0; q < 3; q++) { const k = tri[t + q] * 3; N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; } }
      const s = vol < 0 ? -1 : 1;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1, c = typeof col === 'function' ? col(p[3], p[4], p[5]) : col;
        this.P.push(p[0], p[1], p[2]); this.N.push(N[i * 3] / l * s, N[i * 3 + 1] / l * s, N[i * 3 + 2] / l * s); this.C.push(c[0], c[1], c[2], o.gloss || 0);
        this.D.push(0, o.tint || 0, o.part || 0, typeof o.flex === 'function' ? o.flex(p) : o.flex || 0); }
      for (let t = 0; t < tri.length; t += 3) s > 0 ? this.I.push(base + tri[t], base + tri[t + 1], base + tri[t + 2]) : this.I.push(base + tri[t], base + tri[t + 2], base + tri[t + 1]);
      return this;
    }
    ell(c, r, o = {}) { const [nu, nv] = o.seg || [12, 8]; return this.surf(nu, nv, (u, v) => { const a = u * 6.28318, s = Math.sin(v * Math.PI); return [c[0] + Math.cos(a) * s * r[0], c[1] + Math.cos(v * Math.PI) * r[1], c[2] + Math.sin(a) * s * r[2]]; }, o); }
    // tapered tube along points with a radius function
    tube(path, rad, o = {}) {
      const T = K.T, cv = new T.CatmullRomCurve3(path.map(p => new T.Vector3(p[0], p[1], p[2]))), nv = o.segs || 10, nu = o.sides || 8, C = [], X = [], Y = [], up = new T.Vector3(0.13, 0.97, 0.21).normalize();
      for (let j = 0; j <= nv; j++) { const k = j / nv, t = cv.getTangent(k); C.push(cv.getPoint(k)); const x = new T.Vector3().crossVectors(up, t).normalize(); X.push(x); Y.push(new T.Vector3().crossVectors(t, x)); }
      return this.surf(nu, nv, (u, v) => { const j = Math.round(v * nv), a = u * 6.28318, r = j === 0 || j === nv ? 0 : rad(j / nv, a), c = C[j], x = X[j], y = Y[j], ca = Math.cos(a) * r, sa = Math.sin(a) * r; return [c.x + x.x * ca + y.x * sa, c.y + x.y * ca + y.y * sa, c.z + x.z * ca + y.z * sa]; }, o);
    }
    // thin cupped leaf in the xy plane, stalk at the origin, pointing along +x. shape: half-width along its length
    leaf(len, wid, shape, o = {}) { const cup = o.cup == null ? 0.18 : o.cup, th = o.thick || 0.05, nu = o.nu || 14, nv = o.nv || 6;
      return this.surf(nu, nv, (u, v) => { const a = u * 6.28318, r = Math.sin(v * Math.PI), lx = (0.5 - 0.5 * Math.cos(a)), x = 0.5 + (lx - 0.5) * r, y = (a < Math.PI ? 1 : -1) * shape(lx) * r;
        const crease = Math.abs(y) * cup * 1.6 - cup * 0.35; return [x * len, y * wid, (Math.cos(v * Math.PI) * th * (1 - 0.5 * lx) + crease * wid - (o.droop || 0) * x * x * len)]; }, o); }
    ink(from = 0, w = 1) { const n = this.n, tn = this.I.length;
      for (let i = from; i < n; i++) { const a = i * 3, b = i * 4; this.P.push(this.P[a], this.P[a + 1], this.P[a + 2]); this.N.push(this.N[a], this.N[a + 1], this.N[a + 2]); this.C.push(0, 0, 0, 0); this.D.push(w, this.D[b + 1], this.D[b + 2], this.D[b + 3]); }
      for (let t = 0; t < tn; t += 3) if (this.I[t] >= from && this.I[t] < n) this.I.push(this.I[t] + n - from, this.I[t + 2] + n - from, this.I[t + 1] + n - from); return this; }
    build() { const T = K.T, g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.N, 3));
      g.setAttribute('aC', new T.Float32BufferAttribute(this.C, 4)); g.setAttribute('aD', new T.Float32BufferAttribute(this.D, 4)); g.setIndex(this.I); g.computeBoundingSphere(); g.boundingSphere.radius += 0.6; return g; }
  }
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => { const T = K.T; sx = sx == null ? 1 : sx; return new T.Matrix4().compose(new T.Vector3(x || 0, y || 0, z || 0), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx, sy == null ? sx : sy, sz == null ? sx : sz)); };
  const ROUND = x => Math.sqrt(Math.max(0, x * (1 - x))) * (0.75 + 0.55 * x), POINT = x => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(x, 0.72))), 1.15) * 0.5;

  // ------------------------------------------------------------------ shaders
  const VCOM = `
uniform float uTime, uTop, uWater, uMo; uniform sampler2D uPal;
vec3 pl(float row, float h){ return texture2D(uPal, vec2(clamp(h, 0.0, 1.1) / 1.1 * 0.992 + 0.004, (row + 0.5) / 8.0)).rgb; }
// sky colour without the sun, for a view direction and a camera height: everything far away melts into this
vec3 skyAt(vec3 d, float ch){ float h = min(ch + max(d.y, 0.0) * 0.16, max(ch, 0.84)); return mix(pl(0.0, h), pl(1.0, h), smoothstep(-0.22, 0.72, d.y)); }
float haze(float d, float near, float len){ return 1.0 - exp(-max(d - near, 0.0) / len); }`;
  // water light on everything close above the surface, water colour on everything below it
  const FWET = `
uniform float uTime, uWater;
vec3 wet(vec3 c, vec3 w, float k){ float d = w.y - uWater; float cau = 0.5 + 0.5 * sin(w.x * 1.7 + w.y * 2.6 + uTime * 2.1) * sin(w.y * 1.9 - w.x * 1.1 - uTime * 1.6);
  float up = exp(-max(d, 0.0) / 3.2) * step(0.0, d) * k; c = mix(c, c * vec3(0.5, 1.0, 1.12) + vec3(0.02, 0.2, 0.24) * (0.35 + 0.9 * cau * cau), up * 0.75);
  return mix(c, vec3(0.03, 0.34, 0.46), (1.0 - exp(min(d, 0.0) * 0.55)) * 0.88); }`;

  const TOY_VS = `
attribute vec4 aC, aD; uniform vec4 uS, uX; uniform vec3 uCol; varying vec3 vN, vW, vB; varying vec4 vK; varying vec3 vKey, vShade;
${VCOM}
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
void main(){ vec3 p = position, n = normal; float part = aD.z, fx = aD.w, aim = uS.x, grab = uS.y, sd = uS.z;
#ifdef BRANCH
  if (part > 0.5) { float b = 1.0 + aim * (0.16 + 0.07 * sin(uTime * 7.0)) + grab * 0.12; p.xy *= b; p.z *= 1.0 - grab * 0.35; mat3 r = rz((sin(uTime * 1.4 + sd) * 0.07 + aim * sin(uTime * 3.5) * 0.10) * uMo); p = r * p; n = r * n; }
  p.y -= grab * 0.16 * fx * fx; p.x += sin(uTime * 1.2 + sd) * 0.05 * fx * uMo; p.y += cos(uTime * 1.5 + sd) * 0.04 * fx * uMo;
#endif
#ifdef TRAP
  float open = uX.x, warn = uX.y, sh = warn * sin(uTime * 62.0 + sd) * uMo;
  if (part > 0.5) { vec3 hg = vec3(0.0, 0.36, -0.52);
    float a = part < 1.5 ? -open * 1.18 : open * 0.42; if (part > 2.5) a = 0.0; mat3 r = rx(a); p = r * (p - hg) + hg; n = r * n; hg.y = 0.0;
    mat3 q = rx(0.22 + 0.05 * sin(uTime * 1.6 + sd) * open) * rz(sh * 0.16 + 0.06 * sin(uTime * 1.1 + sd) * open); p = q * p; n = q * n;
    float sq = uX.z; p *= vec3(1.0 + sq * 0.14, 1.0 - sq * 0.16, 1.0 + sq * 0.14); p.x += sh * 0.07; p.y += abs(sh) * 0.05; }
#endif
#ifdef BIRD
  float fl = uX.x;
  if (part > 0.5 && part < 2.5) { float s = part < 1.5 ? 1.0 : -1.0, w = abs(p.x) - 0.36; float a = (0.15 + 0.85 * fl + max(w, 0.0) * uX.y * 0.55) * s; vec3 o = vec3(0.36 * s, 0.10, -0.02); mat3 r = rz(a); p = r * (p - o) + o; n = r * n; }
  if (part > 2.5) { mat3 r = rx(-0.10 * fl); p = r * p; n = r * n; }
  p.y -= fl * 0.10;
#endif
#ifdef GOAL
  float br = 1.0 + 0.03 * sin(uTime * 1.7 - length(position.xy) * 0.9) * uMo; p.xy *= br; if (part > 0.5) p.z += fx * 0.16 * sin(uTime * 1.3 + part * 2.1) * uMo;
#endif
  vec4 w = modelMatrix * vec4(p, 1.0); vec3 wn = normalize(mat3(modelMatrix) * n); float d = length(w.xyz - cameraPosition);
  w.xyz += wn * aD.x * (0.046 + 0.022 * aim) * max(0.75, d * 0.055);
  float h = w.y / uTop; vKey = mix(vec3(1.0), pl(2.0, h), 0.4); vShade = mix(vec3(0.62, 0.52, 0.74), pl(3.0, h) * 1.1, 0.35);
#ifdef GOAL
  vShade = vec3(0.92, 0.70, 0.62);
#endif
 
  vec3 c = aC.rgb; vB = mix(c, uCol * min(c, vec3(1.0)) + max(c - 1.0, 0.0), aD.y);
  vN = wn; vW = w.xyz; vK = vec4(aD.x, aC.a, aim, part); gl_Position = projectionMatrix * viewMatrix * w; }`;
  const TOY_FS = `
uniform vec3 uCol; uniform vec4 uX; varying vec3 vN, vW, vB; varying vec4 vK; varying vec3 vKey, vShade;
${FWET}
void main(){
  if (vK.x > 0.01) { vec3 ik = mix(vec3(0.13, 0.07, 0.12), uCol * 0.22, 0.45); ik = mix(ik, uCol * 0.16, vK.z);
#ifdef TRAP
    ik = mix(ik, vec3(0.42, 0.0, 0.06), uX.w * 0.8);
#endif
    gl_FragColor = vec4(wet(ik, vW, 0.4), 1.0); return; }
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), L = normalize(vec3(-0.45, 0.70, 0.56)); float d = dot(n, L);
  float r = smoothstep(-0.30, 0.05, d) * 0.55 + smoothstep(0.38, 0.58, d) * 0.45; vec3 b = vB;
#ifdef TRAP
  if (vK.w > 0.5) { float pu = 0.5 + 0.5 * sin(uTime * 11.0); float skin = 1.0 - smoothstep(0.55, 0.80, min(b.r, min(b.g, b.b))); b = mix(b, vec3(1.0, 0.42, 0.12), skin * uX.y * (0.50 + 0.35 * pu)); b = mix(b, vec3(0.96, 0.17, 0.22) * (0.8 + 0.3 * b.g), skin * uX.w * 0.92); }
#endif
  vec3 c = b * mix(vShade, vKey * 1.1, r);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5); c += b * rim * 0.55 * vKey + vKey * rim * 0.12 * max(n.y, 0.0);
  float sp = pow(max(dot(reflect(-L, n), v), 0.0), 38.0); c += vec3(1.0, 0.98, 0.9) * smoothstep(0.35, 0.6, sp) * 0.75 * vK.y;
  
  gl_FragColor = vec4(wet(c, vW, 0.55), 1.0); }`;

  // scenery props and far trunks. aC.a picks the material: 0 = own colour, 1 = bark, 2 = leaf. aD = [sway, glow, blink, light]
  const PROP_VS = `
attribute vec4 aC, aD; varying vec3 vN, vW, vB, vKey, vShade, vHaze; varying vec4 vK;
${VCOM}
void main(){ mat4 m = modelMatrix; vec3 p = position;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 w = m * vec4(p, 1.0); float sw = aD.x * uMo; w.x += sin(uTime * 0.9 + w.y * 0.35 + w.z) * sw * 0.30; w.z += cos(uTime * 0.7 + w.y * 0.3 + w.x) * sw * 0.18;
  float h = w.y / uTop; vec3 c = aC.rgb; if (aC.a > 1.5) c *= mix(pl(5.0, h), pl(4.0, h), aD.w); else if (aC.a > 0.5) c *= mix(pl(7.0, h), pl(6.0, h), aD.w);
  vB = c; vKey = pl(2.0, h); vShade = pl(3.0, h); vN = normalize(mat3(m) * normal); vW = w.xyz;
  vec3 d = w.xyz - cameraPosition; float ds = length(d); vHaze = skyAt(d / ds, cameraPosition.y / uTop);
  float bl = aD.z > 0.0 ? step(0.06, fract(uTime * 0.23 + aD.z)) : 1.0; float hz = haze(ds, 19.0, 40.0); vK = vec4(hz, aD.y * bl, bl, 0.0);
#ifdef FAR
  vK.w = 1.0 - smoothstep(0.62, 0.80, h);
#else
  vK.w = aD.z < 0.0 ? 1.0 : 0.0;
#endif
 
  gl_Position = projectionMatrix * viewMatrix * w; }`;
  const PROP_FS = `
uniform sampler2D uBark; varying vec3 vN, vW, vB, vKey, vShade, vHaze; varying vec4 vK;
${FWET}
void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float d = dot(n, normalize(vec3(-0.45, 0.70, 0.56)));
  float r = smoothstep(-0.35, 0.15, d) * 0.6 + smoothstep(0.35, 0.65, d) * 0.4; vec3 c = vB;
#ifndef FAR
  if (vK.w > 0.5) { float a = texture2D(uBark, vW.xz * vec2(0.036, 0.055)).a, b = texture2D(uBark, vW.xz * vec2(0.19, 0.26)).a; c *= 0.80 + 0.62 * smoothstep(0.42, 0.58, a) * (0.6 + 0.8 * b); c = mix(c, vec3(0.62, 0.80, 0.34) * vKey, smoothstep(0.62, 0.70, b) * 0.45); r *= mix(0.55, 1.0, smoothstep(0.40, 0.56, texture2D(uBark, vW.xz * 0.017 + 0.3).a)); }
#endif
  c *= mix(vShade, vKey * 1.05, r); c = mix(c, vB * 1.15, clamp(vK.y, 0.0, 1.0)); if (vK.z < 0.5) c = vec3(0.12, 0.08, 0.12);
  gl_FragColor = vec4(mix(wet(c, vW, 1.0), vHaze, vK.x), 1.0);
#ifdef FAR
  if (vK.w < 0.02) discard; gl_FragColor.a = vK.w;          // distant trunks dissolve into the leaves behind them instead of ending in the air
#endif
}`;

  const TRUNK_VS = `
attribute vec2 aUv; varying vec3 vN, vW, vL, vD, vKey, vShade, vHaze, vMoss; varying vec2 vU; varying vec3 vK;
${VCOM}
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(normal); vU = aUv; float h = w.y / uTop;
  vL = pl(6.0, h); vD = pl(7.0, h); vKey = pl(2.0, h); vShade = pl(3.0, h); vMoss = mix(pl(5.0, h), pl(4.0, h), 0.30);
  vec3 d = w.xyz - cameraPosition; float ds = length(d); vHaze = skyAt(d / ds, cameraPosition.y / uTop);
  float moss = 0.15 + 0.24 * smoothstep(0.11, 0.0, h) + 0.07 * smoothstep(0.58, 0.76, h) * smoothstep(0.94, 0.84, h);
  vK = vec3(haze(ds, 22.0, 62.0), moss, smoothstep(26.0, 0.0, uTop - w.y)); gl_Position = projectionMatrix * viewMatrix * w; }`;
  const TRUNK_FS = `
uniform sampler2D uBark; varying vec3 vN, vW, vL, vD, vKey, vShade, vHaze, vMoss; varying vec2 vU; varying vec3 vK;
${FWET}
void main(){ vec4 t = texture2D(uBark, vU), s = texture2D(uBark, vU * vec2(0.13, 0.07) + 0.31); float big = s.a;
  vec3 N = normalize(vN), Tn = normalize(vec3(N.z, 0.0, -N.x)); vec2 b = (t.xy - 0.5) * 2.0;
  float mk = smoothstep(1.0 - vK.y, 1.09 - vK.y, big * 0.55 + texture2D(uBark, vU * 0.37 + 0.6).a * 0.45 + t.z * 0.20 + 0.06); b *= 1.0 - mk * 0.55;
  vec3 n = normalize(N + Tn * b.x * 1.15 + vec3(0.0, 1.0, 0.0) * b.y * 1.0);
  vec3 c = mix(vD, vL, smoothstep(-0.25, 0.95, t.z) * 0.85 + 0.15 * t.a); c *= 0.86 + 0.28 * big; c = mix(c, vMoss * (0.62 + 0.55 * t.z), mk);
  float d = dot(n, normalize(vec3(-0.45, 0.62, 0.64))), r = smoothstep(-0.2, 0.22, d) * 0.55 + smoothstep(0.42, 0.72, d) * 0.45;
  float dap = texture2D(uBark, vW.xy * vec2(0.021, 0.017) + vec2(uTime * 0.0022, -uTime * 0.0012)).a; dap = smoothstep(0.42, 0.62, dap);      // soft leaf shadows drifting over the bark
  c *= mix(vShade * 1.05, vKey * 1.12, r * (0.55 + 0.45 * dap)); c += c * vKey * pow(1.0 - max(N.z, 0.0), 3.0) * 0.45;
  c += vec3(1.0, 0.72, 0.28) * vK.z * vK.z * (0.10 + 0.22 * r) * (0.8 + 0.2 * dap);                                                            // glow of the flower from above
  gl_FragColor = vec4(mix(wet(c, vW, 1.0), vHaze, vK.x), 1.0); }`;

  // painted cards: iP = position + size, iQ = [atlas cell, rotation, aspect, sway], iT = accent colour + brightness
  const CARD_VS = `
attribute vec4 iP, iQ, iT; varying vec2 vU; varying vec3 vL, vD, vA, vHaze, vW; varying vec4 vK;
${VCOM}
void main(){ float ch = cameraPosition.y / uTop, cell = iQ.x; bool cloud = cell > 5.5 && cell < 7.5; vec2 q = position.xy; vU = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + clamp(uv, 0.012, 0.988)) / 4.0;
  float a = iQ.y + sin(uTime * 0.6 + iP.x + iP.y) * 0.035 * iQ.w * uMo, c = cos(a), s = sin(a); q.x *= iQ.z; q = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * iP.w;
  vec3 w = iP.xyz + vec3(q.x * 0.985, q.y, -q.x * 0.17); if (cloud) w.x += sin(uTime * 0.03 + iP.y) * 5.0; else w.x += sin(uTime * 0.8 + iP.y * 0.7) * 0.10 * iQ.w * uMo;
  float hl = min(w.y / uTop, ch + 0.17); vL = pl(4.0, hl) * iT.a; vD = pl(5.0, hl) * mix(0.75, 1.0, iT.a); vA = iT.rgb * mix(vec3(1.0), pl(2.0, hl), 0.5);
  vec3 d = w - cameraPosition; float ds = length(d); vHaze = skyAt(d / ds, ch); vK = vec4(haze(ds, 24.0, 46.0), 1.0, smoothstep(5.0, 9.0, ds), 0.0); vW = w; vK.x = mix(vK.x, haze(ds, 46.0, 210.0) * 0.75, smoothstep(0.86, 0.96, ch));
  if (cloud) { vL = vec3(1.0, 0.99, 0.95); vD = mix(vec3(0.70, 0.80, 0.95), vec3(1.0, 0.86, 0.72), 0.25); vK = vec4(0.10, 0.0, smoothstep(0.90, 0.965, ch) * 0.96, 1.0); }
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
  const CARD_FS = `
uniform sampler2D uAtlas; varying vec2 vU; varying vec3 vL, vD, vA, vHaze, vW; varying vec4 vK;
${FWET}
void main(){ vec4 t = texture2D(uAtlas, vU); if (t.a * vK.z < 0.02) discard; vec3 q = t.rgb / max(t.a, 0.01); vec3 c = mix(vD, vL, q.r); c = mix(c, vA * (0.55 + 0.6 * q.r), q.b * vK.y); c *= 1.0 - q.g * 0.45 * vK.y;
  gl_FragColor = vec4(mix(vK.w > 0.5 ? c : wet(c, vW, 1.0), vHaze, vK.x), t.a * vK.z); }`;

  const SKY_VS = `
varying vec3 vR; varying vec3 vS; varying float vH; ${VCOM}
void main(){ vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vR = transpose(mat3(viewMatrix)) * (v.xyz / v.w); vH = cameraPosition.y / uTop;
  float el = mix(0.74, 0.42, smoothstep(0.0, 1.0, vH)); vS = normalize(vec3(-0.40, el, -0.92)); gl_Position = vec4(position.xy, 0.9999, 1.0); }`;
  const SKY_FS = `
varying vec3 vR, vS; varying float vH; uniform sampler2D uBark; ${VCOM}
void main(){ vec3 d = normalize(vR); vec3 c = skyAt(d, vH); float s = max(dot(d, vS), 0.0), up = smoothstep(0.90, 0.965, vH); vec3 key = pl(2.0, vH);
  vec2 q = vec2(atan(d.x, -d.z), d.y); vec2 o = q - vec2(atan(vS.x, -vS.z), vS.y); float an = atan(o.y, o.x), rad = length(o);
  float ray = 0.5 + 0.5 * sin(an * 9.0 + uTime * 0.10) * sin(an * 5.0 - uTime * 0.07 + 1.3);
  // below the canopy: a glowing opening far above; the light grows as you climb
  float n = texture2D(uBark, q * vec2(0.55, 0.42) + vec2(uTime * 0.0015, 0.0)).a, op = smoothstep(0.26, 0.04, rad + (n - 0.5) * 0.55);
  vec3 lit = mix(vec3(1.0, 0.90, 0.56), vec3(1.0, 0.98, 0.84), smoothstep(0.24, 0.0, rad)); lit = mix(lit, key, 0.25); float lift = 0.45 + 0.55 * vH, gl = (pow(s, 12.0) * 0.34 + pow(s, 60.0) * 0.45 + ray * pow(s, 16.0) * 0.20) * lift;
  vec3 und = mix(c, lit, clamp(gl + op * 0.55, 0.0, 0.95)); 
  // above it: sun, halo and slow rays in open blue
  float R = 0.105, disc = smoothstep(R + 0.004, R - 0.004, rad); vec3 sky = mix(c, vec3(1.0, 0.90, 0.58), clamp(ray * pow(s, 9.0) * 0.30 + pow(s, 40.0) * 0.18, 0.0, 1.0)); sky = mix(sky, vec3(1.0, 0.88, 0.50), exp(-max(rad - R, 0.0) * 22.0) * 0.62); sky = mix(sky, mix(vec3(1.0, 0.95, 0.62), vec3(1.0, 0.76, 0.22), smoothstep(0.0, R, length(o - vec2(-0.03, 0.04)))), disc);
  c = mix(und, sky, up); gl_FragColor = vec4(c, 1.0); }`;

  // light shafts, pollen and fireflies, butterflies, falling petals: small life, all moved on the GPU
  const SHAFT_VS = `attribute vec4 iP, iQ; varying vec2 vU; varying vec4 vC; ${VCOM}
void main(){ vU = uv; float c = cos(iQ.y), s = sin(iQ.y); vec2 q = vec2(position.x * iQ.x, (position.y - 0.5) * iP.w); vec3 w = iP.xyz + vec3(c * q.x - s * q.y, s * q.x + c * q.y, 0.0); float h = w.y / uTop;
  vC = vec4(mix(pl(2.0, h), vec3(1.0, 0.95, 0.75), 0.4), iQ.z * (0.75 + 0.25 * sin(uTime * 0.5 + iP.x)) * smoothstep(1.02, 0.94, cameraPosition.y / uTop)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
  const SHAFT_FS = `varying vec2 vU; varying vec4 vC; void main(){ float e = sin(vU.x * 3.14159); gl_FragColor = vec4(vC.rgb, e * e * smoothstep(0.0, 0.6, vU.y) * smoothstep(1.0, 0.85, vU.y) * vC.a); }`;
  const MOTE_VS = `attribute vec2 aS; uniform float uPx; varying vec4 vC; ${VCOM}
void main(){ vec3 p = position; float s = aS.x, fire = aS.y; p.x += sin(uTime * (0.35 + 0.3 * fire) + s * 20.0) * (0.8 + fire); p.y += mod(uTime * (0.12 + s * 0.2) * (1.0 - fire) + s * 9.0, 6.0) - 3.0 + fire * sin(uTime * 0.6 + s * 31.0); p.z += cos(uTime * 0.3 + s * 7.0) * 0.8;
  vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z, bl = fire > 0.5 ? pow(0.5 + 0.5 * sin(uTime * (1.0 + s) + s * 40.0), 2.0) : 0.45 + 0.25 * sin(uTime * 1.3 + s * 40.0); vC = vec4(fire > 0.5 ? vec3(0.92, 1.0, 0.45) : mix(pl(2.0, p.y / uTop), vec3(1.0), 0.4), bl * smoothstep(5.0, 9.0, d) * smoothstep(60.0, 35.0, d));
  gl_Position = projectionMatrix * mv; gl_PointSize = uPx * (fire > 0.5 ? 12.0 : 2.6 + 2.0 * s) * 15.0 / max(d, 1.0); }`;
  const MOTE_FS = `varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), smoothstep(0.16, 0.06, d)), (a * a * 0.8 + smoothstep(0.2, 0.1, d)) * vC.a); }`;
  // iP = home position + seed, iT = colour + kind (0 butterfly, 1 falling petal, 2 leaf thrown by the burst)
  const FLIT_VS = `attribute vec4 iP, iT; attribute float aW; uniform float uBurst; varying vec2 vU; varying vec4 vC; ${VCOM}
void main(){ vec3 p = position, w; float s = iP.w, k = iT.w; vU = uv; float t = uTime + s * 50.0; vC = vec4(iT.rgb, 1.0);
  if (k < 0.5) { float f = sin(uTime * 11.0 + s * 40.0); float a = 0.35 + 0.95 * abs(f); p = vec3(p.x * cos(a), p.y, abs(p.x) * sin(a)) * 0.62; float r = sin(t * 0.5) * 0.7; p.xy = mat2(cos(r), sin(r), -sin(r), cos(r)) * p.xy;
    w = iP.xyz + p + vec3(sin(t * 0.33) * 1.7 + sin(t * 0.9) * 0.4, sin(t * 0.47) * 1.4 + sin(t * 2.2) * 0.18, cos(t * 0.4) * 0.6); }
  else if (k < 1.5) { float span = 34.0, y = cameraPosition.y + 8.0 + mod(iP.y - uTime * (0.7 + s * 0.6) - cameraPosition.y, span) - span * 0.5; float a = t * (0.8 + s), b = t * 1.3; p = vec3(p.x * cos(a), p.y * cos(b) + p.x * sin(a) * 0.4, p.x * sin(a)) * 0.34;
    vU += vec2(-0.5, -0.25); w = vec3(iP.x + sin(t * 0.6) * 1.2, y, iP.z) + p; vC.a = smoothstep(0.42, 0.80, y / uTop) * smoothstep(uTop + 6.0, uTop - 2.0, y); }
  else { vU += vec2(-0.5, -0.25); float b = uBurst, e = 1.0 - pow(1.0 - min(b, 1.0), 3.0), a = s * 251.0, a2 = t * (3.0 + s * 3.0); p = vec3(p.x * cos(a2), p.y, p.x * sin(a2)) * (0.8 + s * 0.6); float R = e * (6.0 + 9.0 * fract(s * 17.0)); w = vec3(iP.x + cos(a) * R * 0.9, iP.y + sin(a) * R * 0.7 + 5.0 * e - 7.0 * b * b, iP.z) + p; vC.a = b > 0.0 && b < 1.0 ? smoothstep(1.0, 0.6, b) : 0.0; }
  vC.rgb *= mix(vec3(1.0), pl(2.0, w.y / uTop), 0.5); gl_Position = vC.a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
  const FLIT_FS = `varying vec2 vU; varying vec4 vC; uniform sampler2D uAtlas; void main(){ vec4 t = texture2D(uAtlas, vU); if (t.a < 0.3) discard; vec3 q = t.rgb / t.a; gl_FragColor = vec4(mix(vC.rgb * (0.7 + 0.45 * q.r), vec3(0.16, 0.09, 0.14), q.g * 0.85), t.a * vC.a); }`;

  // aim ring (kind 0) and trap warning ring (kind 1): flat to the screen, drawn just behind the tip
  const RING_VS = `uniform vec4 uS; varying vec2 vU; void main(){ vU = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * uS.w; mv.z -= 0.75; gl_Position = projectionMatrix * mv; }`;
  const RING_FS = `uniform vec3 uCol; uniform vec4 uS; uniform float uTime; varying vec2 vU; void main(){ float r = length(vU), a = atan(vU.y, vU.x) + uTime * 0.9, on = uS.x;
  vec3 c = mix(uCol, vec3(1.0, 0.98, 0.80), 0.30); float glow = exp(-r * r * 3.6) * 0.5;
  float seg = smoothstep(0.32, 0.22, abs(fract(a * 1.27324) - 0.5)), R = 0.70 + 0.03 * sin(uTime * 7.0), ring = smoothstep(0.052, 0.030, abs(r - R)) * seg;                 // eight soft dashes walking round
  if (uS.y > 0.5) { ring = smoothstep(0.06, 0.035, abs(r - (0.96 - 0.26 * on))); glow *= 0.9; }
  gl_FragColor = vec4(mix(c, vec3(1.0, 1.0, 0.94), ring * (1.0 - uS.y)), max(glow, ring * 0.95) * on * smoothstep(1.0, 0.86, r)); }`;

  const WATER_WAVE = `float wv(vec2 q, float t){ return sin(q.x * 0.55 + t * 1.5) * 0.16 + sin(q.y * 0.6 - t * 1.2 + q.x * 0.25) * 0.12 + sin(q.x * 1.4 + t * 2.3) * 0.05; }`;
  const WTOP_VS = `varying vec3 vW, vHaze; varying float vH, vF; ${VCOM} ${WATER_WAVE}
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vH = wv(w.xz, uTime * uMo); w.y += vH; vW = w.xyz; vec3 d = w.xyz - cameraPosition; float ds = length(d); vHaze = skyAt(normalize(vec3(d.x, abs(d.y) * 0.2, d.z)), cameraPosition.y / uTop); vF = haze(ds, 26.0, 60.0); gl_Position = projectionMatrix * viewMatrix * w; }`;
  const WTOP_FS = `varying vec3 vW, vHaze; varying float vH, vF; uniform float uTime; uniform sampler2D uBark;
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
float cells(vec2 q, float t){ vec2 i = floor(q), f = fract(q); float a = 9.0, b = 9.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 o = vec2(float(x), float(y)), r = o + 0.5 + 0.38 * sin(t + 6.283 * h2(i + o)) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }
void main(){ vec2 q = vW.xz; float n = texture2D(uBark, q * vec2(0.03, 0.045) + vec2(uTime * 0.008, 0.0)).a; vec3 deep = vec3(0.03, 0.42, 0.56), lite = vec3(0.13, 0.72, 0.78);
  vec3 c = mix(deep, lite, smoothstep(0.30, 0.72, n) * 0.8 + vH * 0.8); float e = cells(q * vec2(0.42, 0.62) + n * 0.8, uTime * 0.9); c = mix(c, vec3(0.70, 0.98, 0.95), smoothstep(0.085, 0.03, e) * 0.62);
  float a = atan(q.x, q.y + 7.3), d = length(vec2(q.x, q.y + 7.3)) - 4.85 - 0.18 * sin(a * 9.0 + uTime * 1.7) - (n - 0.5) * 0.9;                                          // foam collar and ripples round the trunk
  float fo = smoothstep(0.75, 0.55, d) + smoothstep(0.13, 0.06, abs(d - 1.25 - 0.22 * sin(uTime * 1.5))) * 0.85 + smoothstep(0.10, 0.04, abs(d - 2.2 - 0.3 * sin(uTime * 1.1 + 1.0))) * 0.45;
  c = mix(c, vec3(0.96, 1.0, 0.97), clamp(fo, 0.0, 1.0)); if (!gl_FrontFacing) c = mix(c, vec3(0.45, 0.93, 0.92), 0.35);
  gl_FragColor = vec4(mix(c, vHaze, vF * 0.72), 0.95); }`;
  const WFRONT_VS = `varying vec3 vW; varying float vY; ${VCOM} ${WATER_WAVE}
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); float top = step(-0.01, position.y); w.y += wv(w.xz, uTime * uMo) * top; vY = position.y; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const WFRONT_FS = `varying vec3 vW; varying float vY; uniform float uTime; uniform sampler2D uBark; ${WATER_WAVE}
float bub(vec2 p, float sc, float sp, float sd){ p.y -= uTime * sp; vec2 g = p * sc, i = floor(g), f = fract(g) - 0.5; float h = fract(sin(dot(i, vec2(12.99, 78.23)) + sd) * 43758.5); if (h < 0.82) return 0.0; f.x += 0.22 * sin(uTime * 2.0 + h * 50.0); float r = 0.10 + 0.16 * fract(h * 37.0), d = length(f); return smoothstep(0.05, 0.02, abs(d - r)) * 0.8 + smoothstep(0.06, 0.02, length(f - vec2(-0.35, 0.35) * r)) * 0.9; }
void main(){ float t = uTime, d = uWater0(vW, t); if (d < 0.0) discard; float n = texture2D(uBark, vW.xy * vec2(0.035, 0.02) + vec2(t * 0.01, t * 0.004)).a;
  vec3 c = mix(vec3(0.12, 0.70, 0.78), vec3(0.02, 0.24, 0.42), 1.0 - exp(-d * 0.16)); c += vec3(0.10, 0.22, 0.20) * smoothstep(0.55, 0.75, n) * exp(-d * 0.12);
  float a = mix(0.50, 0.90, 1.0 - exp(-d * 0.22)), b = min(1.0, bub(vW.xy, 0.9, 0.9, 1.0) + bub(vW.xy + 3.7, 1.7, 1.5, 5.0) * 0.8) * smoothstep(0.2, 1.0, d); c = mix(c, vec3(0.80, 1.0, 0.98), b * 0.8); a = max(a, b * 0.85);
  float cr = 0.16 + 0.10 * sin(vW.x * 2.1 + t * 1.4) + 0.05 * sin(vW.x * 5.3 - t * 2.0), foam = smoothstep(cr + 0.05, cr, d) + smoothstep(0.05, 0.02, abs(d - cr - 0.26 - 0.08 * sin(vW.x * 3.1 - t))) * 0.7; c = mix(c, vec3(0.97, 1.0, 0.98), min(1.0, foam)); a = max(a, min(1.0, foam));
  gl_FragColor = vec4(c, a); }`.replace('void main(){', 'uniform float uWater; float uWater0(vec3 w, float t){ return uWater + wv(w.xz, t) - w.y; }\nvoid main(){');

  const GLOW_VS = `varying vec2 vU; uniform float uTop; varying float vF; void main(){ vU = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = smoothstep(0.0, 1.0, cameraPosition.y / uTop); gl_Position = projectionMatrix * mv; }`;
  const GLOW_FS = `varying vec2 vU; varying float vF; uniform float uTime; void main(){ float r = length(vU), a = atan(vU.y, vU.x); float ray = pow(0.5 + 0.5 * sin(a * 7.0 + uTime * 0.25), 2.0) * 0.6 + pow(0.5 + 0.5 * sin(a * 11.0 - uTime * 0.17), 3.0) * 0.4;
  float g = exp(-r * r * 5.0) * 0.55 + ray * exp(-r * 2.6) * 0.62; gl_FragColor = vec4(mix(vec3(1.0, 0.80, 0.36), vec3(1.0, 0.95, 0.70), exp(-r * r * 9.0)), g * smoothstep(1.0, 0.55, r) * mix(0.95, 0.70, vF)); }`;

  // ------------------------------------------------------------------ textures
  function paletteTexture(T) { const W = 128, d = new Uint8Array(W * 8 * 4);
    ROWS.forEach((row, j) => { for (let i = 0; i < W; i++) { const c = script(row, i / (W - 1) * 1.1), k = (j * W + i) * 4; for (let q = 0; q < 3; q++) d[k + q] = Math.round(c[q] * 255); d[k + 3] = 255; } });
    const t = new T.DataTexture(d, W, 8); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; }
  // tiling bark: rg = slope, b = height, a = soft noise (also used for clouds of light, moss and water)
  function barkTexture(T) { const S = 256, R = rnd(77), G = new Float32Array(64 * 64).map(() => R()), H = new Float32Array(S * S), A = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
    const no = (x, y, p, q) => { let xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % q) + q) % q, y1 = (y0 + 1) % q, g = (a, b) => G[((b * 7 + p) % 64) * 64 + (a * 3 + q) % 64];
      return (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy; };
    const N = 5;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, w = no(u * 5, v * 4, 5, 4), U = u * N + (w - 0.5) * 1.0 + (no(u * 12, v * 10, 12, 10) - 0.5) * 0.35, id = ((Math.floor(U) % N) + N) % N, f = U - Math.floor(U);
      const V = v * 1 + id * 0.37 + (no(u * 9, v * 3, 9, 3) - 0.5) * 0.5, g = V - Math.floor(V), plate = Math.pow(Math.min(1, Math.min(f, 1 - f) * 3.4), 0.7) * Math.pow(Math.min(1, 0.25 + Math.min(g, 1 - g) * 14), 0.6);
      H[y * S + x] = plate * (0.66 + 0.34 * no(u * 42, v * 5, 42, 5)); A[y * S + x] = no(u * 4, v * 4, 4, 4) * 0.62 + no(u * 9, v * 9, 9, 9) * 0.26 + no(u * 20, v * 20, 20, 20) * 0.12; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, k = i * 4, dx = H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S], dy = H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x];
      d[k] = clamp(128 - dx * 260, 0, 255); d[k + 1] = clamp(128 - dy * 260, 0, 255); d[k + 2] = clamp(H[i], 0, 1) * 255; d[k + 3] = clamp(A[i], 0, 1) * 255; }
    const t = new T.DataTexture(d, S, S); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
  // painted atlas, 4 x 4 cells. Channels are data: r = light, g = ink line, b = accent mask
  // atlas cells: clumpA 0, clumpB 1, palm 2, vine 3, fern 4, bloom 5, cloudA 6, cloudB 7, crownA 8, crownB 9, spray 10, wing 11, grass 12, leaf 13, mush 14, clumpC 15
  function atlasTexture(T) { const Z = 256, cv = document.createElement('canvas'); cv.width = cv.height = Z * 4; const g = cv.getContext('2d'), R = rnd(4242), c = (r, k, b) => `rgb(${clamp(r * 255, 0, 255) | 0},${(k || 0) * 255 | 0},${(b || 0) * 255 | 0})`;
    const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * Z, (i >> 2) * Z, Z, Z); g.clip(); g.translate((i % 4) * Z + Z / 2, (i >> 2) * Z + Z / 2); f(); g.restore(); };
    const leaf = (x, y, a, l, w, lum, b, tip) => { g.save(); g.translate(x, y); g.rotate(a); const p = () => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, -w, l * 0.75, -w * (tip ? 0.6 : 1), l, 0); g.bezierCurveTo(l * 0.75, w * (tip ? 0.6 : 1), l * 0.25, w, 0, 0); };
      p(); g.fillStyle = c(lum, 0, b); g.fill(); g.save(); p(); g.clip(); g.fillStyle = c(lum * 0.72, 0, b); g.fillRect(0, Math.cos(a) > 0 ? 0 : -w * 2, l, w * 2); g.restore(); g.strokeStyle = c(Math.min(1, lum + 0.18), 0, b); g.lineWidth = Math.max(1, w * 0.09); g.beginPath(); g.moveTo(l * 0.05, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore(); };
    // a mass of leaves lit from the top left; leaves point outward so the edge reads as foliage
    const mass = (rx, ry, n, l0, l1, flowers) => { for (let i = 0; i < n; i++) { const k = i / n, a = R() * 6.283, rr = Math.sqrt(R()) * (1 - k * 0.28), x = Math.cos(a) * rx * rr, y = Math.sin(a) * ry * rr, l = lerp(l0, l1, R()), up = (-x / rx * 0.35 - y / ry * 0.75) * 0.5 + 0.5;
        leaf(x, y, Math.atan2(y / ry + 0.25, x / rx) + (R() - 0.5) * 1.1, l, l * 0.36, clamp(0.10 + 0.85 * up * (0.45 + 0.6 * k) + (R() - 0.5) * 0.14, 0, 1)); }
      if (flowers) for (let i = 0; i < flowers; i++) { const a = R() * 6.283, rr = Math.sqrt(R()) * 0.85, x = Math.cos(a) * rx * rr, y = Math.sin(a) * ry * rr, s = 9 + R() * 8; for (let p = 0; p < 5; p++) { const q = p / 5 * 6.283 + a; g.fillStyle = c(0.62 + 0.3 * (p % 2), 0, 1); g.beginPath(); g.ellipse(x + Math.cos(q) * s * 0.7, y + Math.sin(q) * s * 0.7, s * 0.72, s * 0.5, q, 0, 7); g.fill(); } g.fillStyle = c(1, 0, 0.35); g.beginPath(); g.arc(x, y, s * 0.36, 0, 7); g.fill(); } };
    cell(0, () => mass(88, 74, 130, 24, 40)); cell(1, () => mass(92, 58, 110, 22, 44)); cell(15, () => mass(74, 84, 150, 18, 30)); cell(5, () => mass(84, 66, 105, 24, 38, 13));
    cell(2, () => { for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.36; for (let s = 0; s < 11; s++) { const k = (s + 1) / 11, r = k * 112, dr = k * k * 26, x = Math.cos(a) * r, y = Math.sin(a) * r + 34 + dr, l = 34 * Math.sin(Math.PI * (0.15 + k * 0.8)); for (const q of [-1, 1]) leaf(x, y, a + q * 0.95, l, l * 0.2, clamp(0.25 + 0.6 * k - (q > 0 ? 0.15 : 0), 0, 1), 0, 1); } } });
    cell(3, () => { for (let v = 0; v < 4; v++) { const x0 = -66 + v * 44, L = 150 + R() * 90, ph = R() * 6; g.strokeStyle = c(0.12); g.lineWidth = 5; g.beginPath(); for (let y = 0; y <= L; y += 8) g.lineTo(x0 + Math.sin(y * 0.03 + ph) * 9, -128 + y); g.stroke(); for (let y = 10; y < L; y += 13) { const x = x0 + Math.sin(y * 0.03 + ph) * 9, s = (y / 13 | 0) % 2 ? 1 : -1, l = 25 * (1 - y / L * 0.4); leaf(x, -128 + y, s > 0 ? 0.75 : 2.4, l, l * 0.42, 0.34 + R() * 0.45); } } });
    cell(4, () => { for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1, a = -Math.PI / 2 + s * (0.12 + i * 0.15); for (let q = 0; q < 14; q++) { const k = q / 13, r = 18 + k * 100, x = Math.cos(a) * r + s * k * k * 24, y = 112 + Math.sin(a) * r * 1.35 + k * k * 34, l = 30 * Math.sin(Math.PI * (0.2 + k * 0.78)); for (const e of [-1, 1]) leaf(x, y, a + e * 1.15 + s * k * 0.4, l, l * 0.22, 0.28 + 0.5 * k - (e * s > 0 ? 0.12 : 0), 0, 1); } } });
    for (const [i, n] of [[6, 11], [7, 7]]) cell(i, () => { const B = []; for (let q = 0; q < n; q++) { const k = q / (n - 1) - 0.5; B.push([k * 170, 26 - Math.cos(k * 3) * 34 * (0.6 + R() * 0.6), 26 + Math.cos(k * 3.0) * 30 * (0.7 + R() * 0.4)]); }
      for (const [dx, dy, l, s] of [[0, 0, 0.12, 1], [-3, -5, 0.5, 0.95], [-8, -11, 0.86, 0.8], [-12, -16, 1, 0.58]]) { g.fillStyle = c(l); for (const b of B) { g.beginPath(); g.arc(b[0] + dx, b[1] + dy, b[2] * s, 0, 7); g.fill(); } } });
    cell(8, () => { for (const [x, y, r, n] of [[-46, 30, 62, 60], [48, 34, 60, 60], [0, -14, 78, 95]]) { g.save(); g.translate(x, y); mass(r, r * 0.86, n, 18, 30); g.restore(); } g.fillStyle = c(0.05); });
    cell(9, () => { for (const [x, y, r, n] of [[-60, 46, 46, 45], [60, 40, 48, 45], [-22, 6, 56, 60], [26, -32, 58, 70]]) { g.save(); g.translate(x, y); mass(r, r * 0.8, n, 16, 28); g.restore(); } });
    cell(10, () => { g.strokeStyle = c(0.08); g.lineCap = 'round'; for (const [w, a, b, d, e] of [[13, 126, 24, -20, 4], [8, 40, 14, -76, -34], [7, 10, 8, -84, 34]]) { g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + d) / 2, (b + e) / 2 - 14, d, e); g.stroke(); } for (const [x, y, r] of [[-70, -34, 44], [-74, 32, 38], [-14, -4, 40]]) { g.save(); g.translate(x, y); mass(r, r * 0.72, 40, 18, 32); g.restore(); } });
    cell(11, () => { for (const s of [-1, 1]) for (const [x, y, rx, ry, r] of [[56, -34, 62, 44, -0.5], [44, 44, 44, 36, 0.6]]) { g.save(); g.scale(s, 1); g.translate(x, y); g.rotate(r); g.fillStyle = c(0.2, 1); g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill(); g.fillStyle = c(0.75); g.beginPath(); g.ellipse(-3, 0, rx * 0.82, ry * 0.76, 0, 0, 7); g.fill(); g.fillStyle = c(1); g.beginPath(); g.ellipse(-rx * 0.25, 0, rx * 0.4, ry * 0.4, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = c(0.1, 1); g.beginPath(); g.ellipse(0, 4, 9, 48, 0, 0, 7); g.fill(); });
    cell(12, () => { for (let i = 0; i < 34; i++) { const x = (i / 33 - 0.5) * 210, h = 60 + R() * 110; leaf(x, 126, -Math.PI / 2 + x / 260 + (R() - 0.5) * 0.4, h, 11, 0.25 + R() * 0.6, 0, 1); } });
    cell(13, () => leaf(-112, 0, 0, 224, 92, 0.72));
    cell(14, () => { for (const [x, y, s] of [[-44, 40, 0.8], [42, 52, 0.66], [2, 0, 1.15]]) { g.fillStyle = c(0.85, 0, 0.0); g.beginPath(); g.ellipse(x, y + 44 * s, 13 * s, 52 * s, 0, 0, 7); g.fill(); g.fillStyle = c(0.55, 0, 1); g.beginPath(); g.ellipse(x, y, 54 * s, 44 * s, 0, Math.PI, 0); g.ellipse(x, y, 54 * s, 11 * s, 0, 0, Math.PI); g.fill(); g.fillStyle = c(1, 0, 1); g.beginPath(); g.ellipse(x - 16 * s, y - 20 * s, 20 * s, 9 * s, -0.5, 0, 7); g.fill(); } });
    const t = new T.CanvasTexture(cv); t.colorSpace = T.NoColorSpace || ''; t.premultiplyAlpha = true; t.anisotropy = 4; t.needsUpdate = true; return t; }

  // ------------------------------------------------------------------ kit: shared uniforms, materials, toy geometry
  function kit(W3) {
    if (K) return K; const T = W3.THREE, U = W3.U || {};
    K = { T, W3, top: 104, geo: {}, uTime: U.uTime || { value: 0 }, uTop: { value: 104 }, uWater: { value: -99 }, uMo: { value: REDUCED ? 0.35 : 1 }, uBurst: { value: 0 }, water: null, burstT: -1, wasAbove: false };
    K.uPal = { value: paletteTexture(T) }; K.uBark = { value: barkTexture(T) }; K.uAtlas = { value: atlasTexture(T) };
    const mat = (vs, fs, o = {}) => new T.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: Object.assign({ uTime: K.uTime, uTop: K.uTop, uWater: K.uWater, uMo: K.uMo, uPal: K.uPal, uBark: K.uBark, uAtlas: K.uAtlas, uBurst: K.uBurst }, o.u) }, o.p));
    const soft = { transparent: true, depthWrite: false }, add = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
    const toy = d => mat(TOY_VS, TOY_FS, { u: { uCol: { value: new T.Vector3(1, 1, 1) }, uS: { value: new T.Vector4() }, uX: { value: new T.Vector4() } }, p: { defines: { [d]: 1 } } });
    K.mat = { branch: toy('BRANCH'), trap: toy('TRAP'), bird: toy('BIRD'), goal: toy('GOAL'), prop: mat(PROP_VS, PROP_FS, { p: { side: T.DoubleSide } }), far: mat(PROP_VS, PROP_FS, { p: { defines: { FAR: 1 }, transparent: true } }), trunk: mat(TRUNK_VS, TRUNK_FS), card: mat(CARD_VS, CARD_FS, { p: soft }), sky: mat(SKY_VS, SKY_FS, { p: { depthTest: false, depthWrite: false } }),
      shaft: mat(SHAFT_VS, SHAFT_FS, { p: Object.assign({ side: T.DoubleSide }, add) }), mote: mat(MOTE_VS, MOTE_FS, { u: { uPx: { value: W3.renderer ? W3.renderer.getPixelRatio() : 1 } }, p: add }), flit: mat(FLIT_VS, FLIT_FS, { p: Object.assign({ side: T.DoubleSide }, soft) }),
      ring: mat(RING_VS, RING_FS, { u: { uCol: { value: new T.Vector3(1, 1, 1) }, uS: { value: new T.Vector4() } }, p: soft }), wtop: mat(WTOP_VS, WTOP_FS, { p: { transparent: true, side: T.DoubleSide } }), wfront: mat(WFRONT_VS, WFRONT_FS, { p: soft }), glow: mat(GLOW_VS, GLOW_FS, { p: soft }) };
    K.geo.quad = new T.PlaneGeometry(1, 1);
    for (const s of [-1, 1]) { K.geo['anchor' + s] = branchGeo(s, false); K.geo['trap' + s] = branchGeo(s, true); }
    K.geo.bird = birdGeo(); K.geo.goal = goalGeo(); return K;
  }

  // ------------------------------------------------------------------ toys
  // A branch is modelled with its tip at the origin and its root at (0, 0, -L). seat() shears it so the root meets the trunk.
  const LB = 4.4;
  const WOOD = [0.52, 0.33, 0.22];
  function branchGeo(s, trap) { const g = new Geo(), wob = s < 0 ? 0 : 1.3;
    const path = [[0, -0.15, -LB - 0.5], [0, 0, -LB], [s * 0.30, -0.22, -LB * 0.72], [s * 0.42, -0.42, -LB * 0.42], [s * 0.16, -0.30, -LB * 0.16], [0, -0.05, -0.08]];
    const rad = (k, a) => (0.15 + 0.23 * Math.pow(1 - k, 1.2) + 0.42 * Math.exp(-k * 13)) * (1 + 0.07 * Math.sin(a * 3 + k * 9 + wob) + 0.06 * Math.sin(k * 26));
    // brown only where it leaves the trunk: by a quarter of the way out the wood itself is the owner's colour
    const seg = 11, own = k => step(0.12, 0.34, k);
    g.tube(path, rad, { segs: seg, sides: 8, tint: 1, flex: p => p[4], col: (u, v) => { const st = 0.80 + 0.20 * Math.sin(u * 18.85 + v * 5) + 0.10 * Math.sin(v * 40); return [st, st, st].map(q => q * lerp(0.80, 1.0, v)); } });
    for (let i = 0; i < g.n; i++) { const z = -g.P[i * 3 + 2] / LB, k = own(1 - z); g.D[i * 4 + 1] = k; if (k < 1) for (let q = 0; q < 3; q++) g.C[i * 4 + q] = lerp(WOOD[q], g.C[i * 4 + q], k); }
    const leaf = (x, y, z, rz, ry, l, c, part) => { const m = M4(x, y, z, 0, ry, rz, l), f = 1 - clamp(-z / LB, 0, 1);
      g.leaf(1, s < 0 ? 1.15 : 0.86, s < 0 ? ROUND : POINT, { nu: 12, nv: 3, m, tint: 1, part, flex: f, gloss: 0.35, thick: 0.05, cup: s < 0 ? 0.24 : 0.34, col: (u, v, p) => { const mid = Math.exp(-p[1] * p[1] * 260) * 0.20, t = c * 0.86 + 0.14 * p[0] + mid; return [t, t, t]; } }); };
    // side twigs
    leaf(s * 0.55, -0.32, -2.1, s < 0 ? 2.5 : 0.65, 0, 0.72, 0.86, 0); leaf(s * 0.22, -0.55, -1.3, s < 0 ? -2.3 : -0.85, 0, 0.60, 0.74, 0); leaf(s * 0.20, 0.0, -2.9, s < 0 ? 1.9 : 1.25, 0, 0.56, 0.80, 0);
    if (!trap) {
      // the tip: a rosette you can read from far away. Left: round clover leaves. Right: a pointed star.
      const n = s < 0 ? 5 : 7, len = s < 0 ? 0.74 : 0.92; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + (s < 0 ? 0.31 : 0.22); leaf(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.02 + (i % 2) * 0.05, a, 0, len, 0.90 + 0.12 * Math.sin(a + 0.8), 1); }
      g.ell([0, 0, 0.16], [0.27, 0.27, 0.22], { seg: [12, 6], part: 1, flex: 1, tint: 0.35, gloss: 1, col: (u, v, p) => { const r = Math.hypot(p[0], p[1]) / 0.27; return r > 0.62 && r < 0.86 ? [1.0, 0.72, 0.30] : [1.22, 1.14, 0.86]; } });
    } else trapHead(g);
    return g.ink().build(); }
  function trapHead(g) { const lo = [0.30, 0.62, 0.26], hy = 0.36;
    const jaw = (part, s) => {
      // shell: outside green tinted by the owner, inside a warm red bowl
      g.surf(16, 8, (u, v) => { const inn = v > 0.5, q = inn ? (1 - v) * 2 : v * 2, a = u * 6.283, k = Math.sin(q * 1.571), r = inn ? 0.90 : 1, y = Math.cos(q * 1.571) * (inn ? 0.30 : 0.50); return [Math.cos(a) * 0.86 * k * r, hy + s * (y + 0.01), 0.16 + Math.sin(a) * 0.70 * k * r]; },
        { part, gloss: 0.5, col: (u, v, p) => { if (v > 0.5) { const d = Math.sin(p[0] * 17 + 1) * Math.sin(p[2] * 17) > 0.62; return d ? [1.0, 0.72, 0.42] : mix3([0.98, 0.22, 0.38], [1.0, 0.50, 0.52], (1 - v) * 2); } const st = Math.sin(u * 62.8) * 0.06; return mix3([lo[0] + st, lo[1] + st, lo[2]], [0.62, 0.84, 0.30], v * 2 * 0.55); } });
      for (let i = 0; i < 11; i++) { const a = -0.42 + (i + (s > 0 ? 0 : 0.5)) / 11 * 3.98, x = Math.cos(a) * 0.86, z = 0.16 + Math.sin(a) * 0.70, h = 0.27;
        g.surf(4, 3, (u, v) => { const q = u * 6.283, r = 0.085 * (1 - v) * (v > 0 ? 1 : 0); return [x * (1 + 0.05 * v) + Math.cos(q) * r, hy - s * v * h, z + 0.05 * v + Math.sin(q) * r]; }, { part, gloss: 0.6, col: [1.12, 1.10, 1.0] }); } };
    jaw(1, 1); jaw(2, -1);
    g.ell([0, 0.10, 0.22], [0.30, 0.10, 0.24], { part: 2, gloss: 1, seg: [10, 5], col: [1.0, 0.78, 0.25] });                      // nectar: the bait
    for (const [x, r] of [[-0.5, -2.75], [0.5, -0.40], [0, -1.57]]) g.leaf(0.7, 0.62, ROUND, { m: M4(x * 0.3, -0.12, 0.05, 0, 0, r), tint: 1, part: 0, flex: 1, gloss: 0.3, nu: 10, nv: 4, col: [0.86, 0.86, 0.86] }); }
  function birdGeo() { const g = new Geo(), body = [1.0, 0.42, 0.24], belly = [1.0, 0.93, 0.76], wing = [0.86, 0.22, 0.24], tip = [0.24, 0.16, 0.34];
    g.surf(16, 10, (u, v) => { const a = u * 6.283, s = Math.sin(v * Math.PI), y = Math.cos(v * Math.PI), k = 1 + 0.10 * y; return [Math.cos(a) * s * 0.55 / k, y * 0.56, Math.sin(a) * s * 0.54]; }, { gloss: 0.15, col: (u, v, p) => mix3(body, belly, step(0.12, 0.30, p[2] - p[1] * 0.42)) });
    for (const s of [-1, 1]) { g.ell([s * 0.20, 0.17, 0.43], [0.165, 0.185, 0.10], { seg: [12, 8], col: [1, 1, 1], gloss: 0.4 }); g.ell([s * 0.175, 0.165, 0.515], [0.085, 0.105, 0.05], { seg: [10, 6], col: [0.10, 0.06, 0.12], gloss: 1 }); g.ell([s * 0.38, -0.04, 0.37], [0.09, 0.06, 0.05], { seg: [8, 5], col: [1.0, 0.55, 0.50] }); }
    g.surf(12, 8, (u, v) => { const a = u * 6.283, s = Math.sin(v * Math.PI * 0.5 + (v > 0.98 ? 1.57 : 0)) * (v > 0.98 ? 0 : 1), z = 1 - v; return [Math.cos(a) * 0.20 * s, -0.01 + Math.sin(a) * 0.15 * s - z * z * 0.10, 0.44 + z * 0.52]; }, { gloss: 0.8, col: (u, v) => mix3([1.0, 0.78, 0.16], [1.0, 0.52, 0.10], step(0.7, 0.1, v)) });
    [[0, 0.62, -0.05, 0.13, 0], [0.08, 0.60, -0.14, 0.10, -0.5], [-0.08, 0.60, -0.14, 0.10, 0.5]].forEach(q => g.ell([0, 0, 0], [q[3] * 0.6, q[3] * 1.5, q[3] * 0.6], { seg: [8, 6], m: M4(q[0], q[1], q[2], -0.5, 0, q[4]), col: wing }));
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) { const k = i / 3; g.leaf(1.12 - k * 0.42, 0.44, ROUND, { m: M4(s * 0.34, 0.12 - k * 0.10, -0.02 - k * 0.07, 0, s > 0 ? 0.12 : Math.PI - 0.12, s > 0 ? -k * 0.42 : k * 0.42), part: s > 0 ? 1 : 2, nu: 10, nv: 4, thick: 0.05, cup: 0.10, col: (u, v, p) => mix3(wing, tip, step(0.62, 0.86, p[0] / (1.12 - k * 0.42))) }); }
    for (const a of [-0.42, 0, 0.42]) g.leaf(0.62, 0.34, ROUND, { m: M4(0, -0.16, -0.40, 0, Math.PI / 2, a * 0.2).multiply(M4(0, 0, 0, a, 0, 0)), part: 3, nu: 8, nv: 4, col: a ? wing : tip });
    for (const s of [-1, 1]) g.ell([s * 0.16, -0.55, 0.10], [0.07, 0.07, 0.13], { seg: [6, 4], col: [1.0, 0.62, 0.15] });
    return g.ink().build(); }
  // the goal: a giant blossom, facing the climbers
  function goalGeo() { const g = new Geo(), ring = (n, r0, len, wid, z, tilt, off, a, b, part) => { for (let i = 0; i < n; i++) { const t = (i + off) / n * 6.283, m = M4(Math.cos(t) * r0, Math.sin(t) * r0, z, 0, 0, t).multiply(M4(0, 0, 0, 0, -tilt, 0));
      g.leaf(len, wid, ROUND, { m, part: part + i * 0.37, flex: 1, gloss: 0.2, nu: 18, nv: 4, thick: 0.10, cup: 0.16, col: (u, v, p) => mix3(a, b, clamp(p[0] / len, 0, 1) - 0.25 * Math.exp(-p[1] * p[1] * 9)) }); } };
    ring(8, 0.6, 5.6, 1.9, -1.1, -0.10, 0.5, [0.18, 0.42, 0.24], [0.52, 0.80, 0.30], 1);                                          // green sepals
    ring(12, 0.7, 4.3, 1.75, -0.7, 0.14, 0, [1.0, 0.62, 0.20], [1.0, 0.46, 0.42], 2); ring(10, 0.6, 3.3, 1.55, -0.35, 0.34, 0.5, [1.0, 0.70, 0.22], [1.0, 0.72, 0.50], 3); ring(8, 0.4, 2.3, 1.25, 0.0, 0.62, 0.25, [1.0, 0.80, 0.30], [1.0, 0.95, 0.72], 4);
    g.ell([0, 0, 0.15], [1.05, 1.05, 0.55], { seg: [24, 10], gloss: 0.6, col: (u, v, p) => { const r = Math.hypot(p[0], p[1]); return Math.sin(p[0] * 13) * Math.sin(p[1] * 13) > 0.35 ? [1.0, 0.62, 0.10] : mix3([1.0, 0.97, 0.62], [1.0, 0.78, 0.20], r); } });
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, r = 1.05; g.ell([Math.cos(a) * r, Math.sin(a) * r, 0.62], [0.11, 0.11, 0.11], { seg: [6, 5], gloss: 1, col: [1.0, 0.98, 0.78] }); }
    return g.ink().build(); }

  // One mesh per toy. Its state lives in vectors that are copied into the shared material just before it is drawn.
  function toyMesh(geo, mat) { const T = K.T, m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = false; m.uCol = new T.Vector3(1, 1, 1); m.uS = new T.Vector4(); m.uX = new T.Vector4(); m.onBeforeRender = applyToy; return m; }
  function applyToy() { const u = this.material.uniforms; u.uCol.value = this.uCol; u.uS.value = this.uS; if (u.uX) u.uX.value = this.uX; this.material.uniformsNeedUpdate = true; }
  function ringMesh() { const T = K.T, m = new T.Mesh(K.geo.quad, K.mat.ring); m.uCol = new T.Vector3(1, 1, 1); m.uS = new T.Vector4(0, 0, 0, 3.6); m.onBeforeRender = applyToy; m.visible = false; m.frustumCulled = false; m.renderOrder = -2; return m; }
  function setCol(v, c) { const q = c && c.isColor ? [c.r, c.g, c.b] : rgb(c); v.set(q[0], q[1], q[2]); }

  function branchy(kind, W3, o) { kit(W3); const T = K.T, g = new T.Group(), side = o && o.side < 0 ? -1 : o && o.side > 0 ? 1 : 0, s = side || -1, body = toyMesh(K.geo[kind + s], K.mat[kind === 'trap' ? 'trap' : 'branch']); body.matrixAutoUpdate = false; g.add(body);
    const ring = ringMesh(); g.add(ring); const w = { kind, body, ring, side, col: o && o.col || null, x: 1e9, open: 1, v: 0, sq: 0, aim: 0, grab: 0, t: 0 }; body.uS.z = Math.random() * 6.28;
    g.userData = { kind, w }; paint(w, s); return g; }
  function paint(w, s) { w.s = s; w.body.geometry = K.geo[w.kind + s]; setCol(w.body.uCol, w.col || (s < 0 ? COL.left : COL.right)); w.ring.uCol.copy(w.body.uCol); }
  // put the root of the branch on the bark, wherever the game placed the tip
  function seat(g, w) { const p = g.position; if (w.x === p.x && w.z === p.z) return; w.x = p.x; w.z = p.z; const s = w.side || (p.x < 0 ? -1 : 1); if (s !== w.s) paint(w, s);
    const bx = s * clamp(Math.abs(p.x) - 2.5, 0.7, TR.r * 0.80), ri = TR.r - 0.42, bz = TR.z + Math.sqrt(ri * ri - bx * bx), dx = bx - p.x, dy = -1.55, dz = bz - p.z;
    w.body.matrix.set(1, 0, -dx / LB, 0, 0, 1, -dy / LB, 0, 0, 0, -dz / LB, 0, 0, 0, 0, 1); w.body.matrixWorldNeedsUpdate = true; }

  function poseBranch(g, w, o) { const t = +o.t || 0, dt = clamp(t - w.t, 0, 0.1); w.t = t; seat(g, w); const aim = o.aimed && !o.grabbed ? 1 : 0, k = 1 - Math.exp(-14 * dt); w.aim += (aim - w.aim) * k; w.grab += ((o.grabbed ? 1 : 0) - w.grab) * k;
    w.body.uS.x = w.aim; w.body.uS.y = w.grab;
    if (w.kind === 'anchor') { w.ring.visible = w.aim > 0.02; w.ring.uS.x = w.aim; w.ring.uS.w = 3.5 + (1 - w.aim) * 2; return; }
    // trap: springs open slowly, slams shut in about four frames and squashes on the bite
    const open = o.open === undefined ? true : !!o.open, warn = open ? clamp(+o.warn || 0, 0, 1) : 0, was = w.open, goal = open ? 1 - 0.22 * warn : 0;
    if (open) { w.v += ((goal - w.open) * 90 - w.v * 11) * dt; w.open = clamp(w.open + w.v * dt, 0, 1.15); } else { w.v = 0; w.open = Math.max(0, w.open - dt * 17); if (was > 0 && w.open === 0) w.sq = 1; }
    w.sq *= Math.exp(-9 * dt); w.body.uX.set(w.open, warn, w.sq + (open ? 0 : 0.10 * Math.max(0, Math.sin(t * 9))), open ? 0 : 1);
    const r = open ? warn : 0.32 * (1 - 0.3 * Math.sin(t * 9)), hot = r > 0.02, R = w.ring; R.visible = hot || w.aim > 0.02; R.uS.x = hot ? r : w.aim; R.uS.y = hot ? 1 : 0; R.uS.w = 4.2; if (hot) R.uCol.set(1, 0.20, 0.16); else R.uCol.copy(w.body.uCol); }

  const bird = safe(function (W3) { kit(W3); const g = new K.T.Group(), b = toyMesh(K.geo.bird, K.mat.bird); b.scale.setScalar(1.35); g.add(b); g.userData = { kind: 'bird', w: { b, yaw: 0, t: 0, ph: Math.random() * 6 } }; return g; });
  function poseBird(g, w, o) { const t = +o.t || 0, dt = clamp(t - w.t, 0, 0.1), dir = (+o.dir || 1) < 0 ? -1 : 1; w.t = t; w.yaw += (dir * 0.95 - w.yaw) * (1 - Math.exp(-9 * dt)); const f = t * 11 + w.ph, fl = Math.sin(f);
    w.b.uX.set(fl, Math.cos(f), 0, 0); w.b.rotation.set(0.12, w.yaw, -w.yaw * 0.16); w.b.position.y = -fl * 0.10; }

  const goal = safe(function (W3) { kit(W3); const T = K.T, g = new T.Group(), head = toyMesh(K.geo.goal, K.mat.goal); head.position.set(0, 0.2, -1.25); head.rotation.x = 0.16; head.scale.setScalar(0.92); g.add(head);
    const glow = new T.Mesh(K.geo.quad, K.mat.glow); glow.scale.setScalar(26); glow.position.set(0, 0.3, -3.9); glow.renderOrder = 3; g.add(glow); g.userData = { kind: 'goal', w: { head } }; return g; });
  function poseGoal(g, w, o) { const t = +o.t || 0; w.head.rotation.z = Math.sin(t * 0.35) * 0.12; w.head.scale.setScalar(0.92 + 0.02 * Math.sin(t * 2.1)); }

  const water = safe(function (W3) { kit(W3); const T = K.T, g = new T.Group(), top = new T.Mesh(new T.PlaneGeometry(130, 84, 40, 28).rotateX(-Math.PI / 2).translate(0, 0, -39), K.mat.wtop); top.renderOrder = 2; top.frustumCulled = false; g.add(top);
    const fg = new T.PlaneGeometry(80, 1, 90, 1), p = fg.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) > 0 ? 0 : -46, 3); const front = new T.Mesh(fg, K.mat.wfront); front.renderOrder = 9; front.frustumCulled = false; g.add(front);
    // leaves and a lily or two riding the swell
    const G = new Geo(), R = rnd(9), floats = []; const lf = (x, z, s, c) => { floats.push([x, z]); G.leaf(s, 0.9, ROUND, { m: M4(x, 0.10, z, -Math.PI / 2, 0, R() * 6.28), col: c, nu: 10, nv: 4, cup: 0.12 }); };
    for (let i = 0; i < 12; i++) lf((i % 2 ? 1 : -1) * (2 + R() * 9), 2 - R() * 9, 0.7 + R() * 0.6, [[0.62, 0.80, 0.30], [0.95, 0.62, 0.22], [0.42, 0.68, 0.34]][i % 3]);
    const m = new T.Mesh(G.build(), K.mat.prop); m.frustumCulled = false; g.add(m); g.userData = { kind: 'water', w: { m } }; K.water = g; return g; });
  function poseWater(g, w, o) { const t = +o.t || 0; w.m.position.set(Math.sin(t * 0.23) * 1.4, Math.sin(t * 1.5) * 0.12, Math.sin(t * 0.31) * 0.5); w.m.rotation.z = Math.sin(t * 1.1) * 0.015;
    const cam = K.W3.camera, near = !cam || cam.position.y - g.position.y < 26; for (const c of g.children) c.visible = near; }            // far below: out of view and in the haze anyway

  // ------------------------------------------------------------------ scenery
  const trunkR = (y, a) => TR.r * (1 + 0.02 * Math.sin(y * 0.31) + 0.018 * Math.sin(a * 5 + y * 0.12)) + 1.7 * Math.exp(-Math.max(0, y + 0.6) / 1.7) * (0.62 + 0.38 * Math.cos(a * 6 + 0.4));
  const onTrunk = (y, a, out = 0) => { const r = trunkR(y, a) + out; return [Math.sin(a) * r, y, TR.z + Math.cos(a) * r]; };
  function trunkChunk(y0, y1) { const T = K.T, A = 40, V = Math.max(2, Math.round((y1 - y0) / 1.5)), P = [], N = [], U = [], I = [];
    for (let j = 0; j <= V; j++) for (let i = 0; i <= A; i++) { const y = lerp(y0, y1, j / V), a = lerp(-1.95, 1.95, i / A), p = onTrunk(y, a), e = 0.02, r = trunkR(y, a), dr = (trunkR(y, a + e) - r) / e, dy = (trunkR(y + e, a) - r) / e; P.push(...p);
      const nx = Math.sin(a) * r - Math.cos(a) * dr, nz = Math.cos(a) * r + Math.sin(a) * dr, l = Math.hypot(nx, nz, dy * r); N.push(nx / l, -dy * r / l, nz / l); U.push(a * TR.r / 5.0, y / 10.5); if (i < A && j < V) { const k = j * (A + 1) + i; I.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aUv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere(); return g; }

  // props: kind goes into aC.a (0 own colour, 1 bark, 2 leaf); D = [sway, glow, blink, light]
  class Props extends Geo { tag(from, kind, sway, glow, blink, light) { for (let i = from; i < this.n; i++) { this.C[i * 4 + 3] = kind; const k = i * 4, y = this.P[i * 3 + 1], x = this.P[i * 3]; this.D[k] = typeof sway === 'function' ? sway(x, y) : sway || 0; this.D[k + 1] = glow || 0; this.D[k + 2] = blink || 0; this.D[k + 3] = typeof light === 'function' ? light(x, y) : light == null ? 0.6 : light; } return this; } }
  function mushroom(g, x, y, z, s, cap, glow, tilt) { let f = g.n; g.tube([[x, y - 0.1, z], [x + tilt * 0.2 * s, y + 0.45 * s, z], [x + tilt * 0.45 * s, y + 0.95 * s, z]], k => s * (0.17 - 0.06 * k), { segs: 4, sides: 7, col: [0.96, 0.90, 0.76] }); g.tag(f, 0, 0, glow * 0.4);
    f = g.n; const cx = x + tilt * 0.45 * s, cy = y + 0.88 * s; g.surf(14, 8, (u, v) => { const a = u * 6.283, q = v < 0.62 ? v / 0.62 : (1 - v) / 0.38, r = Math.sin(q * 1.571) * 0.62 * s, h = v < 0.62 ? Math.cos(q * 1.571) * 0.46 * s : -0.02 * s + (1 - q) * 0.10 * s; return [cx + Math.cos(a) * r, cy + h, z + Math.sin(a) * r]; }, { col: (u, v) => v > 0.62 ? [0.98, 0.88, 0.72] : cap }); g.tag(f, 0, 0, glow);
    f = g.n; for (const [a, q] of [[1.2, 0.5], [2.4, 0.75], [0.4, 0.8], [3.6, 0.55], [5.2, 0.6]]) { const r = Math.sin(q * 1.571) * 0.6 * s; g.ell([cx + Math.cos(a) * r, cy + Math.cos(q * 1.571) * 0.46 * s, z + Math.sin(a) * r], [0.09 * s, 0.05 * s, 0.09 * s], { seg: [6, 4], col: [1, 0.96, 0.84] }); } g.tag(f, 0, 0, glow); }
  function fern(g, x, y, z, s, R) { const f = g.n, n = 7; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R() * 0.4; g.leaf(s * (1 + R() * 0.3), s * 0.42, q => POINT(q) * (0.72 + 0.28 * Math.abs(Math.sin(q * 26))), { nu: 26, nv: 3, m: M4(x, y, z, 0, a, 0).multiply(M4(0, 0, 0, -Math.PI / 2 + 0.2, 0, 0)).multiply(M4(0, 0, 0, 0, -0.85, 0)), cup: 0.3, droop: 0.75, thick: 0.015, col: [1, 1, 1] }); } g.tag(f, 2, (px, py) => Math.max(0, py - y) * 0.3, 0, 0, (px, py) => clamp(0.25 + (py - y) / s * 0.7, 0, 1)); }
  function flower(g, p, a, s, c, glow) { const f = g.n, m = M4(p[0], p[1], p[2], -0.25, a, 0); for (let i = 0; i < 6; i++) g.leaf(s, s * 0.62, ROUND, { nu: 8, nv: 3, m: m.clone().multiply(M4(0, 0, 0.05, 0, 0, i / 6 * 6.283)).multiply(M4(0, 0, 0, 0, -0.45, 0)), col: (u, v, q) => mix3([1, 0.86, 0.55], c, clamp(q[0] / s * 1.6, 0, 1)) }); g.ell([0, 0, 0.12 * s], [0.2 * s, 0.2 * s, 0.16 * s], { seg: [8, 5], m, col: [1, 0.86, 0.36] }); g.tag(f, 0, 0, glow); }
  function vine(g, x, y, z, len, R) { const f = g.n, w = 0.4 + R() * 0.5, ph = R() * 6; g.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(k => [x + Math.sin(k * 5 + ph) * w * k, y - k * len, z]), k => 0.09 - 0.04 * k, { segs: 14, sides: 5, col: [0.8, 0.8, 0.8] });
    for (let k = 0.08; k < 1; k += 1.1 / len) { const s = R() < 0.5 ? 1 : -1; g.leaf(0.55, 0.62, POINT, { nu: 8, nv: 3, m: M4(x + Math.sin(k * 5 + ph) * w * k, y - k * len, z, 0, 0, s > 0 ? -0.7 : -2.4), col: [1, 1, 1] }); } g.tag(f, 2, (px, py) => (y - py) / len * 1.6, 0, 0, () => 0.25 + 0.5 * R()); }

  function propsChunk(y0, y1, R) { const g = new Props(), top = K.top, z = y => y / top; let f;
    if (y0 <= 0) floor(g, R);
    for (let y = y0 + 1.5; y < y1 && y < top - 4; y += 2.6 + R() * 2.2) { const h = z(y), a = (R() - 0.5) * 2.5, side = R();
      if (h < 0.5 && side < 0.30) { const n = 2 + (R() * 2 | 0); for (let i = 0; i < n; i++) { const yy = y + i * 0.55, aa = a + (i % 2 ? 0.07 : -0.05), s = 0.62 - i * 0.12, p = onTrunk(yy, aa, 0.02); f = g.n;                          // little shelf fungi, flat to the bark
          g.surf(12, 6, (u, v) => { const t = u * 6.283, q = Math.sin(v * Math.PI); return [Math.cos(t) * q * s, Math.cos(v * Math.PI) * s * 0.20 + (v < 0.5 ? 0.04 : 0), Math.max(-0.1, Math.sin(t) * q * s * 0.75)]; }, { m: M4(p[0], p[1], p[2], 0.1, aa, 0), col: (u, v) => v > 0.55 ? [0.98, 0.86, 0.66] : mix3([0.86, 0.50, 0.26], [1.0, 0.80, 0.50], v * 1.8) }); g.tag(f, 0, 0, 0.1); } }
      else if (h > 0.14 && h < 0.92 && side > 0.80) hollow(g, onTrunk(y, a * 0.6, -0.05), a * 0.6, 0.42 + R() * 0.16, h > 0.30, R() * 0.9 + 0.05);
      else if (h > 0.58 && h < 0.95 && side > 0.25) flower(g, onTrunk(y, a, 0.12), a, 0.55 + R() * 0.3, [[1.0, 0.36, 0.62], [1.0, 0.56, 0.32], [0.72, 0.52, 1.0]][R() * 3 | 0], 0.5); }
    // ivy winding round the bark: dark, matte and flat, so it never reads as a branch
    if (z(y1) > 0.10) { const s = R() < 0.5 ? 1 : -1, a0 = R() * 2 - 1, pts = [], ys = Math.max(y0, 4), ye = Math.min(y1, top - 2), at = y => clamp(Math.sin(a0 + (y - ys) * 0.13 * s) * 1.15, -1.3, 1.3); for (let i = 0; i <= 12; i++) { const y = lerp(ys, ye, i / 12); pts.push(onTrunk(y, at(y), 0.05)); }
      f = g.n; g.tube(pts, () => 0.11, { segs: 26, sides: 5, col: [0.7, 0.7, 0.7] }); for (let y = ys + 0.4; y < ye; y += 0.62) { const a = at(y) + (R() - 0.5) * 0.12, p = onTrunk(y, a, 0.12); g.leaf(0.55 + R() * 0.25, 0.75, POINT, { nu: 8, nv: 3, m: M4(p[0], p[1], p[2], 0, a, 0).multiply(M4(0, 0, 0, 0, 0, R() * 6.283)), col: [0.92, 0.92, 0.92] }); } g.tag(f, 2, 0, 0, 0, () => 0.10 + 0.4 * R()); }
    for (let i = 0; i < 6; i++) { const y = lerp(y0, y1, R()) + 8, h = z(y), s = i % 2 ? 1 : -1; if (h < 0.34 || h > 0.99 || R() > step(0.3, 0.6, h) + 0.25) continue; vine(g, s * (8.5 + R() * 7), y, -7 - R() * 7, 7 + R() * 7, R); }
    if (y1 >= top) crown(g, R);
    return g.n ? g.build() : null; }
  function hollow(g, p, a, s, eyes, blink) { let f = g.n; const m = M4(p[0], p[1], p[2], 0, a, 0); g.surf(16, 6, (u, v) => { const t = u * 6.283, q = Math.sin(v * Math.PI); return [Math.cos(t) * q * s * 1.25, Math.sin(t) * q * s * 1.55, Math.cos(v * Math.PI) * 0.16]; }, { m, col: [1, 1, 1] }); g.tag(f, 1, 0, 0, 0, 0.75);
    f = g.n; g.ell([0, 0, 0.10], [s * 0.92, s * 1.2, 0.12], { seg: [14, 6], m, col: [0.10, 0.06, 0.12] }); g.tag(f, 0, 0, 1);
    if (eyes) for (const q of [-1, 1]) { f = g.n; g.ell([q * s * 0.36, s * 0.1, 0.22], [s * 0.25, s * 0.28, 0.05], { seg: [10, 5], m, col: [1.0, 0.88, 0.42] }); g.tag(f, 0, 0, 1, blink); f = g.n; g.ell([q * s * 0.30, s * 0.1, 0.28], [s * 0.10, s * 0.17, 0.03], { seg: [8, 4], m, col: [0.10, 0.06, 0.12] }); g.tag(f, 0, 0, 1, blink); } }
  // soft mossy ground with a gentle roll. Its own mesh: it is so wide that it would keep the ferns and mushrooms from being culled
  function ground() { const g = new Props(); g.surf(28, 10, (u, v) => { const a = u * 6.283, r = v < 0.9 ? v / 0.9 * 95 : 95, x = Math.cos(a) * r, zz = Math.sin(a) * r - 20; return [x, v < 0.9 ? 0.30 * Math.sin(x * 0.4 + 1) * Math.sin(zz * 0.5) - 0.05 : -3, zz]; }, { col: [0.92, 0.95, 0.80] }); g.tag(0, 2, 0, 0, -1, 0.42); return g.build(); }
  function floor(g, R) { let f;
    const LEAFY = [[0.95, 0.58, 0.22], [0.98, 0.78, 0.30], [0.84, 0.36, 0.24], [0.66, 0.80, 0.36]];
    for (let i = 0; i < 70; i++) { const x = (R() - 0.5) * 26, zz = 9 - R() * 15, s = 0.28 + R() * 0.30; f = g.n; if (i % 3) { g.leaf(s, 0.75, POINT, { nu: 8, nv: 2, m: M4(x, 0.30 * Math.sin(x * 0.4 + 1) * Math.sin(zz * 0.5) + 0.05, zz, -Math.PI / 2 + (R() - 0.5) * 0.4, 0, R() * 6.28), col: LEAFY[i % 4] }); g.tag(f, 0); }
      else { const y = 0.30 * Math.sin(x * 0.4 + 1) * Math.sin(zz * 0.5); for (let q = 0; q < 5; q++) g.leaf(0.45 + R() * 0.45, 0.16, POINT, { nu: 6, nv: 2, m: M4(x + (q - 2) * 0.09, y - 0.05, zz, 0, R() * 3, Math.PI / 2 + (q - 2) * 0.24) }); g.tag(f, 2, 0.05, 0, 0, 0.55 + R() * 0.4); } }
    for (let i = 0; i < 8; i++) { const a = (i % 2 ? 1 : -1) * (0.80 + (i >> 1) * 0.30), L = 3.4 + R() * 2.4, b = onTrunk(1.6, a, -1.9), e = [Math.sin(a) * (TR.r + L), 0, TR.z + Math.cos(a) * (TR.r + L)]; if (e[2] > -0.8) { const k = (-0.8 - b[2]) / (e[2] - b[2]); e[0] = lerp(b[0], e[0], k); e[2] = -0.8; }
      f = g.n; g.tube([[b[0], 1.6, b[2]], [lerp(b[0], e[0], 0.35), 0.75, lerp(b[2], e[2], 0.35)], [lerp(b[0], e[0], 0.7) + (R() - 0.5), 0.22, lerp(b[2], e[2], 0.7)], [e[0], -0.35, e[2]]], k => 0.78 * (1 - k) + 0.14, { segs: 9, sides: 8, col: [0.95, 0.95, 0.95] }); g.tag(f, 1, 0, 0, 0, 0.45); }
    for (const [x, zz, s] of [[-6.4, -1.6, 1.5], [6.2, -1.8, 1.4], [-10.5, -5, 2.1], [10, -5.5, 2.2], [-14.5, -9, 2.4], [15, -9, 2.4], [-4.3, -2.6, 1.0]]) fern(g, x, 0, zz, s, R);
    for (const [x, zz, s, k, t] of [[-5.1, -1.2, 0.95, 0, -0.5], [-4.5, -1.9, 0.62, 0, 0.5], [-7.9, -3.4, 1.7, 0, 0.3], [5.0, -1.2, 0.9, 0, 0.5], [7.8, -3.2, 1.6, 1, -0.3], [-9.2, -4.4, 1.0, 1, -0.4], [8.9, -4.0, 0.9, 1, 0.5], [-12.6, -8, 2.6, 1, 0.2], [13, -9, 2.8, 0, -0.2]]) mushroom(g, x, 0, zz, s, k ? [0.38, 0.86, 0.84] : [0.92, 0.28, 0.24], k ? 0.55 : 0.12, t);
    for (let i = 0; i < 8; i++) { const s = 0.5 + R() * 0.9, x = (i % 2 ? 1 : -1) * (5.5 + R() * 10), zz = -2 - R() * 8; f = g.n; g.surf(9, 6, (u, v) => { const a = u * 6.283, q = Math.sin(v * Math.PI), k = 1 + 0.14 * Math.sin(a * 3 + i); return [x + Math.cos(a) * q * s * k * 1.2, Math.cos(v * Math.PI) * s * 0.7 * k, zz + Math.sin(a) * q * s]; }, { col: (u, v) => v < 0.42 ? [0.55, 0.70, 0.40] : [0.62, 0.64, 0.66] }); g.tag(f, 0, 0, 0); } }
  function crown(g, R) { const top = K.top; let f = g.n; // the trunk opens into big leaves that frame the flower
    g.ell([0, top - 0.2, TR.z], [TR.r * 1.03, 1.3, TR.r * 1.03], { seg: [26, 8], col: [1, 1, 1] }); g.tag(f, 1, 0, 0, 0, 0.9);
    for (let i = 0; i < 15; i++) { const q = i / 14 * 2 - 1, a = Math.sign(q || 1) * lerp(0.85, 2.3, Math.abs(q)), L = 5.5 + R() * 2.5, b = onTrunk(top - 1.0 - (i % 3) * 0.9, a, -0.4); f = g.n; g.leaf(L, 2.5, POINT, { nu: 18, nv: 5, m: M4(b[0], b[1], b[2], 0, a - Math.PI / 2, 0).multiply(M4(0, 0, 0, -Math.PI / 2, 0, 0)).multiply(M4(0, 0, 0, 0, -0.75 + (i % 3) * 0.35, 0)), cup: 0.2, droop: 0.55, thick: 0.05, col: (u, v, p) => { const m = 1 + 0.25 * Math.exp(-p[1] * p[1] * 30); return [m, m, m]; } }); g.tag(f, 2, 0.12, 0, 0, 0.55 + 0.3 * R()); } }

  // painted foliage. Placed along the view so a phone and a wide screen are both filled, always behind z = -8
  function cardsAt(list, y, R) { const h = y / K.top, s = R() < 0.5 ? -1 : 1, dist = 24 + Math.pow(R(), 1.2) * 62, far = (dist - 24) / 62, ang = s < 0 ? lerp(0.27, 0.95, Math.pow(R(), 1.3)) : lerp(0.16, 0.80, Math.pow(R(), 1.2)), x = s * Math.tan(ang) * dist, z = 15 - dist, dark = h > 0.60 && h < 0.955;
    const pick = a => a[R() * a.length | 0], acc = pick([[1.0, 0.42, 0.66], [1.0, 0.62, 0.32], [0.74, 0.56, 1.0], [1.0, 0.86, 0.42]]);
    if (Math.abs(x) - 4 < 6 && z > -20) return; const size = (dark ? 9 : 6.5) * (0.75 + R() * 0.6) * (1 + far * 1.1);
    const cell = dark ? pick([0, 1, 15, 5, 0, 15, 2]) : h < 0.18 ? pick([0, 1, 10, 2]) : h < 0.42 ? pick([10, 1, 10, 0, 5]) : pick([0, 15, 5, 1, 10]);
    list.push([x, y, z, size, cell, cell === 10 && s > 0 ? 0 : (R() - 0.5) * 0.5, cell === 10 ? (s > 0 ? 1.2 : -1.2) : (R() < 0.5 ? 1 : -1) * (1 + R() * 0.25), 1, acc[0], acc[1], acc[2], 0.72 + R() * 0.38]); }
  function cardsChunk(y0, y1, R) { const list = [], top = K.top, vol = (y1 - y0) / CH;
    for (let i = 0; i < 190 * vol; i++) { const y = lerp(y0, y1, R()), h = y / top, keep = h < 0.04 ? 0 : h < 0.2 ? 0.18 : h < 0.45 ? 0.14 : h < 0.58 ? 0.22 : h < 0.68 ? 0.7 : h < 0.93 ? 1 : h < 0.965 ? 0.8 : 0; if (R() < keep) cardsAt(list, y, R); }
    if (y0 <= 0) for (let i = 0; i < 34; i++) { const z = -9 - R() * 55, s = R() < 0.5 ? -1 : 1, x = s * (5.5 + R() * (16 - z * 0.7)); const q = R(), c = q < 0.45 ? 12 : q < 0.85 ? 4 : 14, sz = (c === 12 ? 4 : 5.5) * (1 - z * 0.012); list.push([x, sz * 0.42, z, sz, c, 0, R() < 0.5 ? 1 : -1, 0.6, 0.92, 0.36, 0.30, 0.8 + R() * 0.3]); }
    return cardMesh(list); }
  // seen from the top: a sea of treetops under open sky with clouds. From below, the same crowns close the roof.
  function skyline(R) { const list = [], top = K.top;
    for (let i = 0; i < 150; i++) { const d = 30 + Math.pow(R(), 0.8) * 150, a = (R() - 0.5) * 2.1 - 0.12; const x = Math.sin(a) * d, z = 15 - Math.cos(a) * d; if (Math.abs(x) < 10 && z > -26) continue; const s = 13 + R() * 9 + d * 0.05; list.push([x, top - 2.6 - s * 0.30 - R() * 2.4, z, s, R() < 0.5 ? 8 : 9, 0, R() < 0.5 ? 1 : -1, 0.4, 1, 0.6, 0.4, 0.82 + R() * 0.35]); }
    for (let i = 0; i < 17; i++) { const d = 110 + R() * 70, a = [-0.40, -0.26, -0.44, 0.10, -0.31][i] ?? (R() - 0.5) * 2.2 - 0.12, el = [0.60, 0.11, 0.24, 0.52, 0.84][i] ?? (i < 9 ? 0.02 + R() * 0.10 : 0.16 + R() * 0.62); list.push([Math.sin(a) * d, top + el * d, 15 - Math.cos(a) * d, 26 + R() * 26, 6 + (i & 1), 0, (R() < 0.5 ? 1 : -1) * 1.35, 0, 1, 1, 1, 1]); }
    return cardMesh(list); }
  function cardMesh(list) { if (!list.length) return null; const T = K.T; list.sort((a, b) => a[2] - b[2]); const n = list.length, g = new T.InstancedBufferGeometry(), q = K.geo.quad; g.setIndex(q.index); g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = n;
    const F = [new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 4)], box = new T.Box3(), v = new T.Vector3(); list.forEach((c, i) => { for (let k = 0; k < 12; k++) F[k >> 2][i * 4 + (k & 3)] = c[k]; box.expandByPoint(v.set(c[0] - c[3], c[1] - c[3], c[2])); box.expandByPoint(v.set(c[0] + c[3], c[1] + c[3], c[2])); });
    ['iP', 'iQ', 'iT'].forEach((k, i) => g.setAttribute(k, new T.InstancedBufferAttribute(F[i], 4))); g.boundingSphere = box.getBoundingSphere(new T.Sphere()); return new T.Mesh(g, K.mat.card); }

  function farTrunks(R) { const T = K.T, g = new Props(), top = K.top; g.surf(8, 9, (u, v) => { const y = Math.pow(clamp((v - 1 / 9) * 9 / 7, 0, 1), 1.7), r = v <= 0 || v >= 1 ? 0 : 0.42 - 0.12 * v + 0.4 * Math.exp(-y * 45); return [Math.cos(u * 6.283) * r, y, Math.sin(u * 6.283) * r]; }, { col: [1, 1, 1] }); g.tag(0, 1, 0, 0, 0, 0.42);
    const L = []; for (const [n, d0, d1, w0, w1] of [[9, 34, 50, 3.4, 5.5], [18, 55, 105, 5, 9]]) for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, d = lerp(d1, d0, (i + R()) / n), a = s < 0 ? lerp(0.30, 0.92, R()) : lerp(0.14, 0.75, R()); L.push([s * Math.tan(a) * d, 15 - d, lerp(w0, w1, R()), R()]); }
    const im = new T.InstancedMesh(g.build(), K.mat.far, L.length); L.forEach((p, i) => im.setMatrixAt(i, M4(p[0], -1, p[1], 0, p[3] * 6, (p[3] - 0.5) * 0.04, p[2], top * 0.88, p[2]))); im.frustumCulled = false; return im; }
  function instanced(base, attrs, mat, order) { const T = K.T, g = new T.InstancedBufferGeometry(); g.setIndex(base.index); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); for (const k in attrs) g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(attrs[k]), 4)); g.instanceCount = attrs.iP.length / 4; const m = new T.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; return m; }

  const build = safe(function (W3, o) { kit(W3); const T = K.T, g = new T.Group(), top = K.top = clamp(+(o && o.top) || 104, 40, 600), R = rnd(2024); K.uTop.value = top; K.burstT = -1; K.wasAbove = false; K.uBurst.value = 0;
    const add = (m, order) => { if (m) { if (order != null) m.renderOrder = order; g.add(m); } return m; };
    const sky = add(new T.Mesh(new T.PlaneGeometry(2, 2), K.mat.sky), -90); sky.frustumCulled = false;
    if (W3.scene) for (const c of W3.scene.children) if (c.renderOrder === -100) c.visible = false;                                 // the engine's own sky sits fully behind this one: don't pay for it twice
    add(farTrunks(R), -50); add(new T.Mesh(ground(), K.mat.prop)); add(skyline(R), -40);
    for (let y = -1; y < top + 0.5; y += CH) { const y1 = Math.min(y + CH, top + 0.6), last = y1 >= top; add(new T.Mesh(trunkChunk(y, y1), K.mat.trunk)); const p = propsChunk(Math.max(0, y), last ? top : y1, R); if (p) add(new T.Mesh(p, K.mat.prop)); add(cardsChunk(Math.max(0, y), y1, R), -30); if (last) break; }
    // light shafts
    const sp = [], sq = []; for (let i = 0; i < Math.round(top / 6.5); i++) { const s = i % 2 ? 1 : -1, y = 8 + (i + R()) * 6.5; if (y > top - 2) break; sp.push(s * (3 + R() * 11) - 2, y, -3.5 - R() * 16, 20 + R() * 12); sq.push(2 + R() * 3.5, -0.42 - R() * 0.10, 0.07 + R() * 0.06, 0); } add(instanced(K.geo.quad, { iP: sp, iQ: sq }, K.mat.shaft, 4));
    // pollen everywhere, fireflies in the dark canopy
    const n = Math.round(top * 3.2), P = new Float32Array(n * 3), S = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const fire = i % 4 === 0; P[i * 3] = (R() - 0.5) * 34; P[i * 3 + 1] = fire ? top * lerp(0.60, 0.93, R()) : R() * (top + 8); P[i * 3 + 2] = -R() * 13 + (fire ? -1.5 : 1.5); S[i * 2] = R(); S[i * 2 + 1] = fire ? 1 : 0; }
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(P, 3)); pg.setAttribute('aS', new T.BufferAttribute(S, 2)); const pts = add(new T.Points(pg, K.mat.mote), 6); pts.frustumCulled = false;
    // butterflies, petals from the flower, and the leaves of the canopy burst
    const fp = [], ft = [], WC = [[1.0, 0.62, 0.24], [0.42, 0.78, 1.0], [1.0, 0.84, 0.36], [1.0, 0.56, 0.70]], PC = [[1.0, 0.66, 0.50], [1.0, 0.82, 0.44], [1.0, 0.93, 0.76]], LC = [[0.56, 0.82, 0.30], [0.30, 0.66, 0.36], [0.80, 0.90, 0.36]];
    const nb = Math.round(top / 9); for (let i = 0; i < nb; i++) { fp.push((i % 2 ? 1 : -1) * (6.6 + R() * 2.6), top * lerp(0.03, 0.60, (i + R()) / nb), -2.6 - R() * 2, R()); ft.push(...WC[i % 4], 0); }
    for (let i = 0; i < 26; i++) { fp.push((R() - 0.5) * 22, R() * 34, -1.6 - R() * 7, R()); ft.push(...PC[i % 3], 1); } for (let i = 0; i < 46; i++) { fp.push((R() - 0.5) * 5, top * 0.945 + 3, -2 + R() * 2.4, R()); ft.push(...LC[i % 3], 2); }
    const wing = K.geo.wing || (K.geo.wing = (() => { const q = new T.PlaneGeometry(1, 1, 2, 1), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (3 + 0.01 + u.getX(i) * 0.98) / 4, (1 + 0.01 + u.getY(i) * 0.98) / 4); return q; })()); add(instanced(wing, { iP: fp, iT: ft }, K.mat.flit, 5));
    prewarm(W3, g); return g; });
  // compile every toy shader and upload its geometry now, so the first trap or bird of a round costs nothing
  function prewarm(W3, g) { try { if (!W3.renderer || !W3.camera) return; const t = [branchy('anchor', W3, { side: -1 }), branchy('anchor', W3, { side: 1 }), branchy('trap', W3, { side: -1 }), bird(W3), goal(W3), water(W3)]; const s = new K.T.Group(); s.add(g); t.forEach(q => { s.add(q); q.traverse(m => { m.visible = true; }); }); 
    // the scene is passed as well because its lights are part of the shader key: without it everything here would be compiled a second time during play
    try { W3.renderer.compile(s, W3.camera, W3.scene); } finally { s.remove(g); K.water = null; } } catch (e) { /* compiled on first use instead */ } }

  // ------------------------------------------------------------------ per frame
  const POSE = { anchor: poseBranch, trap: poseBranch, bird: poseBird, goal: poseGoal, water: poseWater }, NONE = {};
  const pose = safe(function (g, kind, o) { const u = g && g.userData, f = u && POSE[u.kind]; if (f && u.w) f(g, u.w, o || NONE); });
  const update = safe(function (t, camY, o) { if (!K) return; K.uWater.value = K.water && K.water.parent ? K.water.position.y : o && o.water != null ? +o.water : -99;
    const cam = K.W3.camera, y = cam ? cam.position.y : +camY || 0, above = y > K.top * 0.945 - 1; if (above && !K.wasAbove) K.burstT = K.uTime.value; if (y < K.top * 0.9) K.burstT = -1; K.wasAbove = above;      // breaking through the roof throws leaves once
    K.uBurst.value = K.burstT < 0 ? 0 : clamp((K.uTime.value - K.burstT) / 1.9, 0, 1); });

  return { build, anchor: safe((W3, o) => branchy('anchor', W3, o)), trap: safe((W3, o) => branchy('trap', W3, o)), bird, goal, water, pose, update, branchy: true, script: SCRIPT };
})();
