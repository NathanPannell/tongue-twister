// ---- PACK: world3d (three.js world behind the 2D canvas: jelly / clay / glass / candy / toon+ink / ghost materials, diorama + follow cams, squash, splat, shatter, blob shadows, tilt-shift) ----
// The 2D canvas stays on top for HUD, title, modes and the share card; the world renders into a WebGL canvas behind it.
// three.js r186.1 (MIT) loads from jsDelivr as one ES module (~156 KB brotli). Everything else is generated in code.
// Reference + screenshots: packs/art/README-3d.md · gallery: packs/art/gallery3d.html · agent: .claude/agents/vbl-3d-artist.md
//   W3.go(() => { W3.look('clay'); hero = W3.body(W3.mat.jelly(W3.pal.p1), { face: true }); W3.cam.diorama({ size: 12 }); })
//   GAME.draw(){ if(!W3.ok) return drawFallback2D(); hero.position.set(p.x, p.y, p.z); W3.cam.target(p.x, 0, p.z); }
//   jump: W3.jump(hero) · land: W3.land(hero, 1) · hit: W3.hit(hero, dx, dz) · death: W3.splat(x, y, z, col, { as: 'jelly' })
// World units: 1 = one character. Ground is y = 0. Light comes from the top left of the SCREEN (view space), like the 2D pack.
const W3 = (() => {
  const URL3 = new URL('../vendor/three.module.min.js', document.currentScript.src).href;   // vendored, so the game runs offline and under any path
  const api = { ok: false, failed: false, THREE: null, pal: {}, stats: { ms: 0, calls: 0, tris: 0, dpr: 1, fps: 0 } };
  let T, R, scene, cam, persp, ortho, post = null, sky, G, t0 = performance.now(), last = t0, loadingT = 0;
  const bodies = new Set(), waiters = [];
  const hexv = h => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const V3 = h => new T.Vector3(...hexv(h));
  const C3 = h => new T.Color(...hexv(h));            // ColorManagement is off: hex in = pixels out, same as the 2D canvas
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const now = () => (performance.now() - t0) / 1000;

  // ---------- canvas behind the 2D canvas ----------
  const c3 = document.createElement('canvas'); c3.id = 'c3';
  c3.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;z-index:0;display:block;pointer-events:none';
  cv.parentNode.insertBefore(c3, cv); cv.style.position = 'relative'; cv.style.zIndex = '1';
  const PHONE_DPR = 1.5; let dprCap = PHONE_DPR;
  const dprNow = () => Math.min(devicePixelRatio || 1, dprCap);

  // ---------- GLSL shared by every material ----------
  const NOISE = `
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.55 + n3(p * 2.03 + 7.1) * 0.3 + n3(p * 4.1 + 3.3) * 0.15; }`;
  const VHEAD = `
uniform float uTime, uBoil, uFogN, uFogF; uniform vec3 uFocus;
varying vec3 vN, vV, vW, vP, vIC; varying float vFog, vSeed;
${NOISE}`;
  // body: GLSL that may change p (object position) and n (object normal); seed = per-instance or per-mesh number
  const vert = (body = '', head = '') => VHEAD + head + `
uniform float uSeed;
void main(){
  vec3 p = position, n = normal; float seed = uSeed;
  #ifdef USE_INSTANCING
  seed += dot(instanceMatrix[3].xyz, vec3(1.7, 3.1, 5.3));
  #endif
  vSeed = seed; vP = position;
  ${body}
  vec4 w = vec4(p, 1.0); vec3 wn = n;
  #ifdef USE_INSTANCING
  w = instanceMatrix * w; wn = mat3(instanceMatrix) * wn;
  #endif
  w = modelMatrix * w; vW = w.xyz;
  vec4 mv = viewMatrix * w; gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * wn); vV = -mv.xyz;
  vFog = smoothstep(uFogN, uFogF, length(w.xz - uFocus.xz)) + smoothstep(-0.6, -3.0, w.y);
  vIC = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
  vIC = instanceColor;
  #endif
}`;
  const FHEAD = `
uniform float uTime, uBoil; uniform vec3 uFogCol; uniform sampler2D uMatcap;
varying vec3 vN, vV, vW, vP, vIC; varying float vFog, vSeed;
const vec3 PLUM = vec3(0.18, 0.094, 0.196), CREAM = vec3(1.0, 0.965, 0.886);
const vec3 LIT = vec3(-0.5, 0.72, 0.48);
${NOISE}
vec3 fogit(vec3 c){ return mix(c, uFogCol, clamp(vFog, 0.0, 1.0)); }
// bump from a scalar height field without tangents (screen-space derivatives)
vec3 bump(vec3 n, float h, float k){ vec3 sp = -vV, sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)) * k; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * n - g); }
// painted matcap: r = diffuse (light top-left, ground occlusion), g = specular, b = cool bounce rim
vec3 mc(vec3 n){ return texture2D(uMatcap, n.xy * 0.49 + 0.5).rgb; }
vec3 shade(vec3 base, vec3 m, float spec, float rim){
  vec3 sh = mix(base, PLUM, 0.55) * 0.92, li = mix(base, CREAM, 0.1);
  return mix(sh, li, m.r) + m.g * spec * CREAM + m.b * rim * mix(base, vec3(0.75, 0.85, 1.0), 0.6); }`;

  // ---------- generated textures ----------
  const cnv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tex = (c, rep) => { const x = new T.CanvasTexture(c); x.colorSpace = T.NoColorSpace; if (rep) { x.wrapS = x.wrapT = T.RepeatWrapping; } x.needsUpdate = true; return x; };
  // matcap: per-pixel sphere, soft brushy terminator so it reads hand-lit, not CG
  function matcap({ size = 128, wrap = 0.35, spec = 0.6, specPow = 40, specSize = 1, rim = 0.5, ao = 0.5, bands = 0, seed = 1 } = {}) {
    const c = cnv(size), g = c.getContext('2d'), im = g.createImageData(size, size), d = im.data;
    const L = [-0.5, 0.72, 0.48], ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    const H = [L[0], L[1], L[2] + 1], hl = Math.hypot(...H); H[0] /= hl; H[1] /= hl; H[2] /= hl;
    let s = seed * 9301 + 49297; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const strokes = Array.from({ length: 14 }, () => [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 0.5 + 0.2, rnd() * 0.08]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size * 2 - 1, ny = -((y + 0.5) / size * 2 - 1), r2 = nx * nx + ny * ny;
      const i = (y * size + x) * 4;
      const k = Math.min(r2, 0.999), nz = Math.sqrt(1 - k), sc = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
      const n = [nx * sc, ny * sc, nz];
      let dif = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2] + wrap) / (1 + wrap);
      for (const [sx, sy, sr, sa] of strokes) { const dd = Math.hypot(nx - sx, ny - sy); if (dd < sr) dif += sa * (1 - dd / sr) * (rnd() < 0.5 ? 1 : -1) * 0.6; }
      dif = clamp(dif, 0, 1); if (bands) dif = Math.floor(dif * bands + 0.5) / bands;
      dif *= 1 - ao * clamp(-ny - 0.35, 0, 1) * 0.9;                       // ground occlusion at the bottom
      const nh = Math.max(0, n[0] * H[0] + n[1] * H[1] + n[2] * H[2]);
      let sp = Math.pow(nh, specPow / specSize) * spec;
      sp += Math.pow(Math.max(0, n[0] * 0.55 - n[1] * 0.45 + n[2] * 0.4), specPow * 1.5) * spec * 0.25;   // small bounce glint
      const rm = Math.pow(1 - nz, 2.2) * clamp(0.4 + n[0] * 0.6 - n[1] * 0.3, 0, 1) * rim;
      d[i] = dif * 255; d[i + 1] = clamp(sp, 0, 1) * 255; d[i + 2] = clamp(rm, 0, 1) * 255; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); return tex(c);
  }
  function radial(size, stops) { const c = cnv(size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) gr.addColorStop(o, col); g.fillStyle = gr; g.fillRect(0, 0, size, size); return tex(c); }
  function splatTex() {                                   // goo splat: blob + droplets + drips, white on transparent (tinted per instance)
    const S = 256, c = cnv(S), g = c.getContext('2d'); g.fillStyle = '#fff'; g.translate(S / 2, S / 2);
    g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = S * (0.2 + 0.06 * Math.sin(a * 5 + 1) + 0.04 * Math.sin(a * 9)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill();
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = S * (0.25 + (i % 5) * 0.045), s = S * (0.012 + (i % 3) * 0.016); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, s, 0, 7); g.fill();
      if (i % 3 === 0) { g.lineWidth = s * 1.2; g.beginPath(); g.moveTo(Math.cos(a) * S * 0.18, Math.sin(a) * S * 0.18); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke(); } }
    return tex(c);
  }
  function tagTex(str, col) {
    const c = cnv(256, 64), g = c.getContext('2d'); g.font = '800 34px system-ui,Segoe UI,sans-serif'; const w = Math.min(240, g.measureText(str).width + 28);
    g.fillStyle = 'rgba(46,24,50,.82)'; g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 10, w, 44, 22) : g.rect(128 - w / 2, 10, w, 44); g.fill();
    g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, 128, 33, 220); return tex(c);
  }
  // gradient cubemap for glass: sky on top, a bright softbox, warm ground below (replace with W3.captureEnv() for the real scene)
  function gradientCube(top, hor, ground) {
    const S = 64, faces = [];
    for (let f = 0; f < 6; f++) { const c = cnv(S), g = c.getContext('2d');
      if (f === 2) { g.fillStyle = top; g.fillRect(0, 0, S, S); g.fillStyle = '#fff8ea'; g.fillRect(S * 0.2, S * 0.3, S * 0.35, S * 0.25); }
      else if (f === 3) { g.fillStyle = ground; g.fillRect(0, 0, S, S); }
      else { const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.3, top); gr.addColorStop(0.47, hor); gr.addColorStop(0.5, '#3a2030'); gr.addColorStop(0.56, ground); gr.addColorStop(1, ground); g.fillStyle = gr; g.fillRect(0, 0, S, S);
        if (f === 1 || f === 4) { g.fillStyle = 'rgba(255,250,235,.95)'; g.fillRect(S * 0.15, S * 0.12, S * 0.22, S * 0.3); g.fillRect(S * 0.42, S * 0.12, S * 0.22, S * 0.3); } }
      faces.push(c); }
    const t = new T.CubeTexture(faces); t.colorSpace = T.NoColorSpace; t.needsUpdate = true; return t;
  }

  // ---------- materials ----------
  const MC = {};                                    // shared matcaps (built once)
  const mk = (o) => {
    const m = new T.ShaderMaterial({ uniforms: { ...G, uSeed: { value: Math.random() * 10 }, ...o.u }, vertexShader: o.vs, fragmentShader: o.fs,
      transparent: !!o.transparent, depthWrite: o.depthWrite !== false, side: o.side || T.FrontSide, blending: o.blending || T.NormalBlending });
    m.userData.kind = o.kind; return m;
  };
  const col3 = (col) => ({ value: V3(col) });
  const MAT = {};
  // JELLY: impact ripples in the vertex shader, fresnel rim, fake subsurface glow on the shadow side, softbox + sharp speculars, optional face
  MAT.jelly = (col = api.pal.p1, o = {}) => mk({ kind: 'jelly', transparent: true, u: { uCol: col3(col), uHitP: { value: new T.Vector3(0, -1, 0) }, uHitT: { value: -9 }, uHitA: { value: 0 },
      uJig: { value: o.jiggle ?? 1 }, uFace: { value: o.face ? 1 : 0 }, uAlpha: { value: o.alpha ?? 0.8 }, uMatcap: { value: MC.gloss } },
    vs: vert(`
      float age = uTime - uHitT, d = distance(p, uHitP);
      float wv = uHitA * exp(-age * 3.2) * sin(age * 17.0 - d * 7.0) * exp(-d * 0.6) * step(0.0, age);
      float jig = uJig * 0.018 * sin(uTime * 5.3 + p.y * 4.0 + seed) * smoothstep(0.0, 0.6, p.y);
      p += n * (wv * 0.16 + jig); vH = wv;`, 'uniform vec3 uHitP; uniform float uHitT, uHitA, uJig; varying float vH;'),
    fs: FHEAD + `uniform vec3 uCol; uniform float uFace, uAlpha; varying float vH;
      void main(){
        vec3 v = normalize(vV), n = normalize(vN); n = bump(n, vH, 0.7);
        float ndv = clamp(dot(n, v), 0.0, 1.0), fr = pow(1.0 - ndv, 2.2);
        vec3 base = uCol * vIC, L = normalize(LIT);
        vec3 deep = mix(base, PLUM, 0.35) * 0.85, edge = mix(base, CREAM, 0.38);
        vec3 c = mix(deep, edge, fr);
        float sss = pow(clamp(dot(-n, L) * 0.6 + 0.5, 0.0, 1.0), 2.2) * (1.0 - fr * 0.6);   // light leaking through to the far side
        c += base * sss * 0.55 + base * smoothstep(0.25, -0.05, vP.y) * 0.25;
        vec3 r = reflect(-v, n);
        float box = smoothstep(0.08, 0.0, abs(r.x + 0.32) - 0.16) * smoothstep(0.06, 0.0, abs(r.y - 0.52) - 0.12);  // softbox window
        float sp = pow(max(dot(n, normalize(L + v)), 0.0), 140.0);
        c += CREAM * (box * 0.65 + sp * 1.2) + mc(n).g * 0.15;
        float a = mix(uAlpha, 0.97, fr) + box * 0.2;
        if (uFace > 0.5 && vP.z > 0.2) {                 // two bead eyes inside the jelly
          vec2 e = vec2(abs(vP.x) - 0.17, vP.y - 0.62); float ed = length(e);
          float eye = smoothstep(0.085, 0.07, ed), gl = smoothstep(0.03, 0.018, length(e - vec2(-0.03 * sign(vP.x) - 0.02, 0.035)));
          c = mix(c, PLUM * 0.6, eye * 0.92); c = mix(c, CREAM, gl * eye); a = max(a, eye);
        }
        gl_FragColor = vec4(fogit(c), a);
      }` });
  // CLAY: painted matte matcap, thumbprint ridges + lumps as bump, specks, stop-motion vertex re-jitter at uBoil fps
  MAT.clay = (col = api.pal.p2, o = {}) => mk({ kind: 'clay', u: { uCol: col3(col), uLump: { value: o.lump ?? 0.05 }, uJit: { value: o.boil ?? 0.025 }, uPrint: { value: o.prints ?? 1 },
      uStrata: { value: o.strata || 0 }, uScale: { value: o.scale || 1 }, uMatcap: { value: MC.clay } },
    vs: vert(`
      float f = uBoil;
      p += n * ((n3(position * 1.6 / uScale + seed) - 0.5) * uLump + (n3(position * 2.4 / uScale + f * 1.37 + seed) - 0.5) * uJit);`, 'uniform float uLump, uJit, uScale;'),
    fs: FHEAD + `uniform vec3 uCol; uniform float uPrint, uStrata, uScale, uJit;
      void main(){
        vec3 q = vP / uScale + vSeed + uBoil * 0.013 * step(0.0001, uJit);
        float h = n3(q * 2.2) * 0.22 + n3(q * 5.5 + 3.0) * 0.035;
        for (int i = 0; i < 3; i++) {                   // thumbprints: warped concentric ridges in a few spots
          vec3 cpos = vec3(h31(vec3(vSeed, float(i), 1.0)), h31(vec3(float(i), vSeed, 2.0)), h31(vec3(2.0, float(i), vSeed))) - 0.5;
          float r = distance(q * 1.2, cpos * 1.6 + 0.4 * vec3(float(i) - 1.0)); float w = n3(q * 9.0) * 0.6;
          h += uPrint * sin((r + w * 0.04) * 70.0) * 0.022 * smoothstep(0.3, 0.06, r);
        }
        vec3 n = bump(normalize(vN), h, 0.6), m = mc(n);
        vec3 base = uCol * vIC * (0.93 + n3(q * 2.2) * 0.14);
        if (uStrata > 0.0) base *= 0.86 + 0.14 * step(0.5, fract(vP.y * uStrata + n3(q * 4.0) * 0.4));
        vec3 c = shade(base, m, 0.32, 0.45);
        c *= 1.0 - step(0.985, h31(floor(vP * 38.0) + vSeed)) * 0.22;     // sparse dust specks (fixed size, whatever uScale)
        gl_FragColor = vec4(fogit(c), 1.0);
      }` });
  // GLASS / CANDY: refraction + reflection of a cubemap with per-channel IOR, thick dark band, fresnel edge, softbox spec.
  // candy: true = saturated hard candy with a swirl that sits INSIDE (parallax through the refraction vector)
  MAT.glass = (col = api.pal.accent, o = {}) => mk({ kind: 'glass', transparent: true, u: { uCol: col3(col), uEnv: { value: api.env }, uCandy: { value: o.candy ? 1 : 0 },
      uFlat: { value: o.flat ? 1 : 0 }, uMatcap: { value: MC.gloss } },
    vs: vert('', ''),
    fs: FHEAD + `uniform vec3 uCol; uniform samplerCube uEnv; uniform float uCandy, uFlat;
      void main(){
        vec3 n = normalize(vN); if (uFlat > 0.5) n = normalize(cross(dFdx(-vV), dFdy(-vV)));
        vec3 v = normalize(vV), wn = normalize((vec4(n, 0.0) * viewMatrix).xyz), I = normalize(vW - cameraPosition);
        float ndv = clamp(dot(n, v), 0.0, 1.0), fr = 0.06 + 0.94 * pow(1.0 - ndv, 3.0);
        vec3 tint = uCol * vIC;
        vec3 rf = vec3(textureCube(uEnv, refract(I, wn, 0.66)).r, textureCube(uEnv, refract(I, wn, 0.70)).g, textureCube(uEnv, refract(I, wn, 0.74)).b);
        float lum = dot(rf, vec3(0.3, 0.59, 0.11));
        vec3 body = mix(tint * (0.45 + 0.75 * lum), mix(tint, CREAM, 0.6), pow(lum, 3.0) * 0.8) + rf * 0.1;
        if (uFlat > 0.5) body *= 0.7 + 0.65 * h31(floor(n * 6.0 + 0.5));      // per-facet glints that flicker as the gem turns
        if (uCandy > 0.5) {
          vec3 q = vP + refract(I, wn, 0.7) * 0.2; float sf = fract(atan(q.z, q.x) / 6.2832 * 4.0 + q.y * 2.2 + uTime * 0.05);
          float sw = smoothstep(0.08, 0.04, abs(sf - 0.5) - 0.12);
          body = mix(tint * (0.6 + lum * 0.5), mix(tint, CREAM, 0.85), sw * 0.9 * smoothstep(0.05, 0.35, ndv));
        }
        vec3 rl = textureCube(uEnv, reflect(I, wn)).rgb;
        vec3 c = mix(body, rl * mix(vec3(1.0), tint, 0.3) + 0.1, fr * 0.75);
        c *= 1.0 - 0.55 * smoothstep(0.12, 0.3, 1.0 - ndv) * smoothstep(0.62, 0.42, 1.0 - ndv);   // thick dark band before the rim
        vec3 L = normalize(LIT), r = reflect(-v, n);
        float box = smoothstep(0.06, 0.0, abs(r.x + 0.3) - 0.14) * smoothstep(0.05, 0.0, abs(r.y - 0.5) - 0.1);
        c += CREAM * (box * 0.9 + pow(max(dot(n, normalize(L + v)), 0.0), uFlat > 0.5 ? 24.0 : 220.0) * (uFlat > 0.5 ? 0.6 : 1.5));
        gl_FragColor = vec4(fogit(c), mix(uCandy > 0.5 ? 0.92 : 0.7, 1.0, fr) );
      }` });
  MAT.candy = (col, o = {}) => MAT.glass(col, { ...o, candy: true });
  // TOON: 3 painted bands with a plum-shifted shadow, diagonal ink hatching in the shadow band, one hard glint
  MAT.toon = (col = api.pal.p1, o = {}) => mk({ kind: 'toon', u: { uCol: col3(col), uHatch: { value: o.hatch ?? 1 }, uInk: col3(o.ink || api.pal.ink), uMatcap: { value: MC.soft } },
    vs: vert(''),
    fs: FHEAD + `uniform vec3 uCol, uInk; uniform float uHatch;
      void main(){
        vec3 n = normalize(vN), m = mc(n); float d = m.r;
        vec3 base = uCol * vIC, c = mix(mix(base, PLUM, 0.5), base, smoothstep(0.30, 0.33, d));
        c = mix(c, mix(base, CREAM, 0.16), smoothstep(0.70, 0.73, d));
        float hl = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 7.0));
        c = mix(c, uInk, uHatch * hl * (1.0 - smoothstep(0.2, 0.32, d)) * 0.55);
        c = mix(c, CREAM, step(0.55, m.g));
        gl_FragColor = vec4(fogit(c), 1.0);
      }` });
  // INK OUTLINE: inverted hull, offset in clip space so the line is the same width in px at any distance; boils with the clay clock
  MAT.ink = (o = {}) => mk({ kind: 'ink', side: T.BackSide, u: { uInk: col3(o.col || api.pal.ink), uW: { value: o.width || 3 }, uRes: G.uRes },
    vs: VHEAD + `uniform float uW; uniform vec2 uRes; uniform float uSeed;
      void main(){
        vec4 w = vec4(position, 1.0); vec3 nn = normal;
        #ifdef USE_INSTANCING
        w = instanceMatrix * w; nn = mat3(instanceMatrix) * nn;
        #endif
        vec4 mv = modelViewMatrix * w; vec4 cp = projectionMatrix * mv;
        vec3 vn = normalize(normalMatrix * nn);
        float wob = 0.65 + 0.7 * n3(position * 3.0 + uBoil * 1.7 + uSeed);
        cp.xy += normalize(vn.xy + 1e-5) * uW * wob * cp.w * 2.0 / uRes.y * vec2(uRes.y / uRes.x, 1.0);
        gl_Position = cp; vec4 ww = modelMatrix * w;
        vFog = smoothstep(uFogN, uFogF, length(ww.xz - uFocus.xz));
      }`,
    fs: FHEAD + `uniform vec3 uInk; void main(){ gl_FragColor = vec4(fogit(uInk), 1.0); }` });
  // GHOST: other players' replays. Hollow (rim-weighted alpha), pale, with drifting print lines; instanced alpha per ghost
  MAT.ghost = (col = '#e9e2ff', o = {}) => mk({ kind: 'ghost', transparent: true, depthWrite: false, u: { uCol: col3(col), uA: { value: o.alpha ?? 0.5 } },
    vs: vert('vA = 1.0;\n#ifdef USE_INSTANCING\nvA = iA;\n#endif', 'attribute float iA; varying float vA;'),
    fs: FHEAD + `uniform vec3 uCol; uniform float uA; varying float vA;
      void main(){
        vec3 n = normalize(vN), v = normalize(vV); float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.5);
        float lines = 0.72 + 0.28 * step(0.5, fract(gl_FragCoord.y / 5.0 - uTime * 1.5));
        vec3 c = mix(uCol * vIC, CREAM, 0.25);
        c = mix(c, PLUM * 1.3, smoothstep(0.45, 0.9, fr) * 0.7);
        gl_FragColor = vec4(fogit(c), uA * vA * (0.5 + 0.5 * fr) * lines);
      }` });
  // PLAIN matcap (debris, props): cheapest lit look
  MAT.matte = (col = api.pal.p3, o = {}) => mk({ kind: 'matte', u: { uCol: col3(col), uMatcap: { value: o.gloss ? MC.gloss : MC.clay }, uSp: { value: o.gloss ? 0.9 : 0.3 } },
    vs: vert(''), fs: FHEAD + `uniform vec3 uCol; uniform float uSp; void main(){ vec3 n = normalize(vN); gl_FragColor = vec4(fogit(shade(uCol * vIC, mc(n), uSp, 0.5)), 1.0); }` });
  // flat textured quad (shadows, splats), tinted + faded per instance (iA)
  const quadMat = (map, splat) => mk({ kind: 'quad', transparent: true, depthWrite: false, u: { uMap: { value: map } },
    vs: vert('vUv = uv; vA = iA;', 'attribute float iA; varying vec2 vUv; varying float vA;'),
    fs: FHEAD + `uniform sampler2D uMap; varying vec2 vUv; varying float vA;
      void main(){ vec4 t = texture2D(uMap, vUv);
        ${splat ? 'vec3 c = vIC * (0.82 + 0.25 * smoothstep(0.2, 0.9, t.r)) + 0.04; float a = t.a;' : 'vec3 c = vIC; float a = t.r;'}
        gl_FragColor = vec4(fogit(c), a * vA * (1.0 - clamp(vFog, 0.0, 1.0))); }` });

  // ---------- geometry ----------
  const GEO = {};
  GEO.rbox = (w = 1, h = 1, d = 1, r = 0.25, s = 8) => {
    const g = new T.BoxGeometry(w, h, d, s, s, s), p = g.attributes.position, nm = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3();
    r = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i);
      c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r));
      const dv = v.clone().sub(c); if (dv.lengthSq() < 1e-9) dv.copy(nm.array.length ? new T.Vector3().fromBufferAttribute(nm, i) : v); dv.normalize();
      p.setXYZ(i, c.x + dv.x * r, c.y + dv.y * r, c.z + dv.z * r); nm.setXYZ(i, dv.x, dv.y, dv.z); }
    return g;
  };
  GEO.gummy = (w = 1, h = 1.05) => GEO.rbox(w, h, w * 0.92, w * 0.34, 9).translate(0, h / 2, 0);  // feet at y = 0
  GEO.blob = (r = 0.5, detail = 4) => new T.IcosahedronGeometry(r, detail).translate(0, r, 0);
  GEO.bean = (r = 0.38, h = 0.5) => new T.CapsuleGeometry(r, h, 6, 16).translate(0, r + h / 2, 0);
  GEO.gem = (r = 0.38, sides = 8) => { const g = new T.LatheGeometry([new T.Vector2(0, -r * 1.05), new T.Vector2(r, r * 0.12), new T.Vector2(r * 0.68, r * 0.5), new T.Vector2(0, r * 0.5)], sides).toNonIndexed(); g.computeVertexNormals(); return g; };
  GEO.shard = () => { const g = new T.TetrahedronGeometry(0.16, 0); g.scale(1, 1.8, 0.5); return g; };
  GEO.chunk = () => new T.IcosahedronGeometry(0.13, 1);

  // ---------- scene look ----------
  const LOOKS = {
    clay:  { sky: ['#f6e2c6', '#e8b48f'], ground: '#c7663f', bg: '#f1dcc0', p1: '#e5384f', p2: '#efe2c4', p3: '#5f9a7e', accent: '#ffb31f', ink: '#2e1832', board: 'strata' },
    candy: { sky: ['#fbe7ee', '#c9ecdf'], ground: '#f19bb4', bg: '#f7e3ea', p1: '#ff5a3c', p2: '#fff3d6', p3: '#7cc6e8', accent: '#ffcc33', ink: '#3a1d3a', board: 'strata' },
    ink:   { sky: ['#f7f0e1', '#e9dcc3'], ground: '#e3d3b4', bg: '#f4ecdc', p1: '#ff48b0', p2: '#fbf5e8', p3: '#0078bf', accent: '#ffd000', ink: '#1d1a2c', board: 'plain' },
  };
  api.looks = Object.keys(LOOKS);
  function look(name = 'clay', o = {}) {             // callable before three.js has loaded: palette + THEME now, GL parts on load
    const L = { ...(LOOKS[name] || LOOKS.clay), ...(o.override || {}) }; api.pal = L; api.lookName = name;
    if (o.theme !== false && typeof THEME !== 'undefined') { THEME.bg = L.ink; THEME.accent = L.accent; THEME.players = [L.p1, L.p3, L.accent, L.ground]; }
    if (!R) return L;
    G.uFogCol.value.set(...hexv(L.sky[1])); sky.material.uniforms.uTop.value.set(...hexv(L.sky[0])); sky.material.uniforms.uBot.value.set(...hexv(L.sky[1]));
    api.env = gradientCube(L.sky[0], L.sky[1], L.ground);
    R.setClearColor(C3(L.sky[1]), 1);
    return L;
  }

  // ---------- body: root (game sets position/rotation) > sq (squash, breath, tilt) > mesh ----------
  function body(mat, o = {}) {
    const root = new T.Group(), sq = new T.Group(), mesh = new T.Mesh(o.geo || GEO.gummy(), mat);
    sq.add(mesh); root.add(sq); scene.add(root);
    if (o.ink) { const hull = new T.Mesh(mesh.geometry, MAT.ink(typeof o.ink === 'object' ? o.ink : {})); hull.renderOrder = -1; mesh.add(hull); root.userData.hull = hull; }
    Object.assign(root.userData, { sq, mesh, s: 0, sv: 0, tx: 0, tz: 0, tvx: 0, tvz: 0, breathe: o.breathe ?? 1, seed: Math.random() * 9, shadow: o.shadow ?? 0.55, tint: o.tint || null, groundY: 0, size: o.size || 1 });
    if (LIT.on) { mesh.castShadow = true; root.userData.shadow *= 0.5; }
    if (o.node) { sq.add(o.node); mesh.visible = false; root.userData.model = o.node; }   // any Object3D (e.g. a CLAY character) as the body
    if (o.model) {                                   // a .glb character inside the squash group: same jump/land/lean as a jelly, box shown until it loads
      const m = api.model(o.model, { height: o.height ?? 1.1, size: o.modelSize, fallback: false, play: o.play, onload: () => { mesh.visible = false; } });
      if (m.parent) m.parent.remove(m); m.rotation.y = o.turn ?? 0; sq.add(m); root.userData.model = m;
    }
    root.mesh = mesh; bodies.add(root); return root;
  }
  const B = b => b.userData;
  function jump(b, k = 1) { const u = B(b); u.sv += 7 * k; }
  function land(b, k = 1) { const u = B(b); u.s = -0.32 * k; u.sv = 0; poke(b, 0, 0.05, 0, 1.0 * k); }
  function hit(b, dx = 1, dz = 0, k = 1) { const u = B(b); u.tvz += dx * 9 * k; u.tvx -= dz * 9 * k; u.sv -= 3 * k; poke(b, -dx * 0.5, 0.5, -dz * 0.5, 1.4 * k); }
  function poke(b, x, y, z, k = 1) { const m = (b.mesh || b).material; if (m && m.uniforms && m.uniforms.uHitT) { m.uniforms.uHitP.value.set(x, y, z); m.uniforms.uHitT.value = now(); m.uniforms.uHitA.value = k; } }
  function face(b, dx, dz, k = 0.25) { if (Math.abs(dx) + Math.abs(dz) < 1e-4) return; const a = Math.atan2(dx, dz); let d = a - b.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); b.rotation.y += d * k; }
  function animBodies(dt) {
    const tt = now();
    for (const b of bodies) { const u = B(b);
      u.sv += (-170 * u.s - 11 * u.sv) * dt; u.s += u.sv * dt;               // underdamped: overshoots = jelly
      u.tvx += (-120 * u.tx - 9 * u.tvx) * dt; u.tx += u.tvx * dt; u.tvz += (-120 * u.tz - 9 * u.tvz) * dt; u.tz += u.tvz * dt;
      const br = u.breathe * 0.03 * Math.sin(tt * 2.4 + u.seed) * (b.position.y < B(b).groundY + 0.05 ? 1 : 0.2);
      const sy = clamp(1 + u.s + br, 0.45, 1.8), sxz = 1 / Math.sqrt(sy);
      u.lnx = (u.lnx || 0) + ((u.lx || 0) - (u.lnx || 0)) * Math.min(1, dt * 8); u.lnz = (u.lnz || 0) + ((u.lz || 0) - (u.lnz || 0)) * Math.min(1, dt * 8);
      u.sq.scale.set(sxz, sy, sxz); u.sq.rotation.set(u.tx * 0.35 + u.lnx, 0, u.tz * 0.35 + u.lnz);
      if (u.shadow && b.visible) shadow(b.position.x, b.position.z, 0.62 * u.size * sxz, u.shadow / (1 + Math.max(0, b.position.y - u.groundY) * 0.6), u.tint, u.groundY);
    }
  }

  // ---------- instanced pools: shadows, splats, debris, ghosts ----------
  const M4 = () => new T.Matrix4(), _m = { m: null, q: null, s: null, p: null, e: null };
  function pool(geo, mat, n, extra) {
    const im = new T.InstancedMesh(geo, mat, n); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.count = 0; im.frustumCulled = false;
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceColor.setUsage(T.DynamicDrawUsage);
    if (extra) { im.geometry = geo.clone(); im.geometry.setAttribute('iA', new T.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)); }
    scene.add(im); return im;
  }
  const setI = (im, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, col) => {
    _m.e.set(rx, ry, rz); _m.q.setFromEuler(_m.e); _m.p.set(x, y, z); _m.s.set(sx, sy, sz); _m.m.compose(_m.p, _m.q, _m.s); im.setMatrixAt(i, _m.m);
    if (col) im.instanceColor.setXYZ(i, col[0], col[1], col[2]);
  };
  let SH, SP, DB = {}, GH, shN = 0, ghN = 0; const debris = [], splats = [];
  const tintCache = new Map(); const tint = (h) => { let v = tintCache.get(h); if (!v) { v = hexv(h); tintCache.set(h, v); } return v; };
  function shadow(x, z, r = 0.6, a = 0.5, tintHex, y = 0) {                     // per frame: soft contact shadow, coloured under jelly/glass
    if (!SH || shN >= 200) return; const i = shN++;
    const ink = tint(api.pal.ink), c = tintHex ? tint(tintHex) : ink, k = tintHex ? 0.55 : 0;
    setI(SH, i, x, y + 0.012 + i * 0.0004, z, r * 2.3, 1, r * 2.3, -Math.PI / 2, 0, 0, [lerp(ink[0], c[0], k), lerp(ink[1], c[1], k), lerp(ink[2], c[2], k)]);
    SH.geometry.attributes.iA.setX(i, a);
  }
  function splat(x, y, z, col, o = {}) {
    const as = o.as || 'clay', n = o.n ?? 22, c = tint(col), P = DB[as] || DB.clay;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (1.2 + Math.random() * 2.6) * (o.power || 1);
      debris.push({ P, x, y: y + 0.4, z, vx: Math.cos(a) * v, vy: 3 + Math.random() * 5, vz: Math.sin(a) * v, rx: Math.random() * 6, ry: 0, rz: Math.random() * 6, vr: (Math.random() - 0.5) * 18, s: 0.45 + Math.random() * 0.75, life: 1.4 + Math.random() * 0.8, c }); }
    while (debris.length > 240) debris.shift();
    if (o.decal !== false && as !== 'glass') { splats.push({ x, z, r: (o.size || 1.3) * (0.8 + Math.random() * 0.4), rot: Math.random() * 6.283, c, t: 0, life: o.life ?? 1e9 }); if (splats.length > 60) splats.shift(); }
    if (as === 'glass') shatterFlash(x, z, col);
  }
  const shatter = (x, y, z, col, o = {}) => splat(x, y, z, col, { ...o, as: 'glass', n: o.n ?? 26 });
  function shatterFlash(x, z, col) { splats.push({ x, z, r: 1.8, rot: 0, c: tint(api.pal.p2), t: 0, life: 0.35 }); }
  function stepPools(dt) {
    // debris: gravity, bounce on the ground, spin, shrink at end of life
    const per = new Map();
    for (const d of debris) { d.life -= dt; d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.vr * dt; d.rz += d.vr * 0.7 * dt;
      if (d.y < 0.08) { d.y = 0.08; d.vy *= -0.35; d.vx *= 0.6; d.vz *= 0.6; d.vr *= 0.6; } }
    for (let i = debris.length - 1; i >= 0; i--) if (debris[i].life <= 0) debris.splice(i, 1);
    for (const k in DB) DB[k].count = 0;
    for (const d of debris) { const P = d.P; if (P.count >= 240) continue; const s = d.s * clamp(d.life * 2, 0, 1); setI(P, P.count++, d.x, d.y, d.z, s, s, s, d.rx, d.ry, d.rz, d.c);
      if (P.material.userData.kind !== 'glass') shadow(d.x, d.z, 0.16 * s, 0.35); }
    for (const k in DB) { DB[k].visible = DB[k].count > 0; DB[k].instanceMatrix.needsUpdate = true; DB[k].instanceColor.needsUpdate = true; }
    for (let i = splats.length - 1; i >= 0; i--) { const s = splats[i]; s.t += dt; if (s.t > s.life) splats.splice(i, 1); }
    SP.count = splats.length;
    splats.forEach((s, i) => { const g = Math.min(1, s.t * 9), a = Math.min(1, (s.life - s.t) * 3); setI(SP, i, s.x, 0.02 + i * 0.0005, s.z, s.r * 2 * g, 1, s.r * 2 * g, -Math.PI / 2, 0, s.rot, s.c); SP.geometry.attributes.iA.setX(i, 0.92 * a); });
    SP.visible = SP.count > 0; SP.instanceMatrix.needsUpdate = SP.instanceColor.needsUpdate = SP.geometry.attributes.iA.needsUpdate = true;
  }
  // ghosts: call W3.ghost(...) per frame for each other player; one draw call for all of them (+1 per name tag sprite)
  const gprev = new Map(), tags = new Map(); let tagUsed = new Set();
  function ghost(x, y, z, o = {}) {
    if (!GH || ghN >= GH.instanceMatrix.count) return; const i = ghN++;
    let ry = o.yaw ?? 0, bob = 0, sy = 1;
    if (o.key !== undefined) { let p = gprev.get(o.key); const tt = now();
      if (!p) { p = { x, z, ph: Math.random() * 6, yaw: 0, sp: 0 }; gprev.set(o.key, p); }
      const dx = x - p.x, dz = z - p.z, sp = Math.hypot(dx, dz); p.sp = lerp(p.sp, sp * 60, 0.15);
      if (sp > 1e-3) { const a = Math.atan2(dx, dz); let d = a - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * 0.25; }
      p.ph += Math.min(p.sp, 6) * 0.05; bob = o.hop === false ? 0 : Math.abs(Math.sin(p.ph)) * Math.min(1, p.sp * 0.3) * 0.5; sy = 1 + (bob - 0.15) * 0.3;
      p.x = x; p.z = z; p.seen = tt; if (o.yaw === undefined) ry = p.yaw; }
    const sxz = 1 / Math.sqrt(sy);
    setI(GH, i, x, y + bob, z, sxz, sy, sxz, 0, ry, 0, tint(o.col || api.pal.p2)); GH.geometry.attributes.iA.setX(i, o.alpha ?? 0.55);
    shadow(x, z, 0.5, 0.22 * (o.alpha ?? 0.55) / 0.55);
    if (o.name) { const sp = tagSprite(o.name, o.tagCol || '#fff6e2'); sp.position.set(x, y + bob + 1.55, z); sp.material.opacity = Math.min(1, (o.alpha ?? 0.55) + 0.35); }
  }
  function tagSprite(name, col) {
    const k = name + col; let s = tags.get(k);
    if (!s) { s = new T.Sprite(new T.SpriteMaterial({ map: tagTex(name, col), transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false })); s.renderOrder = 10; scene.add(s); tags.set(k, s); }
    const hPx = Math.max(22, Math.min(32, innerHeight * 0.034)), kk = cam.isPerspectiveCamera ? 1 / cam.projectionMatrix.elements[5] : (ortho.top - ortho.bottom) / ortho.zoom / 2;
    s.scale.set(hPx * 4 / innerHeight * 2 * kk, hPx / innerHeight * 2 * kk, 1);      // constant size in px whatever the camera
    s.visible = true; tagUsed.add(k); return s;
  }
  // wire the ghosts pack (packs/code/ghosts.js) to 3D: ghostPos stores world x/z * scale; replays and live players become 3D ghosts
  // The pack draws its own 2D name tags in pale colours; on a light world we put an ink pill behind each one (same overlap rule as the pack)
  let pills = [];
  function pill(str, x, y) {
    const w = U * 7, hh = U * 2.6; if (pills.some(r => Math.abs(r[0] - x) < w && Math.abs(r[1] - y) < hh)) return; pills.push([x, y]);
    const f = Math.max(10, U * 2); ctx.font = `800 ${f}px system-ui,-apple-system,Segoe UI,sans-serif`; const tw = Math.min(ctx.measureText(str).width, W * 0.94) + f * 0.9, th = f * 1.45;
    ctx.fillStyle = `rgba(${hexv(api.pal.ink).map(v => v * 255 | 0).join(',')},.72)`; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - tw / 2, y - th / 2, tw, th, th / 2) : ctx.rect(x - tw / 2, y - th / 2, tw, th); ctx.fill();
  }
  function wireGhosts(o = {}) {
    const sc = o.scale ?? 10, y0 = o.y ?? 0, pl = o.pills !== false; let lx = 0, lz = 0;
    GAME.toScreen = (x, y) => { lx = x / sc; lz = y / sc; return toScreen(lx, y0 + 1.1, lz); };
    GAME.drawGhost = (g, sx, sy, a) => { ghost(lx, y0, lz, { key: g, alpha: Math.min(0.75, a + 0.2), col: a >= 0.5 ? api.pal.accent : api.pal.p2 });   // live (a = 0.6) vs replay (0.3)
      if (pl && api.ok) pill(g.name || '', sx, sy - U * 4.6); };
    GAME.drawBody = (b, sx, sy) => { if (!b._spl) { b._spl = 1; splats.push({ x: b.x / sc, z: b.y / sc, r: 0.7, rot: Math.random() * 6, c: tint(api.pal.ink), t: 0, life: 1e9 }); }
      if (pl && api.ok) pill(b.name || '', sx, sy + U * 3.2); };
  }

  // ---------- cameras ----------
  const rig = { kick: 0, spd: 0, intro: 0, introDur: 1.6, mode: 'diorama', tx: 0, ty: 0, tz: 0, cx: 0, cy: 0, cz: 0, size: 12, yaw: -0.5, pitch: 0.62, dist: 40, lag: 6, fov: 34, height: 5, back: 9, look: 0, shakeK: 0.012 };
  function camDiorama(o = {}) { Object.assign(rig, { mode: 'diorama' }, o); cam = ortho; fitCams(); }
  function camFollow(o = {}) { Object.assign(rig, { mode: 'follow' }, o); cam = persp; persp.fov = rig.fov; fitCams(); }
  function camTarget(x, y = 0, z = 0, snap) { rig.tx = x; rig.ty = y; rig.tz = z; if (snap) { rig.cx = x; rig.cy = y; rig.cz = z; } }
  function fitCams() {
    const w = innerWidth, h = innerHeight, a = w / h;
    persp.aspect = a; persp.updateProjectionMatrix();
    const s = rig.size / 2, hh = a < 1 ? s / a : s;     // `size` world units fit across the SHORTER screen side (portrait phone or projector)
    Object.assign(ortho, { left: -hh * a, right: hh * a, top: hh, bottom: -hh, near: 0.1, far: 400 }); ortho.updateProjectionMatrix();
  }
  const shakeOf = () => (typeof shake === 'number' ? shake : 0);
  function updateCam(dt) {
    const k = 1 - Math.exp(-rig.lag * dt);
    rig.kick *= Math.exp(-7 * dt); rig.intro = Math.max(0, rig.intro - dt / rig.introDur); const ie = rig.intro * rig.intro * (3 - 2 * rig.intro);
    const yaw0 = rig.yaw; rig.yaw = yaw0 + ie * 0.9;
    rig.cx += (rig.tx - rig.cx) * k; rig.cy += (rig.ty - rig.cy) * k; rig.cz += (rig.tz - rig.cz) * k;
    const sh = shakeOf() * rig.shakeK, jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
    if (rig.mode === 'diorama') {
      const cp = Math.cos(rig.pitch), d = rig.dist;
      ortho.position.set(rig.cx + Math.sin(rig.yaw) * cp * d, rig.cy + Math.sin(rig.pitch) * d, rig.cz + Math.cos(rig.yaw) * cp * d);
      ortho.lookAt(rig.cx, rig.cy, rig.cz); ortho.translateX(jx); ortho.translateY(jy);
      const z = (1 - ie * 0.35) * (1 + rig.kick * 0.05); if (Math.abs(ortho.zoom - z) > 1e-4) { ortho.zoom = z; ortho.updateProjectionMatrix(); }
    } else if (rig.mode === 'follow') {
      const bk = rig.back * (1 + ie * 1.4) + rig.spd * 0.12, ht = rig.height * (1 + ie * 1.1);
      persp.position.set(rig.cx + Math.sin(rig.yaw) * bk, rig.cy + ht, rig.cz + Math.cos(rig.yaw) * bk);
      const fv = rig.fov + rig.spd * 0.5 + rig.kick * 6; if (Math.abs(persp.fov - fv) > 1e-3) { persp.fov = fv; persp.updateProjectionMatrix(); }
      persp.lookAt(rig.cx - Math.sin(rig.yaw) * rig.look, rig.cy + 0.6, rig.cz - Math.cos(rig.yaw) * rig.look); persp.translateX(jx); persp.translateY(jy);
    }
    G.uFocus.value.set(rig.cx, rig.cy, rig.cz); rig.yaw = yaw0;
  }
  const _v = { v: null };
  function toScreen(x, y, z) {                       // world -> CSS px on the 2D canvas, null when behind the camera / far off-screen
    if (!api.ok) return null; prep(); const v = _v.v.set(x, y, z).project(cam);
    if (v.z > 1 || v.x < -1.3 || v.x > 1.3 || v.y < -1.3 || v.y > 1.3) return null;
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }

  // ---------- post: bloom + colour grade + tilt-shift + warm vignette + grain (one small bloom pass + one full-screen pass) ----------
  // On by default when the template has THEME.polish (bloom and grade read from it); W3.post(null) turns it off.
  const GRADES = { warm: [[1, .75, .47, .16], [.24, .08, .35, .22]], cool: [[.59, .82, 1, .14], [.04, .12, .27, .25]], dusk: [[1, .55, .67, .16], [.16, .04, .27, .28]] };
  function setPost(o) {
    if (post) { post.rt.dispose(); post.bt.dispose(); } if (!o) { post = null; return; }
    const PZ = (typeof THEME !== 'undefined' && THEME.polish) || {};
    const pr = R.getPixelRatio(), rt = new T.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { samples: R.getContext().getContextAttributes().antialias ? 4 : 0, depthBuffer: true });
    const bt = new T.WebGLRenderTarget(Math.max(1, innerWidth * pr >> 2), Math.max(1, innerHeight * pr >> 2), { depthBuffer: false });
    const gr = GRADES[o.grade ?? PZ.grade] || null, bloom = o.bloom ?? (PZ.bloom ?? 0.45) * 0.8;
    const quadV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const bm = new T.ShaderMaterial({ uniforms: { tD: { value: rt.texture }, uPx: { value: new T.Vector2(4 / (innerWidth * pr), 4 / (innerHeight * pr)) }, uTh: { value: o.threshold ?? 0.9 } },
      vertexShader: quadV, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tD; uniform vec2 uPx; uniform float uTh; varying vec2 vUv;
        vec3 br(vec2 o){ vec3 c = texture2D(tD, vUv + o * uPx).rgb; float l = max(c.r, max(c.g, c.b)); return c * smoothstep(uTh, 1.0, l) * smoothstep(uTh, 1.0, l); }
        void main(){ vec3 a = br(vec2(0.0)) * 0.2;
          for (int i = 0; i < 8; i++) { float an = float(i) * 0.785398; a += br(vec2(cos(an), sin(an)) * 1.6) * 0.07 + br(vec2(cos(an + 0.39), sin(an + 0.39)) * 3.4) * 0.03; }
          gl_FragColor = vec4(a, 1.0); }` });
    const bq = new T.Mesh(new T.PlaneGeometry(2, 2), bm); bq.frustumCulled = false; const bs = new T.Scene(); bs.add(bq);
    const m = new T.ShaderMaterial({ uniforms: { tD: { value: rt.texture }, tB: { value: bt.texture }, uBloom: { value: bloom }, uRes: { value: new T.Vector2(innerWidth * pr, innerHeight * pr) }, uFocusY: { value: o.focus ?? 0.45 }, uBand: { value: o.band ?? 0.12 },
        uGT: { value: new T.Vector4(...(gr ? gr[0] : [0, 0, 0, 0])) }, uGB: { value: new T.Vector4(...(gr ? gr[1] : [0, 0, 0, 0])) },
        uBlur: { value: o.tilt === false ? 0 : (o.blur ?? 1) }, uGrain: { value: o.grain ?? 0.05 }, uVig: { value: o.vignette ?? 1 }, uTime: G.uTime, uInk: { value: V3(api.pal.ink) } },
      vertexShader: quadV,
      fragmentShader: `uniform sampler2D tD, tB; uniform vec2 uRes; uniform float uFocusY, uBand, uBlur, uGrain, uVig, uTime, uBloom; uniform vec3 uInk; uniform vec4 uGT, uGB; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 soft(vec3 a, vec3 b){ return (1.0 - 2.0 * b) * a * a + 2.0 * b * a; }
        void main(){
          vec3 c = texture2D(tD, vUv).rgb; float k = smoothstep(uBand, uBand + 0.32, abs(vUv.y - uFocusY)) * uBlur;
          if (k > 0.02) { vec3 acc = c; float r0 = k * 5.0 * uRes.y / 900.0;
            for (int i = 1; i < 10; i++) { float fi = float(i), a = fi * 2.39996, r = sqrt(fi / 9.0) * r0; acc += texture2D(tD, vUv + vec2(cos(a), sin(a)) * r / uRes).rgb; }
            c = acc / 10.0; c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.0 + k * 0.15); }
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
  function renderPost() { R.setRenderTarget(post.rt); R.render(scene, cam); if (post.m.uniforms.uBloom.value > 0) { R.setRenderTarget(post.bt); R.render(post.bs, post.cam); } R.setRenderTarget(null); R.render(post.s, post.cam); }

  // ---------- setup ----------
  function setup(THREE) {
    T = api.THREE = THREE; T.ColorManagement.enabled = false;
    const aa = (devicePixelRatio || 1) < 2;            // MSAA on low-DPR screens (projector, laptops); phones rely on DPR 1.5
    R = new T.WebGLRenderer({ canvas: c3, antialias: aa, alpha: false, powerPreference: 'high-performance', stencil: false });
    R.outputColorSpace = T.LinearSRGBColorSpace; R.setPixelRatio(dprNow()); R.setSize(innerWidth, innerHeight, false); R.info.autoReset = false;
    scene = new T.Scene();
    persp = new T.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 300); ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 400); cam = ortho;
    _v.v = new T.Vector3(); Object.assign(_m, { m: M4(), q: new T.Quaternion(), s: new T.Vector3(), p: new T.Vector3(), e: new T.Euler() });
    G = { uTime: { value: 0 }, uBoil: { value: 0 }, uFocus: { value: new T.Vector3() }, uFogN: { value: 9 }, uFogF: { value: 22 }, uFogCol: { value: new T.Vector3(1, 1, 1) },
          uRes: { value: new T.Vector2(innerWidth, innerHeight) } };
    MC.clay = matcap({ wrap: 0.45, spec: 0.38, specPow: 9, rim: 0.55, ao: 0.55, seed: 3 });
    MC.gloss = matcap({ wrap: 0.25, spec: 1, specPow: 90, rim: 0.7, ao: 0.4, seed: 5 });
    MC.soft = matcap({ wrap: 0.2, spec: 1, specPow: 160, rim: 0.2, ao: 0.2, seed: 7 });
    // sky: full-screen gradient with paper grain and slow soft cloud shapes, drawn first, independent of the camera
    sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { uTop: { value: new T.Vector3() }, uBot: { value: new T.Vector3() }, uTime: G.uTime },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: NOISE + `uniform vec3 uTop, uBot; uniform float uTime; varying vec2 vUv;
        void main(){ vec3 c = mix(uBot, uTop, smoothstep(0.1, 0.95, vUv.y));
          float cl = smoothstep(0.62, 0.7, fbm(vec3(vUv * vec2(3.0, 5.0) + vec2(uTime * 0.01, 0.0), 1.0))) * smoothstep(0.3, 0.9, vUv.y);
          c = mix(c, mix(uTop, vec3(1.0, 0.97, 0.9), 0.6), cl * 0.5);
          c *= 0.97 + 0.06 * h31(vec3(floor(gl_FragCoord.xy), 3.0));
          gl_FragColor = vec4(c, 1.0); }`, depthWrite: false, depthTest: false }));
    sky.frustumCulled = false; sky.renderOrder = -100; scene.add(sky);
    look(api.lookName || 'clay', { theme: false, override: api.lookName ? api.pal : undefined });
    const shTex = radial(64, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]);
    const quad = new T.PlaneGeometry(1, 1);
    SH = pool(quad, quadMat(shTex, false), 200, true); SH.renderOrder = -5;
    SP = pool(quad, quadMat(splatTex(), true), 64, true); SP.renderOrder = -4;
    DB.clay = pool(GEO.chunk(), MAT.clay('#ffffff', { boil: 0, prints: 0 }), 240);
    DB.jelly = pool(GEO.rbox(0.28, 0.28, 0.28, 0.1, 3), MAT.jelly('#ffffff', { jiggle: 0, alpha: 0.85 }), 240);
    DB.glass = pool(GEO.shard(), MAT.glass('#ffffff', { flat: true }), 240);
    GH = pool(GEO.gummy(), MAT.ghost(), 64, true); GH.renderOrder = 5;
    addEventListener('resize', onResize); fitCams();
    if (typeof THEME !== 'undefined' && THEME.polish && api.autoPost !== false) setPost({ tilt: false, grain: 0.03 });   // polish on by default; W3.post({...}) replaces it
  }
  function onResize() { if (!R) return; R.setPixelRatio(dprNow()); R.setSize(innerWidth, innerHeight, false); G.uRes.value.set(innerWidth, innerHeight); fitCams(); if (post) setPost(post.o); }
  function captureEnv(x = 0, y = 1.2, z = 0) {          // bake the real scene into the glass env once (6 renders at 128 px, ~5 ms)
    const rt = new T.WebGLCubeRenderTarget(128); const cc = new T.CubeCamera(0.1, 100, rt); cc.position.set(x, y, z);
    const hide = [GH, SH, SP, ...Object.values(DB)].filter(Boolean); hide.forEach(m => m.visible = false); sky.visible = false;
    scene.background = C3(api.pal.sky[1]); cc.update(R, scene); scene.background = null; sky.visible = true;
    api.env = rt.texture; scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uEnv) o.material.uniforms.uEnv.value = api.env; });
  }

  // ---------- frame (runs after the template's draw and all pack draw hooks, same frame) ----------
  let queued = false, frames = 0, msAcc = 0, fpsAcc = 0, fpsN = 0, slow = 0;
  let prepped = false, fdt = 0.016;
  function prep() {                                     // advance camera once per frame (first toScreen() or the render, whichever comes first)
    if (prepped) return; prepped = true;
    const tn = performance.now(); fdt = Math.min(0.05, (tn - last) / 1000); last = tn;
    updateCam(fdt); cam.updateMatrixWorld();
  }
  let resizeNext = false;
  function frame() {
    if (resizeNext) { resizeNext = false; onResize(); }
    queued = false; if (!api.ok) return;
    const tn = performance.now(); prep(); const dt = fdt;
    const tt = now(); G.uTime.value = tt; G.uBoil.value = Math.floor(tt * (api.boilFps || 10));
    animBodies(dt); stepPools(dt); litFrame();
    for (const f of frameHooks) f(dt, tt);
    for (const r of mixers) { if (!r.parent) { mixers.delete(r); continue; } r.userData.anim.mixer.update(dt); }
    if (frames === 0) for (const [k, p] of gprev) if (tt - p.seen > 3) gprev.delete(k);
    SH.count = Math.min(200, shN); SH.visible = SH.count > 0; SH.instanceMatrix.needsUpdate = SH.instanceColor.needsUpdate = SH.geometry.attributes.iA.needsUpdate = true;
    GH.count = ghN; GH.visible = ghN > 0; GH.instanceMatrix.needsUpdate = GH.instanceColor.needsUpdate = GH.geometry.attributes.iA.needsUpdate = true;
    for (const [k, s] of tags) if (!tagUsed.has(k)) s.visible = false;
    R.info.reset();
    if (post) renderPost(); else R.render(scene, cam);
    shN = 0; ghN = 0; tagUsed = new Set(); prepped = false; pills = [];
    const ms = performance.now() - tn; msAcc += ms; frames++;
    fpsAcc += dt; fpsN++;
    if (frames >= 30) { Object.assign(api.stats, { ms: +(msAcc / frames).toFixed(2), calls: R.info.render.calls, tris: R.info.render.triangles, dpr: R.getPixelRatio(), fps: +(fpsN / fpsAcc).toFixed(1) });
      // auto quality: if the phone can't hold ~45 fps during play for ~1.5 s, drop to DPR 1, then drop the post pass
      if (api.autoDpr !== false && api.stats.fps < 45 && (dprCap > 1 || post) && (typeof state === 'undefined' || state === 'play')) {
        if (++slow >= 3) { slow = 0; if (dprCap > 1) { dprCap = 1; resizeNext = true; } else { setPost(null); api.stats.postOff = true; } } } else slow = 0;
      frames = 0; msAcc = 0; fpsAcc = 0; fpsN = 0; }
  }
  function bench(n = 60) {                              // ms per frame including GPU: each frame is forced to finish with a 1-pixel readback
    const gl = R.getContext(), px = new Uint8Array(4), t1 = performance.now();
    for (let i = 0; i < n; i++) { if (post) renderPost(); else R.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return +((performance.now() - t1) / n).toFixed(2);
  }
  function kick() { if (!queued) { queued = true; queueMicrotask(frame); } }
  if (typeof on === 'function') {
    on('draw', () => {
      kick();
      if (!api.ok && !api.failed && (loadingT = loadingT || performance.now()) && performance.now() - loadingT > 600 && typeof text === 'function') text('loading 3D…', CX, H - 18, 12, 'rgba(255,255,255,.5)', 600);
    });
    on('over', () => {                                  // share card: compose the 3D frame under the 2D snapshot
      if (!api.ok || typeof snap === 'undefined' || !snap) return;
      R.render(scene, cam); const c = document.createElement('canvas'); c.width = snap.width; c.height = snap.height; const g = c.getContext('2d');
      g.drawImage(c3, 0, 0, c.width, c.height); g.drawImage(snap, 0, 0); snap = c;
    });
  }
  // soft ink bands so the template's white HUD text reads over a light world: top always, bottom while the start hint shows
  function hud(h) {
    if (!api.ok) return; const ink = hexv(api.pal.ink || '#2e1832').map(v => v * 255 | 0).join(','), hh = h || Math.max(typeof players !== 'undefined' && players.length > 1 && W < 600 ? 110 : 76, U * 15);
    let g = ctx.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, `rgba(${ink},.78)`); g.addColorStop(0.6, `rgba(${ink},.45)`); g.addColorStop(1, `rgba(${ink},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, hh);
    if (typeof t === 'number' && t < 5 && state === 'play') { const y = H - Math.max(110, U * 16); g = ctx.createLinearGradient(0, y, 0, H);
      g.addColorStop(0, `rgba(${ink},0)`); g.addColorStop(0.5, `rgba(${ink},${0.6 * Math.min(1, 5 - t)})`); g.addColorStop(1, `rgba(${ink},${0.6 * Math.min(1, 5 - t)})`); ctx.fillStyle = g; ctx.fillRect(0, y, W, H - y); }
  }
  // the template fills THEME.bg every frame; once 3D is up, clear the 2D canvas so the world shows through
  function clear2d() { if (!api.ok) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); }
  if (typeof GAME === 'object' && !GAME.backdrop) GAME.backdrop = clear2d;


  // ---------- LIT: real light for a "pro" toy look (sun + soft shadows, sky light, studio reflections, PBR materials, glTF models) ----------
  // Call W3.lit() once inside W3.go(). Built-in three materials then get tone mapping + sRGB in their own shader (litify), so they sit
  // next to the matcap materials (hex in = pixels out) without fighting the post pass. Matcap bodies cast real shadows too.
  const LIT = { on: false, o: {}, sun: null, hemi: null, catcher: null, cache: new Map(), loader: null, done: new WeakMap() };
  const lin = h => new T.Color(...hexv(h)).convertSRGBToLinear();
  const TONE = 'vec3 w3tone(vec3 c){ c *= W3EXPO; c = clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14), 0.0, 1.0); return mix(12.92*c, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }';
  function litify(m, o = {}) {
    if (LIT.done.has(m)) return m; LIT.done.set(m, 1);
    m.toneMapped = false; const wind = o.wind || 0, expo = (o.exposure ?? LIT.o.exposure ?? 1).toFixed(3), prevOBC = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => { if (prevOBC) prevOBC.call(m, sh, rr);   // chains: a material's own injection (e.g. CLAY) runs first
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
  // PBR materials (lit). col is a 6-digit hex like the rest of the pack.
  MAT.toy = (col, o = {}) => litify(new T.MeshPhysicalMaterial({ color: lin(col), roughness: o.rough ?? 0.42, metalness: o.metal ?? 0, clearcoat: o.coat ?? 0.6, clearcoatRoughness: 0.22, flatShading: !!o.flat, vertexColors: !!o.vc, envMapIntensity: o.env ?? 1 }), o);
  MAT.gel = (col, o = {}) => litify(new T.MeshPhysicalMaterial({ color: lin(col), roughness: o.rough ?? 0.1, transmission: o.trans ?? 0.9, thickness: o.thick ?? 1.2, ior: 1.36,
    attenuationColor: lin(col), attenuationDistance: o.depth ?? 0.5, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 1, envMapIntensity: 1.3 }), o);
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
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
    scene.environment = envFrom(L, o);
    LIT.hemi = new T.HemisphereLight(lin(L.sky[0]), lin(L.ground), o.sky ?? 0.7); scene.add(LIT.hemi);
    const s = LIT.sun = new T.DirectionalLight(new T.Color(1, 0.92, 0.8), o.sun ?? 2.6); s.castShadow = true;
    const res = o.shadowRes || 1024; s.shadow.mapSize.set(res, res); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.04; s.shadow.radius = 5; s.shadow.blurSamples = 12;
    scene.add(s, s.target);
    if (o.catcher !== false) {                           // shadow catcher: real shadows on whatever ground the game draws at y = groundY
      const g = new T.PlaneGeometry(400, 400); g.rotateX(-Math.PI / 2);
      LIT.catcher = new T.Mesh(g, new T.ShadowMaterial({ color: new T.Color(...hexv(L.ink)), opacity: o.shadowA ?? 0.3, depthWrite: false }));
      LIT.catcher.position.y = (o.groundY ?? 0) + 0.004; LIT.catcher.receiveShadow = true; LIT.catcher.renderOrder = -3; scene.add(LIT.catcher);
    }
    for (const b of bodies) { b.traverse(m => { if (m.isMesh) m.castShadow = true; }); B(b).shadow *= 0.5; }
  }
  function litFrame() {
    if (!LIT.on) return; const s = LIT.sun, y = rig.yaw, rx = Math.cos(y), rz = -Math.sin(y), bx = Math.sin(y), bz = Math.cos(y);
    const sh = LIT.o.sunHeight ?? 10; s.position.set(rig.cx - rx * 11 + bx * 2, rig.cy + sh, rig.cz - rz * 11 + bz * 2); s.target.position.set(rig.cx, rig.cy, rig.cz);
    const e = LIT.o.shadowSize ?? rig.size * (rig.mode === 'follow' ? 1.4 : 0.85), c = s.shadow.camera;
    if (c.right !== e) { Object.assign(c, { left: -e, right: e, top: e, bottom: -e, near: 0.5, far: 70 }); c.updateProjectionMatrix(); }
  }
  // ---------- models: glTF/GLB from the game folder (made in Blender, generated, or CC0 library) with an instant fallback ----------
  const GLTF_URL = 'https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/loaders/GLTFLoader.js/+esm';
  const SKEL_URL = 'https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/utils/SkeletonUtils.js/+esm';
  const mixers = new Set(), frameHooks = [];
  function loadGLTF(url) {
    if (!LIT.cache.has(url)) LIT.cache.set(url, (LIT.loader || (LIT.loader = Promise.all([import(GLTF_URL), import(SKEL_URL)]).then(([m, k]) => { LIT.skel = k; return new m.GLTFLoader(); })))
      .then(ld => new Promise((res, rej) => ld.load(url, g => { g.scene.userData.clips = g.animations || []; res(g.scene); }, undefined, rej))));
    return LIT.cache.get(url);
  }
  function fitModel(m, o) {                              // scale to o.height (or o.size = largest side), centre on x/z, feet on y = 0
    const bb = new T.Box3().setFromObject(m), sz = bb.getSize(new T.Vector3());
    const k = o.height ? o.height / (sz.y || 1) : o.size ? o.size / Math.max(sz.x, sz.y, sz.z, 1e-6) : 1;
    m.scale.multiplyScalar(k); const c = bb.getCenter(new T.Vector3());
    m.position.set(-c.x * k, -bb.min.y * k, -c.z * k); const w = new T.Group(); w.add(m); return w;
  }
  // anim(target, 'Run', { fade, speed, once }): crossfade a model's clip; target = a W3.model group or a W3.body made with { model }
  function anim(target, name, o = {}) {
    const r = target && (target.userData.anim ? target : target.userData.model); const A = r && r.userData.anim; if (!A) return false;
    const next = A.actions[name]; if (!next) return false;
    if (o.speed != null) next.timeScale = o.speed;
    if (A.cur === next) return true;
    next.reset(); next.setLoop(o.once ? T.LoopOnce : T.LoopRepeat, Infinity); next.clampWhenFinished = !!o.once; next.enabled = true;
    const f = o.fade ?? 0.15; if (A.cur && f > 0) next.crossFadeFrom(A.cur, f, true); else if (A.cur) A.cur.stop();
    next.play(); A.cur = next; return true;
  }
  function model(url, o = {}) {
    const root = new T.Group(); scene.add(root); const h = o.height || o.size || 1;
    let fb = null;
    if (o.fallback !== false) { fb = new T.Mesh(o.fallback || GEO.rbox(0.8, 1, 0.8, 0.18, 3), MAT.toy(o.col || api.pal.p2 || '#cccccc'));
      fb.scale.setScalar(h); fb.position.y = h * 0.5; fb.castShadow = fb.receiveShadow = true; root.add(fb); }
    loadGLTF(url).then(src => {
      const cl = LIT.skel ? LIT.skel.clone(src) : src.clone(true), clips = src.userData.clips || [];
      const m = fitModel(cl, o);
      m.traverse(c => { if (!c.isMesh) return; c.castShadow = o.cast ?? true; c.receiveShadow = o.receive ?? true;
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach(mt => { if (o.tint && mt.color) mt.color.multiply(lin(o.tint)); if (o.coat && 'clearcoat' in mt) mt.clearcoat = o.coat; litify(mt, o); }); });
      m.traverse(c => { if (c.isSkinnedMesh) c.frustumCulled = false; });
      if (clips.length) {                              // animated model: one mixer, actions by clip name, play o.play (or Idle, or the first clip)
        const mixer = new T.AnimationMixer(cl), actions = {};
        for (const c of clips) actions[c.name] = mixer.clipAction(c);
        root.userData.anim = { mixer, actions, cur: null, speed: 1 }; mixers.add(root);
        anim(root, o.play || (actions.Idle ? 'Idle' : clips[0].name), { fade: 0 });
      }
      if (fb) root.remove(fb); root.add(m); root.userData.loaded = true; if (o.onload) o.onload(root, m);
    }).catch(e => console.warn('world3d: model failed, keeping the fallback', url, e));
    return root;
  }
  // ---------- set dressing: procedural low-poly props, instanced, lit, swaying in the wind ----------
  function merge(parts) {                                // [[geo, hexColour], ...] -> one non-indexed geometry with vertex colours
    const P = [], N = [], C = [];
    for (const [g0, col] of parts) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); const c = lin(col);
      P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(c.r, c.g, c.b); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); return g;
  }
  const jitter = (g, a, seed = 1) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453 % 1; p.setXYZ(i, p.getX(i) * (1 + k * a), p.getY(i) * (1 + k * a * 0.6), p.getZ(i) * (1 - k * a)); } return g; };
  const PROPS = {
    tree:  c => merge([[new T.CylinderGeometry(0.09, 0.14, 0.9, 6).translate(0, 0.45, 0), c.trunk || '#8a5a3c'], [jitter(new T.IcosahedronGeometry(0.62, 1), 0.12).translate(0, 1.35, 0), c.leaf || '#5fb36b'], [jitter(new T.IcosahedronGeometry(0.42, 1), 0.15, 3).translate(0.28, 1.05, 0.12), c.leaf2 || c.leaf || '#4fa35e']]),
    pine:  c => merge([[new T.CylinderGeometry(0.08, 0.12, 0.6, 6).translate(0, 0.3, 0), c.trunk || '#7a4e34'], [new T.ConeGeometry(0.62, 0.95, 7).translate(0, 0.95, 0), c.leaf || '#3f8f6a'], [new T.ConeGeometry(0.46, 0.8, 7).translate(0, 1.45, 0), c.leaf || '#3f8f6a'], [new T.ConeGeometry(0.3, 0.6, 7).translate(0, 1.9, 0), c.leaf2 || c.leaf || '#4aa478']]),
    bush:  c => merge([[jitter(new T.IcosahedronGeometry(0.42, 1), 0.15).translate(0, 0.3, 0), c.leaf || '#68b86d'], [jitter(new T.IcosahedronGeometry(0.3, 1), 0.15, 2).translate(0.32, 0.22, 0.1), c.leaf2 || c.leaf || '#5aa862']]),
    rock:  c => merge([[jitter(new T.DodecahedronGeometry(0.5, 0), 0.25).scale(1, 0.7, 1).translate(0, 0.28, 0), c.rock || '#9d93a8']]),
    grass: c => merge([0, 1, 2, 3].map(i => [new T.ConeGeometry(0.05, 0.45 + i * 0.08, 4).translate(Math.cos(i * 1.7) * 0.1, 0.22 + i * 0.04, Math.sin(i * 1.7) * 0.1), c.leaf || '#7cc46a'])),
    shroom: c => merge([[new T.CylinderGeometry(0.09, 0.12, 0.35, 8).translate(0, 0.17, 0), c.stem || '#f3e6cf'], [new T.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.33, 0), c.cap || '#e5484d']]),
    crystal: c => merge([[new T.OctahedronGeometry(0.3, 0).scale(0.7, 1.6, 0.7).translate(0, 0.45, 0), c.gem || '#8fd3ff'], [new T.OctahedronGeometry(0.2, 0).scale(0.7, 1.4, 0.7).rotateZ(0.4).translate(0.22, 0.25, 0), c.gem || '#8fd3ff']]),
  };
  function scatter(kind, list, o = {}) {                 // list: [{x, z, y?, s?, ry?}] -> ONE instanced draw call; trees/bushes/grass sway
    const geo = PROPS[kind](o.colors || {}), wind = o.wind ?? ({ tree: 1, pine: 0.7, bush: 0.6, grass: 2.2 }[kind] || 0);
    const mat = MAT.toy('#ffffff', { vc: true, flat: o.flat ?? (kind !== 'grass'), rough: o.rough ?? (kind === 'crystal' ? 0.15 : 0.62), coat: kind === 'crystal' ? 1 : 0.15, wind });
    const im = new T.InstancedMesh(geo, mat, list.length); const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    list.forEach((p, i) => { const sc = p.s ?? 1; m.compose(new T.Vector3(p.x || 0, p.y || 0, p.z || 0), q.setFromEuler(e.set(0, p.ry ?? (i * 2.39996), 0)), new T.Vector3(sc, sc * (p.sy ?? 1), sc)); im.setMatrixAt(i, m); });
    im.castShadow = o.cast ?? kind !== 'grass'; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im;
  }
  // ---------- motes: drifting glints around the camera target (GPU only, one draw call) ----------
  function motes(n = 70, o = {}) {
    const box = o.box || [rig.size * 1.8, 5, rig.size * 1.8], pos = new Float32Array(n * 3), sd = new Float32Array(n);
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
  // lean a body into its motion (forward/back tilt, bank into turns): call every frame with the body's local speeds
  function lean(b, fwd = 0, side = 0, k = 1) { const u = B(b); u.lx = clamp(fwd * 0.035 * k, -0.35, 0.35); u.lz = clamp(-side * 0.05 * k, -0.45, 0.45); }

  api.ready = import(URL3).then(m => { setup(m); api.ok = true; waiters.splice(0).forEach(f => f(api)); return api; })
    .catch(e => { api.failed = true; console.warn('world3d: three.js failed to load, staying 2D', e); return api; });

  return Object.assign(api, {
    go(f) { if (api.ok) f(api); else waiters.push(f); },
    onFrame: f => frameHooks.push(f), lit, model, anim, loadGLTF, scatter, motes, lean, litify, props: PROPS, lin: h => lin(h),
    mat: MAT, geo: GEO, look, body, jump, land, hit, poke, face, splat, shatter, shadow, ghost, wireGhosts, toScreen, clear2d, captureEnv, hud,
    post: setPost, postOn: () => !!post, matcap, now, bench,
    warm() { if (R) R.compile(scene, cam); },        // compile every material now (call at the end of the world build) so the first splat doesn't hitch
    add(o) { scene.add(o); return o; }, remove(o) { scene.remove(o); bodies.delete(o); },
    mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; },
    inked(mesh, o = {}) {                             // ink outline (inverted hull) on any mesh; instanced meshes share the instance matrices
      let h; if (mesh.isInstancedMesh) { h = new T.InstancedMesh(mesh.geometry, MAT.ink(o), mesh.count); h.instanceMatrix = mesh.instanceMatrix; h.frustumCulled = false; }
      else h = new T.Mesh(mesh.geometry, MAT.ink(o)); h.renderOrder = -1; mesh.add(h); return mesh; },
    instanced(geo, mat, list, o = {}) {               // static props: list of {x,y,z,s,sx,sy,sz,ry,col}; ONE draw call
      const im = new T.InstancedMesh(geo, mat, list.length); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(list.length * 3).fill(1), 3);
      list.forEach((p, i) => setI(im, i, p.x || 0, p.y || 0, p.z || 0, p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1, p.rx || 0, p.ry || 0, p.rz || 0, p.col ? hexv(p.col) : [1, 1, 1]));
      im.computeBoundingSphere(); scene.add(im); if (o.ink) api.inked(im, o.ink === true ? {} : o.ink); return im;
    },
    fog(near, far) { G.uFogN.value = near; G.uFogF.value = far; },
    cam: { diorama: camDiorama, follow: camFollow, target: camTarget, rig,
      punch(k = 1) { rig.kick += k; }, speed(v) { rig.spd = v; }, intro(sec = 1.6) { rig.intro = 1; rig.introDur = sec; } },
    clearFx() { debris.length = 0; splats.length = 0; },
    setDpr(v) { dprCap = v; onResize(); },
  }) && Object.defineProperties(api, { U: { get: () => G }, scene: { get: () => scene }, renderer: { get: () => R }, camera: { get: () => cam }, canvas: { get: () => c3 } }) && api;
})();
