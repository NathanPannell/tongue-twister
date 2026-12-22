// WORLD 3D v3 (Tongue Chameleons): SWINGSHOT jungle kit (toon bark, painted leaf cards, ink, shafts, pollen) as a vertical tree.
var WORLD = (function () {
  var K = null;
  var PAL = {
    trunk: '#8a4f2e', trunk2: '#74422a', trunkFar: '#9a6a4a', log: '#8f5a34', moss: '#8ab84a',
    leaf: '#4f8f36', leaf2: '#a6c94e', fern: '#5f9a3e', reed: '#86a84a', vine: '#4f7a30',
    grass: '#7fae45', dirt: '#8a6238', rock: '#a8957e',
    water: '#3f9aa0', waterLite: '#bff0e0', waterFar: '#ffd896', foam: '#fff4d6',
    fog: '#ffe0a8', sun: '#fff4c8', sunGlow: '#ffbf66', rim: '#ffd9a0', shaft: '#fff6d6', pollen: '#fff6d0', ink: '#3a2414'
  };
  function rnd(seed) { var a = (seed * 2654435761) >>> 0 || 1; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hex(T, h) { var c = new T.Color(h); return new T.Vector3(c.r, c.g, c.b); }

  // ---------- shader chunks ----------
  var VS = [
    'uniform float uTime;',
    'varying vec3 vW, vN, vC; varying vec2 vClip, vUv;',
    'void main(){',
    '  mat4 m = modelMatrix;',
    '  #ifdef USE_INSTANCING',
    '  m = m * instanceMatrix;',
    '  #endif',
    '  vec3 p = position;',
    '  vec4 w = m * vec4(p, 1.0);',
    '  #ifdef SWAY',
    '  float a = abs(p.y); a *= a;',
    '  w.x += sin(uTime * 1.1 + w.z * 0.21 + w.y * 0.05) * a * SWAY;',
    '  w.z += cos(uTime * 0.8 + w.x * 0.17) * a * SWAY * 0.6;',
    '  #endif',
    '  #ifdef CARD',
    '  w.x += sin(uTime * 0.9 + w.z * 0.3 + w.y * 0.2) * 0.06; w.y += cos(uTime * 1.1 + w.x * 0.4) * 0.05;',
    '  vUv = uv;',
    '  #endif',
    '  vN = normalize(mat3(m) * normal);',
    '  vC = vec3(1.0);',
    '  #ifdef USE_INSTANCING_COLOR',
    '  vC = instanceColor;',
    '  #endif',
    '  vW = w.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * w; vClip = gl_Position.yw;',
    '}'].join('\n');
  var COMMON = [
    'uniform float uTime; uniform vec3 uSkyTop, uSkyBot, uFog, uRim; uniform float uNear, uFar;',
    'varying vec2 vClip;',
    'float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'vec3 skyAt(){ float sy = vClip.x / vClip.y * 0.5 + 0.5; return mix(uSkyBot, uSkyTop, smoothstep(0.1, 0.95, sy)); }',
    'vec3 fogit(vec3 c, vec3 w, float k){ float d = length(w - cameraPosition); float f = smoothstep(uNear, uFar, d); f = f * (2.0 - f) * k;',
    '  vec3 fc = mix(uFog, skyAt(), smoothstep(0.3, 1.0, f)); return mix(c, fc, clamp(f, 0.0, 0.86)); }',
    // toon ramp: three soft bands from a warm key (upper left, front), cool-violet shade, warm rim from the sun at the alley end
    'vec3 toon(vec3 b, vec3 n, vec3 v, float rimK){ float d = dot(n, vec3(-0.447, 0.744, 0.496));',
    '  float r = 0.28 + 0.4 * smoothstep(-0.18, -0.02, d) + 0.32 * smoothstep(0.4, 0.55, d);',
    '  vec3 c = b * mix(vec3(0.55, 0.45, 0.58), vec3(1.12, 1.03, 0.9), r);',
    '  float fr = pow(1.0 - abs(dot(n, v)), 3.0); c += uRim * fr * (0.25 + 0.75 * max(dot(n, vec3(0.0, 0.24, -0.97)), 0.0)) * rimK;',
    '  return c; }'].join('\n');
  var FS_SOLID = [
    COMMON,
    'uniform vec3 uCol, uMoss, uDirt; uniform float uRimK, uPaint, uBark, uAO, uMossK;',
    'varying vec3 vW, vN, vC;',
    'void main(){',
    '  vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n;',
    '  vec3 v = normalize(cameraPosition - vW);',
    '  vec3 base = uCol * vC;',
    '  float pn = n2(vW.xz * 1.3 + vW.y * 0.7) * 0.6 + n2(vW.xy * 3.1 + vW.z * 0.5) * 0.4;',
    '  base *= 1.0 + (pn - 0.5) * uPaint;',
    '  #ifdef BARK',
    '  float bk = n2(vec2((vW.x + vW.z) * 5.0, vW.y * 0.4)); base *= 1.0 - 0.28 * smoothstep(0.55, 0.85, bk);',
    '  base *= 1.0 + 0.12 * smoothstep(0.7, 0.9, n2(vec2((vW.x - vW.z) * 3.0, vW.y * 0.25)));',
    '  #endif',
    '  #ifdef BARKX',
    '  float bx = n2(vec2(vW.x * 0.5, (vW.y + vW.z) * 6.0)); base *= 1.0 - 0.3 * smoothstep(0.5, 0.85, bx);',
    '  #endif',
    '  #ifdef MOSS',
    '  float mp = n2(vW.xz * 1.6 + vW.y) * 0.65 + n2(vW.xz * 4.0) * 0.35;',
    '  float mm = smoothstep(0.66, 0.72, n.y * 0.45 + mp * 0.7); base = mix(base, uMoss * (0.85 + pn * 0.35), mm);',
    '  #endif',
    '  #ifdef GRASS',
    // painterly grass: patches, a dirt lip at the river edge, long soft tree shadows across the bank
    '  float gp = n2(vW.xz * vec2(0.5, 0.35)) * 0.6 + n2(vW.xz * 1.7) * 0.4; base *= 0.86 + gp * 0.3;',
    '  base = mix(base, base * vec3(1.15, 1.1, 0.75), smoothstep(0.62, 0.75, n2(vW.xz * 0.22 + 3.0)));',
    '  float ax = abs(vW.x); ',
    '  float sh = smoothstep(0.48, 0.56, n2(vec2(vW.x * 0.12 + vW.z * 0.05, vW.z * 0.22 - vW.x * 0.04)));',
    '  base *= mix(1.0, 0.68, sh); base *= mix(0.75, 1.0, smoothstep(8.2, 10.0, ax));',
    '  #endif',
    '  base *= mix(1.0 - uAO, 1.0, smoothstep(-0.3, 2.5, vW.y));',
    '  vec3 c = toon(base, n, v, uRimK);',
    '  gl_FragColor = vec4(fogit(c, vW, 1.0), 1.0);',
    '}'].join('\n');
  var FS_CARD = [
    COMMON,
    'uniform sampler2D uMap;',
    'varying vec3 vW, vN, vC; varying vec2 vUv;',
    'void main(){',
    '  vec4 t = texture2D(uMap, vUv); if (t.a < 0.5) discard;',
    '  vec3 v = normalize(cameraPosition - vW);',
    '  vec3 c = t.rgb * vC;',
    '  float back = pow(max(dot(-v, vec3(0.0, 0.24, -0.97)), 0.0), 6.0);',
    '  c += vec3(0.35, 0.3, 0.05) * back * 0.5;',
    '  gl_FragColor = vec4(fogit(c, vW, 1.0), 1.0);',
    '}'].join('\n');
  var VS_INK = [
    'uniform float uW; varying vec3 vW; varying vec2 vClip;',
    'void main(){',
    '  mat4 m = modelMatrix;',
    '  #ifdef USE_INSTANCING',
    '  m = m * instanceMatrix;',
    '  #endif',
    '  vec4 w = m * vec4(position, 1.0); vec3 n = normalize(mat3(m) * normal);',
    '  float d = length(w.xyz - cameraPosition); w.xyz += n * uW * max(1.0, d * 0.07);',
    '  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; vClip = gl_Position.yw;',
    '}'].join('\n');
  var FS_INK = [COMMON, 'uniform vec3 uInk; varying vec3 vW;', 'void main(){ gl_FragColor = vec4(fogit(uInk, vW, 1.0), 1.0); }'].join('\n');

  function kit(W3) {
    if (K) return K;
    var T = W3.THREE, U = W3.U || {}, uTime = U.uTime || { value: 0 };
    var pal = W3.pal || {}, sk = pal.sky || ['#f2a65a', '#ffe1a6'];
    K = { T: T, uTime: uTime, uZ: { value: 0 }, uSkyTop: { value: hex(T, sk[0]) }, uSkyBot: { value: hex(T, sk[1]) } };
    K.ink = pal.ink || PAL.ink;
    var common = function () {
      return { uTime: uTime, uSkyTop: K.uSkyTop, uSkyBot: K.uSkyBot, uFog: { value: hex(T, PAL.fog) }, uRim: { value: hex(T, PAL.rim) }, uNear: { value: 18 }, uFar: { value: 120 } };
    };
    K.common = common; K.COMMON = COMMON;
    function solid(col, o) {
      o = o || {}; var u = common();
      u.uCol = { value: hex(T, col) }; u.uMoss = { value: hex(T, PAL.moss) }; u.uDirt = { value: hex(T, PAL.dirt) };
      u.uRimK = { value: o.rim == null ? 0.6 : o.rim }; u.uPaint = { value: o.paint == null ? 0.22 : o.paint }; u.uAO = { value: o.ao == null ? 0.35 : o.ao }; u.uMossK = { value: 1 };
      var d = {}; if (o.sway) d.SWAY = o.sway.toFixed(3); if (o.bark) d.BARK = 1; if (o.moss) d.MOSS = 1; if (o.barkx) d.BARKX = 1; if (o.grass) d.GRASS = 1;
      return new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS_SOLID, defines: d, side: o.double ? T.DoubleSide : T.FrontSide });
    }
    K.solid = solid;
    K.inkMat = function (w) { var u = common(); u.uW = { value: w || 0.035 }; u.uInk = { value: hex(T, K.ink) };
      return new T.ShaderMaterial({ uniforms: u, vertexShader: VS_INK, fragmentShader: FS_INK, side: T.BackSide }); };

    // painted leaf card: a clump of ellipse leaves with brown ink edges and pale veins
    var cv = document.createElement('canvas'); cv.width = cv.height = 256; var g = cv.getContext('2d'), r = rnd(4242);
    var cA = new T.Color(PAL.leaf), cB = new T.Color(PAL.leaf2);
    for (var i = 0; i < 44; i++) {
      var a = r() * 6.28, rr = Math.sqrt(r()) * 82, x = 128 + Math.cos(a) * rr, y = 128 + Math.sin(a) * rr * 0.8, sz = 24 + r() * 20;
      var c = cA.clone().lerp(cB, (y < 128 ? 0.55 : 0.1) + r() * 0.4);
      g.save(); g.translate(x, y); g.rotate(a + 1.57 + (r() - 0.5) * 0.6);
      g.fillStyle = '#' + c.getHexString(); g.beginPath(); g.ellipse(0, 0, sz * 0.36, sz, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(58,36,20,.6)'; g.lineWidth = 2.4; g.stroke();
      g.strokeStyle = 'rgba(255,244,190,.4)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -sz * 0.8); g.lineTo(0, sz * 0.8); g.stroke();
      g.restore();
    }
    var tex = new T.CanvasTexture(cv); tex.colorSpace = T.NoColorSpace || ''; tex.anisotropy = 4; tex.needsUpdate = true;
    var cu = common(); cu.uMap = { value: tex };
    K.mat = {
      trunk: solid('#ffffff', { bark: true, rim: 0.7, ao: 0.45 }),
      log: solid(PAL.log, { barkx: true, moss: true, rim: 0.8, paint: 0.3 }),
      fern: solid('#ffffff', { sway: 0.06, double: true, rim: 0.5, paint: 0.3 }),
      vine: solid(PAL.vine, { sway: 0.012, rim: 0.6 }),
      rock: solid('#ffffff', { moss: true, rim: 0.4, paint: 0.3 }),
      bank: solid(PAL.grass, { grass: true, rim: 0.1, paint: 0.1, ao: 0 }),
      card: new T.ShaderMaterial({ uniforms: cu, vertexShader: VS, fragmentShader: FS_CARD, defines: { CARD: 1 }, side: T.DoubleSide }),
      ink: K.inkMat(0.035)
    };

    // ---------- geometry (shared) ----------
    K.geo = {};
    var pts = []; for (var j = 0; j <= 9; j++) { var yy = j / 9; pts.push(new T.Vector2(0.42 + 0.85 * Math.exp(-yy * 16) - 0.1 * yy, yy)); }
    K.geo.trunk = new T.LatheGeometry(pts, 9);
    K.geo.card = new T.PlaneGeometry(1, 1);
    K.geo.fern = (function () {
      var P = [], N = 7, S = 6;
      for (var b = 0; b < N; b++) {
        var ang = b / N * Math.PI * 2 + (b % 2) * 0.3, cx = Math.cos(ang), cz = Math.sin(ang), rise = 0.9 + (b % 3) * 0.12, prev = null;
        for (var s = 0; s <= S; s++) {
          var u = s / S, rr2 = u, y2 = Math.sin(u * Math.PI * 0.85) * rise * 0.8 - u * u * 0.25, w = Math.sin(u * Math.PI) * 0.18 + 0.01;
          var x2 = cx * rr2, z2 = cz * rr2, px = -cz * w, pz = cx * w, L = [x2 + px, y2, z2 + pz], R = [x2 - px, y2, z2 - pz];
          if (prev) P.push.apply(P, prev[0].concat(prev[1], R, prev[0], R, L)); prev = [L, R];
        }
      }
      var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); gg.computeVertexNormals(); return gg;
    })();
    K.geo.reed = (function () { var P = []; for (var b = 0; b < 6; b++) { var a2 = b * 2.4, ox = Math.cos(a2) * 0.12, oz = Math.sin(a2) * 0.12, h = 0.7 + (b % 3) * 0.18, lx = Math.cos(a2) * 0.25, lz = Math.sin(a2) * 0.25, w = 0.045;
      P.push(ox - w, 0, oz, ox + w, 0, oz, ox + lx, h, oz + lz, ox, 0, oz - w, ox, 0, oz + w, ox + lx, h, oz + lz); }
      var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); gg.computeVertexNormals(); return gg; })();
    K.geo.roots = (function () { var P = [];
      for (var b = 0; b < 6; b++) { var a3 = b / 6 * Math.PI * 2 + (b % 2) * 0.4, cx = Math.cos(a3), cz = Math.sin(a3), px = -cz * 0.12, pz = cx * 0.12, L = 1.5 + (b % 3) * 0.35;
        var A = [cx * 0.3, 1.6, cz * 0.3], B = [cx * L, 0, cz * L], C1 = [cx * 0.4 + px * 2, 0, cz * 0.4 + pz * 2], C2 = [cx * 0.4 - px * 2, 0, cz * 0.4 - pz * 2];
        P.push.apply(P, A.concat(C1, B, A, B, C2)); }
      var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); gg.computeVertexNormals(); return gg; })();
    K.geo.vine = new T.CylinderGeometry(0.09, 0.06, 1, 5, 8, true).translate(0, -0.5, 0);
    K.geo.rock = (function () { var gg = new T.IcosahedronGeometry(1, 1), p = gg.attributes.position, rr3 = rnd(3), map = {};
      for (var q = 0; q < p.count; q++) { var key = p.getX(q).toFixed(3) + ',' + p.getY(q).toFixed(3) + ',' + p.getZ(q).toFixed(3); if (map[key] == null) map[key] = 0.8 + rr3() * 0.35; var kq = map[key]; p.setXYZ(q, p.getX(q) * kq, p.getY(q) * kq, p.getZ(q) * kq); }
      gg.computeVertexNormals(); return gg; })();
    K.geo.bank = new T.BoxGeometry(1, 1, 1);
    K.geo.shaft = new T.PlaneGeometry(1, 1).translate(0, -0.5, 0);
    K.mat.shaft = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { uTime: uTime, uCol: { value: hex(T, PAL.shaft) } },
      vertexShader: 'varying vec2 vU; varying float vD; varying float vS; void main(){ vU = uv; mat4 m = modelMatrix;\n#ifdef USE_INSTANCING\n m = m * instanceMatrix;\n#endif\n vec4 w = m * vec4(position,1.0); vS = m[3].x * 0.37 + m[3].z * 0.11; vD = length(w.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 uCol; uniform float uTime; varying vec2 vU; varying float vD; varying float vS; void main(){ float wd = 0.35 + 0.65 * (1.0 - vU.y); float e = sin(clamp((vU.x - 0.5) / wd + 0.5, 0.0, 1.0) * 3.14159); e = e * e;' +
        ' float v = smoothstep(0.0, 0.7, vU.y) * smoothstep(1.0, 0.8, vU.y); float fl = 0.8 + 0.2 * sin(uTime * 0.7 + vS); float a = e * v * fl * 0.62 * smoothstep(4.0, 10.0, vD) * (1.0 - smoothstep(60.0, 100.0, vD)); gl_FragColor = vec4(uCol, a); }' });
    K.mat.pollen = new T.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { uTime: uTime, uCol: { value: hex(T, PAL.pollen) }, uPx: { value: (W3.renderer ? W3.renderer.getPixelRatio() : 1) * 105 } },
      vertexShader: 'uniform float uTime, uPx; attribute float aS; varying float vA; void main(){ vec3 p = position; p.x += sin(uTime * 0.4 + aS * 20.0) * 0.8; p.y += mod(uTime * (0.15 + aS * 0.2) + aS * 9.0, 6.0) - 3.0; p.z += cos(uTime * 0.3 + aS * 7.0) * 0.8;' +
        ' vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0); vA = (0.6 + 0.4 * sin(uTime * 1.3 + aS * 40.0)) * (1.0 - smoothstep(45.0, 80.0, -mv.z)) * smoothstep(5.0, 9.0, -mv.z); gl_Position = projectionMatrix * mv; gl_PointSize = min(uPx * (0.5 + aS * 0.6) / max(1.0, -mv.z), uPx * 0.12); }',
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float core = smoothstep(0.32, 0.18, d); float a = (core + smoothstep(0.5, 0.3, d) * 0.35) * vA; gl_FragColor = vec4(mix(vec3(0.95, 0.72, 0.4), uCol, core), a); }' });
    return K;
  }

  function inst(T, geo, mat, list) {
    var im = new T.InstancedMesh(geo, mat, list.length), m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), c = new T.Color();
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
    for (var i = 0; i < list.length; i++) { var p = list[i];
      m.compose(new T.Vector3(p.x, p.y, p.z), q.setFromEuler(e.set(p.rx || 0, p.ry || 0, p.rz || 0)), new T.Vector3(p.sx, p.sy, p.sz));
      im.setMatrixAt(i, m); if (p.col && p.col.isColor) c.copy(p.col); else c.set(p.col || '#ffffff'); im.instanceColor.setXYZ(i, c.r, c.g, c.b); }
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; return im;
  }
  function inked(T, im, mat) { var h = new T.InstancedMesh(im.geometry, mat, im.count); h.instanceMatrix = im.instanceMatrix; h.frustumCulled = false; h.renderOrder = -1; return h; }

  // a clump of painted leaf cards around (cx, cy, cz): lighter, yellower on top, deeper green underneath
  var TINT = ['#fff6c0', '#e8f0a0', '#c8dc90', '#a8c48a', '#8aa880'];
  function clump(T, r, list, cx, cy, cz, rx, ry, rz, n, s0, s1) {
    for (var i = 0; i < n; i++) {
      var a = r() * 6.283, b = Math.acos(2 * r() - 1), rr = Math.cbrt(r());
      var px = Math.sin(b) * Math.cos(a) * rr, py = Math.cos(b) * rr, pz = Math.sin(b) * Math.sin(a) * rr;
      var k = Math.max(0, Math.min(4, Math.round((1 - py) * 2 + (r() - 0.5) * 1.2)));
      var s = s0 + r() * (s1 - s0), col = new T.Color(TINT[k]);
      list.push({ x: cx + px * rx, y: cy + py * ry, z: cz + pz * rz, sx: s, sy: s, sz: s, rx: (r() - 0.5) * 0.9, ry: (r() - 0.5) * 1.6, rz: r() * 6.28, col: col });
    }
  }
  const PROTO = {};
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const back = x => { const c = 1.9; x = cl(x); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };   // overshoot ease
  const lin = h => CLAY.hexLin(h);

  // COZY (illustrated golden hour): 3 toon bands from the real light, plum-shifted shadow, painted streaks, soft brown ink edge
  // (in-shader, so still one draw call), warm rim on top edges, uHot = glossy parts glow (warn cue).
  function cozyMat(W3, CLAY, mats, o = {}) {
    const m = CLAY.material('clay', { bones: mats, vc: true, col: null, ink: 0, glow: 0, bump: o.bump ?? 0.05, prints: 0, boil: 0, speck: 0, rough: 0.7 });
    const V3 = (h, k = 1) => new W3.THREE.Vector3(...CLAY.hexLin(h)).multiplyScalar(k);
    const U = { uHot: { value: 0 }, uInkCol: { value: V3('#3a2414') }, uRimCol: { value: V3(o.rim || '#ffcf8a', o.rimK ?? 0.5) },
      uTB: { value: new W3.THREE.Vector4(o.t1 ?? 0.42, o.t2 ?? 0.9, o.gain ?? 1.35, o.inkW ?? 0.3) } };
    const pb = m.onBeforeCompile, pk = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => { pb.call(m, sh, r); Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('uniform float uBump', 'uniform float uHot; uniform vec3 uInkCol, uRimCol; uniform vec4 uTB; uniform float uBump')
        .replace('#include <opaque_fragment>', `{ vec3 base = diffuseColor.rgb * (0.9 + 0.2 * c3n(vRest * vec3(11.0, 3.0, 11.0) + 5.0));
  float lb = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) + 1e-3, L = dot(outgoingLight, vec3(0.3, 0.59, 0.11)) / lb;
  float b1 = smoothstep(uTB.x - 0.05, uTB.x + 0.05, L), b2 = smoothstep(uTB.y - 0.06, uTB.y + 0.06, L);
  vec3 c = base * mix(vec3(0.5, 0.42, 0.55), vec3(0.8, 0.74, 0.74), b1);
  c = mix(c, base * vec3(1.04, 0.98, 0.88), b2) * uTB.z;
  c += vG * smoothstep(1.6, 2.2, L) * 0.5 * uTB.z;                                 // hard glint on glossy bits
  float edge = 1.0 - cNdv, up = clamp(normal.y * 0.7 + 0.45, 0.0, 1.0);
  c += uRimCol * smoothstep(0.42, 0.6, edge) * up * (1.0 - vG);
  c += diffuseColor.rgb * uHot * vG * 2.4;
  c = mix(c, uInkCol, smoothstep(1.0 - uTB.w, 1.0 - uTB.w * 0.6, edge) * 0.92);
  outgoingLight = c; }
  #include <opaque_fragment>`); };
    m.customProgramCacheKey = () => (pk ? pk.call(m) : '') + 'cozy3';
    m.userData.hz = U; return m;
  }
  // INK HULL: back faces pushed out along the skinned normal (follows the bones), soft brown #3a2414, a touch wider with
  // distance so far hazards keep their line, fogged like the scene. One extra draw call per hazard / fruit.
  const HULLS = {};
  function hullMat(W3, mats, w) {
    const T = W3.THREE, NB = mats.length, G = W3.U || {};
    return new T.ShaderMaterial({ side: T.BackSide, uniforms: { uBone: { value: mats }, uW: { value: w }, uC: { value: new T.Color('#3a2414') },
        uFocus: G.uFocus || { value: new T.Vector3() }, uFogN: G.uFogN || { value: 1e4 }, uFogF: G.uFogF || { value: 2e4 }, uFogCol: G.uFogCol || { value: new T.Vector3(1, 1, 1) } },
      vertexShader: `uniform mat4 uBone[${NB}]; uniform float uW; uniform vec3 uFocus; uniform float uFogN, uFogF; attribute float aPart; varying float vFog;
void main(){ mat4 B = uBone[int(aPart + 0.5)]; vec3 p = (B * vec4(position, 1.0)).xyz; vec3 n = normalize(mat3(B) * normal);
  float s = clamp(length(B[0].xyz), 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); float k = max(1.0, -mv.z * 0.045);
  mv = modelViewMatrix * vec4(p + n * uW * s * k, 1.0); gl_Position = projectionMatrix * mv;
  vec4 ww = modelMatrix * vec4(p, 1.0); vFog = smoothstep(uFogN, uFogF, length(ww.xz - uFocus.xz)); }`,
      fragmentShader: `uniform vec3 uC, uFogCol; varying float vFog; void main(){ gl_FragColor = vec4(mix(pow(uC, vec3(1.0)), uFogCol, vFog * 0.85), 1.0); }` });
  }
  function addHull(W3, mesh, mats, w, shareKey) {
    const T = W3.THREE; let m = shareKey && HULLS[shareKey]; if (!m) { m = hullMat(W3, mats, w); if (shareKey) HULLS[shareKey] = m; }
    const h = new T.Mesh(mesh.geometry, m); h.frustumCulled = false; h.castShadow = false; h.renderOrder = -1; mesh.add(h); return h;
  }
  function proto(key, make) { if (PROTO[key]) return PROTO[key]; const K = make(); const r = K.build(), U = r.userData.clay;
    return PROTO[key] = { geo: U.geo, bones: U.bones.map(b => ({ name: b.name, parent: b.parent, pivot: b.pivot })), byName: U.byName, look: K._look, mo: K._mo, tris: U.tris }; }
  function hinst(W3, CLAY, p, shadow) {
    const T = W3.THREE, mats = p.bones.map(() => new T.Matrix4()), mat = cozyMat(W3, CLAY, mats, p.mo);
    const mesh = new T.Mesh(p.geo, mat); mesh.frustumCulled = false; mesh.castShadow = !!shadow; mesh.receiveShadow = true;
    const g = new T.Group(); g.add(mesh); g.mesh = mesh;
    g.hull = addHull(W3, mesh, mats, p.mo.hullW ?? 0.03, p.bones.length > 1 ? null : 'static');   // skinned: own matrices; static (log): shared
    g.userData.hz = { p, mats, U: mat.userData.hz, tf: {}, m: new T.Matrix4(), m2: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), v: new T.Vector3(), s: new T.Vector3(), t0: null };
    return g;
  }
  // tf[name] = { r: [x,y,z], p: [x,y,z], s: number | [x,y,z] }
  function apply(g, tf) { const H = g.userData.hz, P = H.p;
    for (let i = 1; i < P.bones.length; i++) { const b = P.bones[i], o = tf[b.name] || {}, pv = b.pivot, r = o.r || [0, 0, 0], p = o.p || [0, 0, 0], s = o.s == null ? 1 : o.s;
      H.q.setFromEuler(H.e.set(r[0], r[1], r[2], 'YXZ'));
      H.m.compose(H.v.set(pv[0] + p[0], pv[1] + p[1], pv[2] + p[2]), H.q, typeof s === 'number' ? H.s.set(s, s, s) : H.s.set(s[0], s[1], s[2]));
      H.m.multiply(H.m2.makeTranslation(-pv[0], -pv[1], -pv[2]));
      H.mats[i].multiplyMatrices(H.mats[b.parent], H.m); } }
  const hkit = (CLAY, look, mo) => { const K = CLAY.kit({ look, detail: mo.detail || 1 }); K._look = look; K._mo = mo || {}; return K; };
  const BS = 1.2;
  // ------------------------------------------------------------------ BIRD (toucan)
  const BLK = '#2a2430', BLK2 = '#2e2a33', BIB = '#fff4cc', RED = '#ff4a3a';
  function birdProto(CLAY) { return proto('bird', () => {
    const K = hkit(CLAY, 'clay', { ink: 0.08, rim: '#ffb57a', rimK: 1.4, detail: 0.88 }), mix = CLAY.mix, s = CLAY.ss;
    K.bone('bod', null, [0, 0, 0]).bone('hd', 'bod', [0, 0.32, 0.05]).bone('bkU', 'hd', [0, 0.58, 0.3]).bone('bkL', 'hd', [0, 0.5, 0.3])
     .bone('crest', 'hd', [0, 0.78, 0.0]).bone('wL', 'bod', [0.3, 0.18, -0.05]).bone('wR', 'bod', [-0.3, 0.18, -0.05]).bone('tl', 'bod', [0, -0.3, -0.2]);
    K.ell('bod', [0.42, 0.5, 0.4], { at: [0, -0.02, 0], seg: [24, 18],
      col: (x, y, z) => mix(BLK, BIB, s(0.12, 0.3, z) * s(-0.12, 0.15, y)) });
    K.ell('bod', [0.16, 0.1, 0.1], { at: [0, -0.4, 0.22], seg: [12, 8], col: RED });       // red vent patch (warm pop below)
    for (const sx of [-1, 1]) K.ell('bod', [0.06, 0.1, 0.12], { at: [sx * 0.12, -0.5, 0.12], seg: [8, 6], col: '#5a6a8a' });   // feet
    K.ell('hd', [0.3, 0.3, 0.29], { at: [0, 0.55, 0.06], seg: [22, 16], col: (x, y, z) => mix(BLK, BIB, s(0.15, 0.3, z) * s(0.62, 0.45, y)) });
    for (const sx of [-1, 1]) {
      K.ell('hd', [0.11, 0.11, 0.06], { at: [sx * 0.19, 0.6, 0.2], rot: [0, sx * 0.6, 0], seg: [12, 8], col: '#3fb0ff' });   // blue eye ring
      K.sph('hd', 0.065, { at: [sx * 0.21, 0.61, 0.24], seg: [10, 8], col: '#0d0a12', gloss: 1 });
      K.sph('hd', 0.022, { at: [sx * 0.23, 0.64, 0.29], seg: [6, 4], col: '#ffffff', gloss: 1 });
    }
    const beakCol = (x, y, z) => mix(mix('#ffc83a', '#ff9024', s(0.4, 0.75, z)), '#ff6a1a', s(0.95, 1.2, z));
    K.ell('bkU', [0.17, 0.17, 0.52], { at: [0, 0.6, 0.78], seg: [18, 12], gloss: 1, col: (x, y, z) => z > 1.22 ? '#1a1014' : beakCol(x, y, z),
      deform: (x, y, z, q) => [q[0] * (1 - 0.35 * Math.max(0, z)), q[1] * (1 - 0.3 * Math.max(0, z)) - 0.16 * Math.max(0, z) * Math.max(0, z), q[2]] });
    K.ell('bkL', [0.13, 0.08, 0.45], { at: [0, 0.45, 0.72], seg: [14, 8], gloss: 1, col: beakCol,
      deform: (x, y, z, q) => [q[0] * (1 - 0.4 * Math.max(0, z)), q[1] - 0.06 * Math.max(0, z), q[2]] });
    K.ell('bkU', [0.12, 0.03, 0.4], { at: [0, 0.5, 0.65], seg: [10, 6], col: '#ff5a7a' });   // mouth inside, shows when open
    K.lumps('crest', [[0, 0.82, -0.02, 0.07], [0.0, 0.9, -0.08, 0.06], [0, 0.96, -0.16, 0.05]], { col: BLK2, seg: [8, 6] });
    for (const [b, sx] of [['wL', 1], ['wR', -1]]) {
      K.ell(b, [0.5, 0.27, 0.09], { at: [sx * 0.68, 0.14, -0.12], rot: [0, sx * -0.25, sx * 0.1], seg: [18, 10],
        deform: (x, y, z, q) => [q[0], q[1] - 0.1 * x * x, q[2] - 0.08 * x * x], col: (x, y, z) => mix(BLK2, '#4a4448', s(-0.2, 0.15, y) * 0.6) });
      for (let i = 0; i < 4; i++) K.ell(b, [0.16, 0.08, 0.05], { at: [sx * (0.42 + i * 0.16), 0.0 - 0.03 * i, -0.06], rot: [0, sx * -0.25, sx * 0.3], seg: [8, 5], col: '#3a3440' });   // covert row
      for (let i = 0; i < 7; i++) { const u = i / 6, ang = sx * (-0.35 + u * 1.35), L = 0.3 + 0.1 * Math.sin(u * Math.PI) + 0.06 * u;   // primaries fanning from the wing edge
        const bx = sx * (0.5 + u * 0.55), by = -0.05 + u * 0.28;
        K.ell(b, [0.075, L, 0.04], { at: [bx + Math.sin(ang) * L * 0.8, by - Math.cos(ang) * L * 0.8, -0.14 - 0.03 * u], rot: [0, sx * -0.25, ang], seg: [8, 6],
          col: (x, y, z) => Math.hypot(x - bx, y - by) > L * 1.35 ? '#5c5466' : i % 2 ? BLK : '#241e2c' }); }
    }
    K.ell('tl', [0.17, 0.07, 0.45], { at: [0, -0.4, -0.55], rot: [0.5, 0, 0], seg: [14, 8], col: BLK });
    return K; }); }
  function hzBird(W3, CLAY) { const g = hinst(W3, CLAY, birdProto(CLAY)); g.mesh.scale.setScalar(BS); return g; }

  function poseBird(g, s) {
    const t = s.t || 0, H = g.userData.hz, tf = H.tf = {}, warn = s.phase === 'warn';
    if (warn) { if (H.t0 == null || t < H.t0) H.t0 = t; } else H.t0 = null;
    const w = warn ? t - H.t0 : 0, ant = warn ? ss(0, 0.18, w) : 0, fl = warn ? back(cl((w - 0.15) / 0.2)) : 0;   // anticipation crouch then flare
    const fr = warn ? 17 : 11, fa = Math.sin(t * fr), dn = Math.max(0, -fa);
    const scr = warn ? 0.75 + 0.25 * Math.sin(w * 22) : 0;   // screech flutter of the beak
    tf.bod = { r: [0.12 * fa - 0.25 * fl, 0, 0], p: [0, 0.06 * dn - 0.1 * ant * (1 - fl), 0], s: [1 + 0.05 * dn + 0.12 * fl, 1 - 0.05 * dn + 0.08 * fl, 1 + 0.05 * dn] };
    const side = g.position.x < 0 ? 1 : -1, look = warn ? side * (0.25 + 1.0 * fl) : Math.sin(t * 0.8) * 0.35 + 0.35;   // warn: head snaps to profile toward the alley centre so the open beak reads as a big orange V
    tf.hd = { r: [0.25 * ant - 0.35 * fl, look, 0.1 * Math.sin(t * 1.3) * (1 - fl)] };
    tf.bkU = { r: [-0.75 * fl * scr, 0, 0] }; tf.bkL = { r: [0.65 * fl * scr, 0, 0] };
    tf.crest = { r: [-0.9 * fl, 0, 0], s: 1 + 0.5 * fl };
    const wa = warn ? 0.35 + 0.55 * fl + 0.55 * fa : 0.15 + 0.7 * fa;      // wing angle (up)
    tf.wL = { r: [0, 0.25 * fl, wa], s: 1 + 0.2 * fl }; tf.wR = { r: [0, -0.25 * fl, -wa], s: 1 + 0.2 * fl };
    tf.tl = { r: [0.25 * fa + 0.5 * fl, 0, 0], s: 1 + 0.3 * fl };
    H.U.uHot.value = 0.15 + 0.85 * fl; apply(g, tf);
  }
  // ======================= Tongue Chameleons tree =======================
  var M = {}, BURST = null, TOP = 104, KK = null;
  function mat(W3, key, col, o) { var T = W3.THREE; o = o || {}; if (M[key]) return M[key];
    if (!o.tr && !o.side && KK) return M[key] = KK.solid(col, { rim: o.rim == null ? 0.9 : o.rim, paint: 0.12, ao: 0 });
    var m = new T.MeshBasicMaterial({ color: col, side: o.side || T.FrontSide, transparent: !!o.tr, opacity: o.op == null ? 1 : o.op, depthWrite: !o.tr });
    if (o.add) m.blending = T.AdditiveBlending; return M[key] = m; }
  function mesh(W3, geo, key, col, o) { var m = new W3.THREE.Mesh(geo, mat(W3, key, col, o)); m.frustumCulled = false; return m; }
  function inkd(W3, g, geo, key, col, s) { var a = mesh(W3, geo, key, col); g.add(a);
    var b = mesh(W3, geo, 'ink', '#3a2414', { side: W3.THREE.BackSide }); b.scale.setScalar(s || 1.08); a.add(b); return a; }
  function haloMat(W3, col, a) { var T = W3.THREE, k = 'halo' + col + a; if (M[k]) return M[k];
    return M[k] = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: (W3.U && W3.U.uTime) || { value: 0 }, uC: { value: new T.Color(col) }, uA: { value: a } },
      vertexShader: 'varying vec2 vU; varying float vP; void main(){ vU = uv - 0.5; vP = modelMatrix[3].x * 1.7 + modelMatrix[3].y * 0.9; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * sc; mv.z -= 0.35; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uA, uTime; varying vec2 vU; varying float vP; void main(){ float d = length(vU) * 2.0; float ring = exp(-pow((d - 0.62) * 6.0, 2.0)); float core = exp(-d * d * 4.0) * 0.18; float pu = 0.75 + 0.25 * sin(uTime * 2.4 + vP); gl_FragColor = vec4(uC, (ring * 0.9 + core) * uA * pu * smoothstep(1.0, 0.85, d)); }' }); }
  function S(W3, r, w, h) { return new W3.THREE.SphereGeometry(r, w || 16, h || 12); }
  function safe(f) { return function () { try { return f.apply(null, arguments); } catch (e) { if (!safe.w) { safe.w = 1; console.warn('WORLD', e); } } }; }
  function kk(W3) { if (!KK) { KK = kit(W3); for (var n in KK.mat) { var u = KK.mat[n].uniforms; if (u && u.uNear) { u.uNear.value = 42; u.uFar.value = 170; } } } return KK; }

  var build = safe(function (W3, CLAY, o) {
    var k = kk(W3), T = k.T, r = rnd(2024), g = new T.Group(); TOP = (o && o.top) || 104;
    var add = function (x) { g.add(x); return x; };
    // sky: warm golden haze low, open blue sky above the top, big warm sun
    var SH = TOP + 500, sg = new T.PlaneGeometry(900, SH, 1, 40), cc = [], p = sg.attributes.position;
    for (var i = 0; i < p.count; i++) { var y = p.getY(i) + SH / 2 - 150, kb = Math.max(0, Math.min(1, (y - TOP + 6) / 34));
      var col = new T.Color('#f3c98e').lerp(new T.Color('#ffe7b0'), Math.max(0, Math.min(1, y / TOP))).lerp(new T.Color(y > TOP + 40 ? '#4aa8ec' : '#8fd0f6'), kb); cc.push(col.r, col.g, col.b); }
    sg.setAttribute('color', new T.Float32BufferAttribute(cc, 3));
    var sky = add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, depthWrite: false, fog: false }))); sky.position.set(0, SH / 2 - 150, -170); sky.renderOrder = -50; sky.frustumCulled = false;
    var sun = add(mesh(W3, new T.CircleGeometry(13, 48), 'sun', '#ffe27a', { tr: 1, op: 1 })); sun.position.set(34, TOP + 40, -160);
    var sgl = add(mesh(W3, new T.CircleGeometry(34, 48), 'sunglow', '#fff2c0', { tr: 1, op: 0.35, add: 1 })); sgl.position.set(34, TOP + 40, -161);
    // ground with ferns
    var bank = add(inst(T, k.geo.bank, k.mat.bank, [{ x: 0, y: -0.5, z: -30, sx: 300, sy: 1, sz: 140 }]));
    var trunks = [], cards = [], ferns = [], vines = [], shafts = [], limbs = [], roots = [];
    // main trunk (the climb), behind the play plane
    var tw = 4.8; TRC.r = tw; TRC.z = -tw - 2.5; trunks.push({ x: 0, y: -0.4, z: -tw - 2.5, sx: tw / 0.42 * 0.98, sy: TOP + 6, sz: tw / 0.42 * 0.98, col: new T.Color(PAL.trunk).multiplyScalar(0.74) });
    // side + far trees
    for (var s = -1; s <= 1; s += 2) for (i = 0; i < 9; i++) { var far = i > 3, x = s * (far ? 24 + r() * 40 : 15 + r() * 8), z = far ? -30 - r() * 50 : -8 - r() * 12, w = (far ? 2.5 : 2) + r() * 1.5;
      trunks.push({ x: x, y: -0.5, z: z, sx: w, sy: TOP + 12, sz: w, ry: r() * 6, col: new T.Color(far ? PAL.trunkFar : (r() < 0.5 ? PAL.trunk : PAL.trunk2)) });
      for (var c = 0; c < 6; c++) { var yy = 20 + c / 5 * (TOP - 10) + r() * 6; if (yy < 34 && r() < 0.6) continue;
        clump(T, r, cards, x + s * 1.5, yy, z - 1, 3.2, 2, 2.6, yy > 70 ? 12 : 6, 2.0, 3.0); } }
    // branch zone: mossy limbs reaching out from the trunk with leafy tips and hanging vines
    for (i = 0; i < 10; i++) { s = i % 2 ? 1 : -1; var ly = 34 + i * 3.6 + r() * 2, len = 10 + r() * 6, ang = s * (0.25 + r() * 0.2);
      limbs.push({ x: s * (tw * 0.6 + len / 2 * Math.cos(ang)), y: ly + len / 2 * Math.sin(Math.abs(ang)), z: -3.5, sx: 0.55, sy: len, sz: 0.55, rz: -s * (Math.PI / 2 - Math.abs(ang)), col: new T.Color(PAL.log) });
      var ex = s * (tw * 0.6 + len * Math.cos(ang)), ey = ly + len * Math.sin(Math.abs(ang));
      clump(T, r, cards, ex + s * 1.5, ey + 0.5, -4, 2, 1.2, 1.6, 8, 1.4, 2.2);
      vines.push({ x: ex * 0.8, y: ey, z: -3, sx: 1, sy: 5 + r() * 6, sz: 1, col: '#ffffff' }); }
    // bushes hugging the trunk low, denser canopy up top (behind and at the edges, never in the swing space)
    for (i = 0; i < 16; i++) { var cy = 70 + r() * (TOP - 66), cx = (i % 2 ? 1 : -1) * (15 + r() * 10);
      clump(T, r, cards, cx, cy, -6 - r() * 8, 3, 2, 2.4, 12, 1.8, 2.8); }
    // canopy crown around the trunk top: clumps behind and to the sides, leaving the climb line and the sky above it open
    for (i = 0; i < 14; i++) { var ca2 = Math.PI * (1.05 + i / 13 * 0.9) + (r() - 0.5) * 0.2, cr = tw + 3 + r() * 6;
      var ccx = Math.cos(ca2) * cr * 1.3, ccz = -tw - 2.5 + Math.sin(ca2) * cr; if (ccz > -4) ccz = -4;
      clump(T, r, cards, ccx, TOP - 3 + r() * 6, ccz, 3, 1.8, 2.4, 12, 1.8, 2.8); }
    for (i = 0; i < 6; i++) { s = i % 2 ? 1 : -1; clump(T, r, cards, s * (tw + 4 + r() * 4), TOP - 6 + r() * 8, -2 - r() * 3, 2.4, 1.5, 2, 9, 1.6, 2.4); }
    for (i = 0; i < 16; i++) { s = i % 2 ? 1 : -1; ferns.push({ x: s * (5 + r() * 18), y: 0.1, z: -2 - r() * 14, sx: 1.5 + r(), sy: 1.4 + r(), sz: 1.5 + r(), ry: r() * 6, col: new T.Color(PAL.fern).multiplyScalar(0.85 + r() * 0.3) }); }
    for (i = 0; i < 8; i++) { var a = i / 8 * Math.PI - Math.PI; roots.push({ x: Math.cos(a) * 2, y: -0.3, z: -tw - 2.5 - Math.sin(a) * 2, sx: 4, sy: 1.4, sz: 4, ry: i * 0.8, col: new T.Color(PAL.trunk2) }); }
    for (i = 0; i < 9; i++) { s = i % 2 ? 1 : -1; shafts.push({ x: s * (4 + r() * 10), y: 20 + i * 10, z: -4 - r() * 6, sx: 3 + r() * 3, sy: 30, sz: 1, rx: -0.2, rz: s * (0.3 + r() * 0.2) }); }
    if (!k.geo.limb) { k.geo.limb = new T.CylinderGeometry(0.3, 0.75, 1, 12, 4, false); k.geo.mainTrunk = (function () { var gg = new T.CylinderGeometry(0.42, 0.46, 1, 64, 60, true).translate(0, 0.5, 0), q = gg.attributes.position;
        for (var j = 0; j < q.count; j++) { var x = q.getX(j), z = q.getZ(j), y = q.getY(j), a = Math.atan2(z, x);
          var rr = 1 + 0.045 * Math.pow(Math.abs(Math.sin(a * 11 + Math.sin(y * 9) * 0.6)), 0.6) + 0.02 * Math.sin(a * 23 + y * 40) + 0.03 * Math.sin(y * 13 + a * 3);
          q.setXYZ(j, x * rr, y, z * rr); } gg.computeVertexNormals(); return gg; })();
      k.mat.mainTrunk = k.solid('#ffffff', { bark: true, rim: 0.8, ao: 0.4, paint: 0.3 }); k.mat.mainTrunk.uniforms.uNear.value = 30; k.mat.mainTrunk.uniforms.uFar.value = 170; }
    var tMain = trunks.shift();
    add(inked(T, add(inst(T, k.geo.mainTrunk, k.mat.mainTrunk, [tMain])), k.mat.ink));
    // knots + stubby side branches poking toward the camera (from the trunk edges, outside the swing lane centre)
    var knots = [], stubs = [];
    for (i = 0; i < 18; i++) { var ka = (r() - 0.5) * 1.6, kyy = 3 + r() * (TOP - 6), R0 = tw * 1.0; knots.push({ x: Math.sin(ka) * R0, y: kyy, z: -tw - 2.5 + Math.cos(ka) * R0, sx: 0.5 + r() * 0.4, sy: 0.8 + r() * 0.5, sz: 0.3, ry: ka, col: new T.Color('#4a2818') }); }
    for (i = 0; i < 7; i++) { s = i % 2 ? 1 : -1; var sa = s * (0.85 + r() * 0.3), syy = 10 + i * 13 + r() * 5, sx0 = Math.sin(sa) * tw, sz0 = -tw - 2.5 + Math.cos(sa) * tw;
      var dx2 = s * Math.sin(1.1), dy2 = Math.cos(1.1); stubs.push({ x: sx0 + dx2 * 1.1, y: syy + dy2 * 1.1, z: sz0 + 0.2, sx: 0.9, sy: 2.2, sz: 0.9, rz: -s * 1.1, col: new T.Color(PAL.trunk).multiplyScalar(0.78) });
      clump(T, r, cards, sx0 + dx2 * 2.2, syy + dy2 * 2.2 + 0.2, sz0 + 0.2, 0.35, 0.25, 0.3, 3, 0.7, 0.95);
}
    if (!k.geo.knot) k.geo.knot = new T.SphereGeometry(1, 12, 8);
    add(inst(T, k.geo.knot, k.mat.trunk, knots));
    if (!k.geo.stub) k.geo.stub = new T.CylinderGeometry(0.18, 0.55, 1, 10, 2, false).translate(0, 0, 0);
    add(inked(T, add(inst(T, k.geo.stub, k.mat.mainTrunk || k.mat.trunk, stubs)), k.mat.ink));
    add(inked(T, add(inst(T, k.geo.trunk, k.mat.trunk, trunks)), k.mat.ink));
    // root fingers: rounded tapered roots that dive from the trunk into the grass
    if (!k.geo.finger) k.geo.finger = new T.CylinderGeometry(0.12, 0.55, 1, 12, 3, false);
    var fingers = [], Yv = new T.Vector3(0, 1, 0), qq = new T.Quaternion(), ee = new T.Euler(), dd = new T.Vector3();
    var FA = [-0.5, -0.15, 0.2, Math.PI - 0.2, Math.PI + 0.15, Math.PI + 0.5, -0.9, Math.PI + 0.9]; for (i = 0; i < FA.length; i++) { var fa = FA[i], ca = Math.cos(fa), sa2 = Math.sin(fa), L = 3.2 + r() * 1.6;
      dd.set(ca * 0.85, -0.5, sa2 * 0.85).normalize(); qq.setFromUnitVectors(Yv, dd); ee.setFromQuaternion(qq);
      var bx = ca * tw * 0.92, bz = -tw - 2.5 + sa2 * tw * 0.92, by = 1.4 + r() * 0.6, sc = 1.6 + r() * 0.5;
      fingers.push({ x: bx + dd.x * L / 2, y: by + dd.y * L / 2, z: bz + dd.z * L / 2, sx: sc, sy: L, sz: sc, rx: ee.x, ry: ee.y, rz: ee.z, col: new T.Color(PAL.trunk).multiplyScalar(0.7) }); }
    add(inked(T, add(inst(T, k.geo.finger, k.mat.mainTrunk || k.mat.trunk, fingers)), k.mat.ink));
    add(inked(T, add(inst(T, k.geo.limb, k.mat.mainTrunk || k.mat.log, limbs)), k.mat.ink));
    add(inst(T, k.geo.card, k.mat.card, cards));
    add(inst(T, k.geo.fern, k.mat.fern, ferns));
    add(inst(T, k.geo.vine, k.mat.vine, vines));
    add(inst(T, k.geo.shaft, k.mat.shaft, shafts)).renderOrder = 5;
    var N = 260, pos = new Float32Array(N * 3), sd = new Float32Array(N);
    for (i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = r() * (TOP + 10); pos[i * 3 + 2] = -r() * 10 + 2; sd[i] = r(); }
    var pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pos, 3)); pg.setAttribute('aS', new T.BufferAttribute(sd, 1));
    var pp = add(new T.Points(pg, k.mat.pollen)); pp.frustumCulled = false; pp.renderOrder = 6;
    // breakout: leaves scattering + light flood as you burst into the sky
    BURST = add(new T.Group()); var bl = [];
    for (i = 0; i < 40; i++) bl.push({ x: 0, y: TOP, z: 0, sx: 1, sy: 1, sz: 1, col: new T.Color(TINT[i % 3]) });
    BURST.im = inst(T, k.geo.card, k.mat.card, bl); BURST.add(BURST.im); BURST.visible = false;
    var fl = add(mesh(W3, new T.PlaneGeometry(120, 70), 'flood', '#fff8e0', { tr: 1, op: 0, add: 1 })); fl.position.set(0, TOP + 6, 3); fl.renderOrder = 20; M.flood = fl;
    return g;
  });

  // branch that grows out of the trunk to this anchor: thick at the trunk, tapering to the tip; side-coloured moss + blossoms
  var TRC = { x: 0, z: -7.3, r: 4.8 };
  function anchorBranch(W3, g) { var T = W3.THREE, k = kk(W3);
    if (!M.brGeo) { M.brGeo = new T.CylinderGeometry(0.12, 0.42, 1, 10, 3, false).translate(0, 0.5, 0); M.brMat = k.solid(PAL.trunk, { bark: true, rim: 0.9, paint: 0.3, ao: 0 });
      M.side = [k.solid('#3fc83a', { rim: 1.0, paint: 0.2, ao: 0 }), k.solid('#9a4ff0', { rim: 1.0, paint: 0.2, ao: 0 })];
      M.leafSide = [k.solid('#52e83a', { rim: 1.2, paint: 0.1, ao: 0 }), k.solid('#b866ff', { rim: 1.2, paint: 0.1, ao: 0 })];
      M.haloSide = [haloMat(W3, '#6dff4a', 1.1), haloMat(W3, '#c27aff', 1.3)]; M.aimSide = [haloMat(W3, '#d8ffb0', 1.8), haloMat(W3, '#f0d8ff', 1.8)]; M.petal = S(W3, 0.11, 10, 8); M.moss = S(W3, 1, 12, 8); }
    var piv = new T.Group(); g.add(piv);
    var b = new T.Mesh(M.brGeo, M.brMat); b.frustumCulled = false; piv.add(b);
    var bi = new T.Mesh(M.brGeo, mat(W3, 'ink', '#3a2414', { side: T.BackSide })); bi.scale.set(1.18, 1.0, 1.18); bi.frustumCulled = false; b.add(bi);
    var acc = [];
    var sl = new T.Mesh(M.brGeo, M.side[0]); sl.frustumCulled = false; piv.add(sl); acc.push(sl);   // thick side-coloured moss sleeve over most of the branch
    var fl = new T.Group(); g.add(fl);
    for (i = 0; i < 5; i++) { var pa = i / 5 * Math.PI * 2, pt = new T.Mesh(M.petal, M.side[0]); pt.position.set(Math.cos(pa) * 0.42, Math.sin(pa) * 0.42, -0.18); pt.scale.set(1, 1, 0.6); pt.frustumCulled = false; fl.add(pt); acc.push(pt); }
    var tuft = []; for (i = 0; i < 4; i++) tuft.push({ x: Math.cos(i * 1.7) * 0.4, y: Math.sin(i * 1.7) * 0.35 - 0.05, z: -0.3, sx: 0.8, sy: 0.8, sz: 0.8, rz: i * 1.6, col: new T.Color(TINT[i % 3]) });
    fl.add(inst(T, k.geo.card, k.mat.card, tuft));
    return { piv: piv, b: b, acc: acc, key: '' };
  }
  function placeBranch(g, A) { var p = g.position, key = (p.x * 10 | 0) + ',' + (p.y * 10 | 0) + ',' + (p.z * 10 | 0); if (A.key === key) return; A.key = key;
    var T = KK.T, hx = p.x - TRC.x, hz = p.z - TRC.z, hl = Math.hypot(hx, hz) || 1, rr = Math.min(TRC.r * 0.95, hl - 0.6);
    var ax = TRC.x + hx / hl * rr - p.x, az = TRC.z + hz / hl * rr - p.z, ay = -1.4;   // trunk attach point in local coords, a little below the tip
    var d = new T.Vector3(-ax, -ay, -az), L = d.length(); d.normalize();
    A.piv.position.set(ax, ay, az); A.piv.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d); A.b.scale.set(1, L, 1);
    var sl = A.acc[0]; sl.position.set(0, L * 0.15, 0); sl.scale.set(1.25, L * 0.8, 1.25);
    var si = p.x < 0 ? 0 : 1, c = M.side[si]; for (var i = 0; i < A.acc.length; i++) A.acc[i].material = c;
    var w = g.userData.w; if (w) { if (w.lf) w.lf.material = M.leafSide[si]; if (w.halo) w.halo.material = M.haloSide[si]; if (w.aim) w.aim.material = M.aimSide[si]; } }
  var anchor = safe(function (W3, CLAY) { kk(W3); var T = W3.THREE, g = new T.Group(), body = new T.Group(); g.add(body); g.userData.br = anchorBranch(W3, g);
    var halo = new T.Mesh(M.hq || (M.hq = new T.PlaneGeometry(1.7, 1.7)), haloMat(W3, '#ffc86a', 0.8)); halo.frustumCulled = false; halo.renderOrder = 4; g.add(halo);
    var aim = new T.Mesh(M.hq, haloMat(W3, '#fff4b0', 1.6)); aim.frustumCulled = false; aim.renderOrder = 4; aim.visible = false; g.add(aim);
    if (!M.leafGeo) { var lg = S(W3, 0.32, 28, 18), p = lg.attributes.position; for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (x > 0) { var f = 1 - 0.8 * Math.pow(x / 0.32, 2); y *= f; z *= f; x *= 1.3; } else x *= 1.05;
        z = z * 0.42 + 0.9 * y * y - 0.25 * x * x;                    // cupped toward the camera, curled tip
        z -= 0.03 * Math.exp(-y * y * 300);                          // midrib groove
        p.setXYZ(i, x, y, z); } lg.computeVertexNormals(); M.leafGeo = lg; }
    var lf = inkd(W3, body, M.leafGeo, 'anchor', '#86e04a', 1.09); lf.scale.set(1.1, 1.0, 1.0); body.scale.setScalar(1.35); body.rotation.z = 0.55;
    var gl = mesh(W3, S(W3, 0.08, 10, 8), 'gloss', '#ffffff', { tr: 1, op: 0.85 }); gl.position.set(-0.1, 0.12, 0.13); gl.scale.set(1.7, 0.55, 0.35); body.add(gl);
    var rib = mesh(W3, new T.BoxGeometry(0.6, 0.03, 0.02), 'rib', '#4f8f36', { tr: 1, op: 0.8 }); rib.position.set(0.04, 0, 0.06); body.add(rib);
    var st = inkd(W3, body, new T.CylinderGeometry(0.035, 0.05, 0.26, 6), 'stem', '#6a4a2a', 1.25); st.position.set(-0.45, 0, 0); st.rotation.z = Math.PI / 2; var kn = inkd(W3, body, S(W3, 0.07, 10, 8), 'knob', '#8a5a34', 1.2); kn.position.set(-0.58, 0, 0);
    g.userData.w = { body: body, halo: halo, aim: aim, lf: lf }; return g; });

  var bird = safe(function (W3, CLAY) { kk(W3); return hzBird(W3, CLAY); });

  var trap = safe(function (W3, CLAY) { kk(W3); var T = W3.THREE, g = new T.Group(), h = new T.Group(); g.add(h); h.scale.setScalar(1.3);
    var st = mesh(W3, new T.CylinderGeometry(0.08, 0.12, 1, 6), 'tstem', '#4f8f36'); st.position.y = -0.6; h.add(st);
    var ju = new T.Group(), jl = new T.Group(); h.add(ju); h.add(jl);
    var lob = S(W3, 0.5, 18, 10), tg = new T.ConeGeometry(0.05, 0.22, 5);
    var u = inkd(W3, ju, lob, 'jawG', '#6aa840', 1.06); u.scale.set(1, 0.3, 0.8); u.position.set(0, 0.08, 0.35);
    var ui = mesh(W3, lob, 'jawR', '#e8304a'); ui.scale.set(0.9, 0.22, 0.72); ui.position.set(0, 0.02, 0.36); ju.add(ui);
    var l = inkd(W3, jl, lob, 'jawG', '#6aa840', 1.06); l.scale.set(1, 0.3, 0.8); l.position.set(0, -0.08, 0.35);
    var li = mesh(W3, lob, 'jawR', '#e8304a'); li.scale.set(0.9, 0.22, 0.72); li.position.set(0, -0.02, 0.36); jl.add(li);
    for (var i = 0; i < 7; i++) { var a = -1.2 + i * 0.4, x = Math.sin(a) * 0.48, z = 0.35 + Math.cos(a) * 0.4;
      var t1 = mesh(W3, tg, 'tooth', '#fffaf0'); t1.position.set(x, -0.05, z); t1.rotation.x = Math.PI; ju.add(t1);
      var t2 = mesh(W3, tg, 'tooth', '#fffaf0'); t2.position.set(x, 0.05, z); jl.add(t2); }
    var dr = mesh(W3, S(W3, 0.07, 8, 6), 'drool', '#d8ffd0', { tr: 1, op: 0.85 }); dr.position.set(0.15, -0.2, 0.6); jl.add(dr);
    h.rotation.x = 0.35;
    g.userData.w = { h: h, ju: ju, jl: jl, dr: dr, k: 1 }; return g; });

  var bug = safe(function (W3, CLAY) { kk(W3); var T = W3.THREE, g = new T.Group(), b = new T.Group(); g.add(b);
    var halo = new T.Mesh(M.hq || (M.hq = new T.PlaneGeometry(1.7, 1.7)), haloMat(W3, '#ffe27a', 0.9)); halo.frustumCulled = false; halo.renderOrder = 4; halo.scale.setScalar(0.8); g.add(halo);
    inkd(W3, b, S(W3, 0.2), 'bugBody', '#e05a2a').position.y = 0.12;
    inkd(W3, b, S(W3, 0.22), 'bugBum', '#ffe66a').position.y = -0.14;
    var e1 = mesh(W3, S(W3, 0.06, 8, 6), 'bugEye', '#ffffff'); e1.position.set(0.08, 0.18, 0.16); b.add(e1);
    var e2 = mesh(W3, S(W3, 0.06, 8, 6), 'bugEye', '#ffffff'); e2.position.set(-0.08, 0.18, 0.16); b.add(e2);
    var wg = S(W3, 0.16, 8, 6), wl = mesh(W3, wg, 'bugWing', '#e6faff', { tr: 1, op: 0.7 }), wr = mesh(W3, wg, 'bugWing', '#e6faff', { tr: 1, op: 0.7 });
    wl.position.set(0.2, 0.22, -0.05); wr.position.set(-0.2, 0.22, -0.05); wl.scale.set(1.3, 0.6, 0.3); wr.scale.set(1.3, 0.6, 0.3); b.add(wl); b.add(wr);
    g.userData.w = { b: b, wl: wl, wr: wr, halo: halo }; return g; });

  var pose = safe(function (g, kind, o) { if (!g || !g.userData) return; o = o || {}; var t = +o.t || 0, ph = g.position.x * 0.7 + g.position.y * 0.3;
    if (kind === 'bird') { if (g.userData.hz) { poseBird(g, { t: t }); g.mesh.rotation.y = (+o.dir || 1) < 0 ? -1.1 : 1.1; } return; }
    var w = g.userData.w; if (!w) return;
    if (kind === 'anchor') { if (g.userData.br) placeBranch(g, g.userData.br); var q = o.grabbed ? 0.1 * Math.sin(t * 18) : 0; w.body.position.y = Math.sin(t * 2.2 + ph) * 0.05;
      var B = 1.35, ai = !!o.aimed && !o.grabbed; if (ai) { var bo = Math.abs(Math.sin(t * 9)); B *= 1.12 + 0.1 * bo; w.body.position.y += bo * 0.12; } w.body.scale.set(B * (o.grabbed ? 1.18 + q : 1), B * (o.grabbed ? 0.82 - q : 1), B);
      if (w.aim) { w.aim.visible = ai; if (ai) w.aim.scale.setScalar(1.25 + 0.15 * Math.sin(t * 9)); } w.halo.scale.setScalar(o.grabbed ? 1.5 : 1 + 0.15 * Math.sin(t * 3 + ph)); }
    else if (kind === 'trap') { var open = o.open === undefined ? true : !!o.open; w.k += ((open ? 1 : 0) - w.k) * (open ? 0.06 : 0.5);
      var a = w.k * (0.8 + 0.07 * Math.sin(t * 3)); w.ju.rotation.x = -a; w.jl.rotation.x = a * 0.45; w.h.rotation.z = Math.sin(t * 1.3 + ph) * 0.08; w.dr.visible = w.k > 0.5; w.dr.position.y = -0.2 - ((t * 0.8) % 1) * 0.3; }
    else if (kind === 'bug') { var s = Math.abs(Math.sin(t * 40)); w.wl.scale.y = 0.3 + 0.5 * s; w.wr.scale.y = 0.3 + 0.5 * s; w.b.position.y = Math.sin(t * 3 + ph) * 0.1; w.halo.scale.setScalar(0.7 + 0.2 * Math.sin(t * 5 + ph)); }
  });

  var update = safe(function (t, camY) { camY = +camY || 0; var k = Math.max(0, Math.min(1, (camY - (TOP - 10)) / 14));
    if (BURST && BURST.im) { BURST.visible = k > 0.01 && k < 0.99; if (BURST.visible) { var T = KK.T, m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3();
      for (var i = 0; i < 40; i++) { var a = i * 2.39996, sp = 0.5 + (i % 7) / 7, d = k * 20 * sp;
        v.set(Math.cos(a) * d * 1.3, TOP + Math.sin(a) * d * 0.8 + k * 8, -2 - (i % 4)); var ss2 = 1.0 * (1 - k * 0.5);
        m.compose(v, q.setFromEuler(e.set(t * 2 + a, t * 1.5 + i, a + t)), sc.set(ss2, ss2, ss2)); BURST.im.setMatrixAt(i, m); }
      BURST.im.instanceMatrix.needsUpdate = true; } }
    if (M.flood) M.flood.material.opacity = Math.sin(k * Math.PI) * 0.22; });

  return { build: build, anchor: anchor, bird: bird, trap: trap, bug: bug, pose: pose, update: update, palette: PAL };
})();
