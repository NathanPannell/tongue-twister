// ---- PACK: clay3d (sculpted characters and props from code: parts + springy bones + premium materials; needs world3d + W3.lit) ----
// The Rats à la Carte method, made reusable: build a character from soft primitives (ellipsoids with deform, capsules, lathes,
// lump chains), each part on a named bone; everything merges into ONE mesh and ONE draw call. Bones are matrices in the vertex
// shader, driven by damped springs, so every pose overshoots and settles like stop-motion. Materials are real PBR (sun, shadows,
// sky reflections) with a hand-made surface: thumbprints and lumps (clay), glaze and speckle (ceramic), soft sheen (velvet).
//
//   const K = CLAY.kit({ look: 'clay' });                      // looks: clay | ceramic | vinyl | velvet | candy
//   K.bone('body', null, [0, 0.35, 0]);  K.bone('head', 'body', [0, 0.75, 0]);   // name, parent, pivot (model space, y up, +z = front)
//   K.ell('head', [0.47, 0.4, 0.4], { at: [0, 1, 0], col: '#ff8a3a', deform, seg: [28, 20] });   // col: hex or (x,y,z) => hex|[r,g,b]
//   K.cap / K.cyl / K.cone / K.torus / K.lathe(profile) / K.lumps([[x,y,z,r], ...]) / K.add(geometry)   all take (bone, ..., opts)
//   opts: at, rot ([x,y,z] radians), scale, col, gloss (1 = glossy part: eyes, nose, glaze), seg
//   const fox = K.build({ size: 1 });                          // THREE.Group: add it to W3.scene, or W3.body(null, { node: fox })
//   CLAY.act(fox, 'run', { speed: 1.2 })                       // idle | run | jump | hit | cheer | sleep (critter rig, by bone names)
//   CLAY.pose(fox, 'head', { rot: [0, 0.4, 0] })               // or drive any bone yourself: targets, springs do the rest
// Critter bone names the actions understand (all optional): body, head, earL/earR, armL/armR, legL/legR, tail1..tail4, eyeL/eyeR, mouth.
// Props: const P = CLAY.kit({ look: 'ceramic' }); P.ell(null, ...); const house = P.build();   (no bones: one static mesh)
//        CLAY.scatter(P, [{ x, z, s, ry }], { wind: 1 }) instances a prop (one draw call for a forest).
// Surfaces: CLAY.material('velvet', { col: '#6fbf5a' }) for ground/walls (same hand-made noise, no vertex colours needed).
window.CLAY = (() => {
  const MAXB = 32, LOOKS = {
    clay:    { rough: 0.8,  coat: 0.0,  sheen: 0.25, bump: 0.22, freq: 2.4, prints: 1, speck: 0.05, ink: 0.35, boil: 0.012 },
    ceramic: { rough: 0.42, coat: 1.0,  coatR: 0.06, sheen: 0,  bump: 0.06, freq: 3.5, prints: 0, speck: 0.08, ink: 0.18, boil: 0 },
    vinyl:   { rough: 0.38, coat: 0.55, coatR: 0.25, sheen: 0,  bump: 0.015, freq: 2, prints: 0, speck: 0, ink: 0.12, boil: 0 },
    plush:   { rough: 0.6,  coat: 0.15, coatR: 0.35, sheen: 0.7, sheenR: 0.35, bump: 0.018, freq: 9, prints: 0, speck: 0.015, ink: 0.24, boil: 0 },   // hero default: soft-touch, smooth, fuzzy rim
    velvet:  { rough: 0.95, coat: 0.0,  sheen: 1.0, sheenR: 0.45, bump: 0.035, freq: 5, prints: 0, speck: 0.0, ink: 0.0, boil: 0 },
    candy:   { rough: 0.18, coat: 1.0,  coatR: 0.02, sheen: 0,  bump: 0.03, freq: 2, prints: 0, speck: 0, ink: 0.1, boil: 0, glow: 0.25 },
  };
  const NOISE = `
float c3h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float c3n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(c3h(i), c3h(i + vec3(1,0,0)), f.x), mix(c3h(i + vec3(0,1,0)), c3h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(c3h(i + vec3(0,0,1)), c3h(i + vec3(1,0,1)), f.x), mix(c3h(i + vec3(0,1,1)), c3h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
  const lin1 = x => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  const hexLin = h => { if (Array.isArray(h)) return h; const n = parseInt(String(h).replace('#', ''), 16); return [lin1((n >> 16 & 255) / 255), lin1((n >> 8 & 255) / 255), lin1((n & 255) / 255)]; };
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mixc = (a, b, t) => { a = hexLin(a); b = hexLin(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

  // ---------------- material: MeshPhysical + bones + hand-made surface, tone mapped by world3d's litify ----------------
  function material(look = 'clay', o = {}) {
    o = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));     // an undefined option must not erase the look's default (NaN uniforms)
    const T = W3.THREE, L = { ...(LOOKS[look] || LOOKS.clay), ...o };
    const m = new T.MeshPhysicalMaterial({ color: o.col ? new T.Color(...hexLin(o.col)) : 0xffffff, vertexColors: o.vc ?? !o.col, roughness: L.rough,
      clearcoat: Math.max(0.001, L.coat), clearcoatRoughness: L.coatR ?? 0.1, sheen: L.sheen, sheenRoughness: L.sheenR ?? 0.5,
      sheenColor: o.col ? new T.Color(...hexLin(o.col)).lerp(new T.Color(1, 1, 1), 0.35) : new T.Color(1, 0.97, 0.92), envMapIntensity: o.env ?? 1 });
    const U = { uBone: { value: o.bones || [new T.Matrix4()] }, uBump: { value: L.bump }, uFreq: { value: L.freq }, uPrints: { value: L.prints },
      uSpeck: { value: L.speck }, uInk: { value: L.ink }, uBoilAmt: { value: o.boil ?? L.boil }, uGlow: { value: L.glow || 0 }, uWind: { value: o.wind || 0 },
      uBoil: W3.U.uBoil, uTime: W3.U.uTime };
    const NB = (o.bones || [0]).length;
    m.userData.clay = U;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = `uniform mat4 uBone[${NB}]; uniform float uBoil, uBoilAmt, uWind, uTime; attribute float aPart; attribute float aG; varying vec3 vRest; varying float vG;\n${NOISE}\n`
        + sh.vertexShader
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  mat4 cBM = uBone[int(aPart + 0.5)]; objectNormal = normalize(mat3(cBM) * objectNormal);`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  vRest = position; vG = aG; transformed = (cBM * vec4(transformed, 1.0)).xyz;
  transformed += objectNormal * (c3n(position * 7.0 + uBoil * 1.37) - 0.5) * uBoilAmt * (1.0 - aG);
  if (uWind > 0.0) { vec3 ip = vec3(0.0);
    #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
    #endif
    float hg = max(0.0, position.y), ph = uTime * 1.5 + ip.x * 0.37 + ip.z * 0.53; transformed.x += sin(ph) * hg * hg * uWind * 0.03; transformed.z += cos(ph * 0.8) * hg * hg * uWind * 0.02; }`);
      const FDECL = `uniform float uBump, uFreq, uPrints, uSpeck, uInk, uGlow, uBoil; varying vec3 vRest; varying float vG;\n${NOISE}
vec3 cBumpN(vec3 n, float h, float k){ vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)) * k; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * n - g); }\n`;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FDECL)
          .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= 0.94 + c3n(vRest * uFreq * 0.35 + 3.0) * 0.12;
  diffuseColor.rgb *= 1.0 - smoothstep(1.0 - uSpeck * 0.6, 1.0 - uSpeck * 0.2, c3n(vRest * 70.0)) * 0.3 * (1.0 - vG);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.1, vG);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uBump > 0.0 && vG < 0.5) { vec3 q = vRest * uFreq + floor(uBoil) * 0.013;
    float h = c3n(q) * 0.35 + c3n(q * 3.1 + 2.0) * 0.12;
    if (uPrints > 0.0) for (int i = 0; i < 3; i++) { vec3 c = vec3(c3h(vec3(float(i), 1.0, 7.0)), c3h(vec3(2.0, float(i), 3.0)), c3h(vec3(5.0, 4.0, float(i)))) - 0.5;
      float r = distance(vRest * 1.6, c * 2.4 + vec3(0.0, 1.2, 0.0)); h += sin(r * 70.0) * 0.012 * smoothstep(0.22, 0.03, r); }
    normal = cBumpN(normal, h, uBump); }`)
          .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
  material.clearcoat = max(material.clearcoat, vG); material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.03, vG);
  #endif`)
          .replace('#include <opaque_fragment>', `float cNdv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight = mix(outgoingLight, outgoingLight * 0.5, smoothstep(0.7, 0.98, 1.0 - cNdv) * uInk * (1.0 - vG));
  outgoingLight += diffuseColor.rgb * uGlow * (0.4 + 0.6 * pow(1.0 - cNdv, 2.0));
  #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'clay' + NB + look + (o.wind ? 'w' : '');
    W3.litify(m);
    return m;
  }
  function depthMaterial(bones) {                        // shadow pass that follows the bones
    const T = W3.THREE, d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), NB = bones.length, U = { uBone: { value: bones } };
    d.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
      sh.vertexShader = `uniform mat4 uBone[${NB}]; attribute float aPart;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed = (uBone[int(aPart + 0.5)] * vec4(transformed, 1.0)).xyz;`); };
    d.customProgramCacheKey = () => 'claydepth' + NB; return d;
  }

  // ---------------- builder ----------------
  function kit(ko = {}) {
    const T = W3.THREE, V = (x, y, z) => new T.Vector3(x, y, z), DT = ko.detail ?? 1;
    const SG = (seg, def) => (seg || def).map(v => Math.max(3, Math.round(v * DT)));   // detail: 0.5 = half the segments (scenery), 1 = hero
    const P = [], N = [], C = [], A = [], G = [], I = []; let base = 0;
    const bones = [], byName = {};
    const B = name => name == null ? 0 : (byName[name] ?? (() => { throw new Error('CLAY: unknown bone ' + name); })());
    const M = (o = {}) => { const at = o.at || [0, 0, 0], r = o.rot || [0, 0, 0], s = o.scale == null ? [1, 1, 1] : Array.isArray(o.scale) ? o.scale : [o.scale, o.scale, o.scale];
      return new T.Matrix4().compose(V(...at), new T.Quaternion().setFromEuler(new T.Euler(r[0], r[1], r[2], 'YXZ')), V(...s)); };
    const K = {
      bone(name, parent, pivot = [0, 0, 0]) { if (!bones.length) bones.push({ name: '_root', parent: -1, pivot: [0, 0, 0] }), byName._root = 0;
        byName[name] = bones.length; bones.push({ name, parent: parent == null ? 0 : B(parent), pivot }); return K; },
      add(bone, geo, o = {}) {
        if (!bones.length) bones.push({ name: '_root', parent: -1, pivot: [0, 0, 0] }), byName._root = 0;
        geo = geo.clone(); geo.applyMatrix4(M(o)); if (!geo.attributes.normal) geo.computeVertexNormals();
        const p = geo.attributes.position, nm = geo.attributes.normal, part = B(bone), col = o.col ?? '#ffffff', gl = o.gloss || 0;
        const fixed = typeof col === 'function' ? null : hexLin(col);
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); P.push(x, y, z); N.push(nm.getX(i), nm.getY(i), nm.getZ(i));
          const c = fixed || hexLin(col(x, y, z)); C.push(c[0], c[1], c[2]); A.push(part); G.push(gl); }
        if (geo.index) for (let i = 0; i < geo.index.count; i++) I.push(geo.index.getX(i) + base); else for (let i = 0; i < p.count; i++) I.push(i + base);
        base += p.count; return K;
      },
      // ellipsoid with radii r = [rx, ry, rz]; deform(x, y, z, [rx*x, ry*y, rz*z]) on the unit sphere -> new point
      ell(bone, r, o = {}) { const [w, h] = SG(o.seg, [24, 16]), g = new T.SphereGeometry(1, w, h), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let q = [x * r[0], y * r[1], z * r[2]]; if (o.deform) q = o.deform(x, y, z, q); p.setXYZ(i, ...q); }
        g.computeVertexNormals(); return K.add(bone, g, o); },
      sph(bone, r, o = {}) { return K.ell(bone, [r, r, r], o); },
      cap(bone, r, len, o = {}) { const g = new T.CapsuleGeometry(r, len, Math.max(2, Math.round(6 * DT)), SG(o.seg, [14])[0]); if (o.from) g.translate(0, len / 2 + r, 0); return K.add(bone, g, o); },
      cyl(bone, rt, rb, h, o = {}) { return K.add(bone, new T.CylinderGeometry(rt, rb, h, SG(o.seg, [20])[0], 1, !!o.open), o); },
      cone(bone, r, h, o = {}) { const g = new T.ConeGeometry(r, h, SG(o.seg, [16])[0], 4); if (o.round) { const p = g.attributes.position;   // soft cone: rounded tip and belly
          for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h + 0.5, k = 1 + 0.18 * Math.sin(y * Math.PI); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
        return K.add(bone, g, o); },
      torus(bone, R, r, o = {}) { const [a, b] = SG(o.seg, [24, 10]); return K.add(bone, new T.TorusGeometry(R, r, b, a, o.arc ?? Math.PI * 2), o); },
      lathe(bone, prof, o = {}) { const g = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), SG(o.seg, [28])[0]); g.computeVertexNormals(); return K.add(bone, g, o); },
      // a chain of overlapping lumps (tails, moustaches, hair, vines): pts = [[x, y, z, r], ...]; bone may be a function of index
      lumps(bone, pts, o = {}) { pts.forEach(([x, y, z, r], i) => K.ell(typeof bone === 'function' ? bone(i, pts.length) : bone, [r * (o.sx ?? 1), r * (o.sy ?? 1), r * (o.sz ?? 1)],
        { ...o, at: [x, y, z], col: typeof o.col === 'function' && o.col.length === 2 ? o.col(i, pts.length) : o.col, seg: o.seg || [14, 10] })); return K; },
      // a smooth tapered tube along a curve: pts = [[x,y,z], ...], radius r0 -> r1
      tube(bone, pts, r0, r1, o = {}) { const curve = new T.CatmullRomCurve3(pts.map(p => V(...p))), n = Math.max(4, Math.round((o.steps || 24) * DT)), g = new T.TubeGeometry(curve, n, 1, SG(o.seg, [12])[0], false);
        if (o.caps !== false) { const rA = typeof r0 === 'function' ? r0(0) : r0, rB = typeof r0 === 'function' ? r0(1) : r1; o.capEnds = [[pts[0], rA], [pts[pts.length - 1], rB]]; }
        const p = g.attributes.position, c = SG(o.seg, [12])[0] + 1;
        for (let i = 0; i <= n; i++) { const t = i / n, ctr = curve.getPointAt(t), rr = typeof r0 === 'function' ? r0(t) : r0 + (r1 - r0) * t; for (let j = 0; j < c; j++) { const k = i * c + j; const v = V(p.getX(k), p.getY(k), p.getZ(k)).sub(ctr).multiplyScalar(rr).add(ctr); p.setXYZ(k, v.x, v.y, v.z); } }
        g.computeVertexNormals(); K.add(bone, g, o);
        if (o.capEnds) for (const [p, r] of o.capEnds) if (r > 0.004) K.sph(bone, r, { ...o, at: p, rot: null, scale: null, seg: [(o.seg || [12])[0], 8] });
        return K; },
      build(bo = {}) {
        const geo = new T.BufferGeometry(), f = (a, n) => new T.Float32BufferAttribute(a, n);
        geo.setAttribute('position', f(P, 3)); geo.setAttribute('normal', f(N, 3)); geo.setAttribute('color', f(C, 3));
        geo.setAttribute('aPart', f(A, 1)); geo.setAttribute('aG', f(G, 1)); geo.setIndex(I); geo.computeBoundingSphere();
        if (!bones.length) bones.push({ name: '_root', parent: -1, pivot: [0, 0, 0] });
        if (bones.length > MAXB) throw new Error('CLAY: max ' + MAXB + ' bones');
        const mats = bones.map(() => new T.Matrix4());
        const mat = material(ko.look || 'clay', { ...ko, bones: mats, vc: true, col: null });
        const mesh = new T.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = bones.length <= 1;
        if (bones.length > 1) mesh.customDepthMaterial = depthMaterial(mats);
        const root = new T.Group(); root.add(mesh); root.scale.setScalar(bo.size ?? 1); root.mesh = mesh;
        const sp = () => ({ v: 0, w: 0 }), mk3 = v => [{ v, w: 0 }, { v, w: 0 }, { v, w: 0 }];
        root.userData.clay = { bones, byName, mats, geo, mat, tris: I.length / 3, t: Math.random() * 9, ph: 0, act: 'idle', ao: {}, blink: 2,
          st: bones.map(() => ({ r: mk3(0), p: mk3(0), s: mk3(1), tr: [0, 0, 0], tp: [0, 0, 0], ts: [1, 1, 1], k: 160, z: 0.42 })),
          tmp: { a: new T.Matrix4(), b: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), v: new T.Vector3(), s: new T.Vector3(), o: new T.Vector3() } };
        if (bones.length > 1) { chars.add(root); hook(); }
        tick(root, 0); return root;
      },
      geometry() { return K.build().mesh.geometry; },
      get tris() { return I.length / 3; },
    };
    K.props = { ss, mix: mixc };
    return K;
  }

  // ---------------- springs + matrices ----------------
  const chars = new Set(); let hooked = false;
  function hook() { if (hooked) return; hooked = true; W3.onFrame(dt => { for (const r of chars) { if (!r.parent && !r.userData.keep) continue; tick(r, dt); } }); }
  function step(s, target, k, z, dt) { const h = dt / 2; for (let i = 0; i < 2; i++) { s.w += (k * (target - s.v) - 2 * z * Math.sqrt(k) * s.w) * h; s.v += s.w * h; } return s.v; }
  function pose(root, name, o = {}) { const U = root.userData.clay, i = U.byName[name]; if (i == null) return; const S = U.st[i];
    if (o.rot) S.tr = o.rot; if (o.pos) S.tp = o.pos; if (o.scl) S.ts = typeof o.scl === 'number' ? [o.scl, o.scl, o.scl] : o.scl; if (o.k) S.k = o.k; if (o.z) S.z = o.z;
    if (o.snap) for (let a = 0; a < 3; a++) { S.r[a].v = S.tr[a]; S.p[a].v = S.tp[a]; S.s[a].v = S.ts[a]; } }
  function tick(root, dt) {
    const U = root.userData.clay, m = U.tmp; dt = Math.min(dt, 0.05); U.t += dt;
    if (U.bones.length > 1 && dt > 0) critter(root, dt);
    for (let i = 1; i < U.bones.length; i++) {
      const b = U.bones[i], S = U.st[i], pv = b.pivot;
      for (let a = 0; a < 3; a++) { step(S.r[a], S.tr[a], S.k, S.z, dt); step(S.p[a], S.tp[a], S.k, S.z, dt); step(S.s[a], S.ts[a], S.k, S.z, dt); }
      m.q.setFromEuler(m.e.set(S.r[0].v, S.r[1].v, S.r[2].v, 'YXZ'));
      m.a.compose(m.v.set(pv[0] + S.p[0].v, pv[1] + S.p[1].v, pv[2] + S.p[2].v), m.q, m.s.set(S.s[0].v, S.s[1].v, S.s[2].v));
      m.a.multiply(m.b.makeTranslation(-pv[0], -pv[1], -pv[2]));
      U.mats[i].multiplyMatrices(U.mats[b.parent], m.a);
    }
  }

  // ---------------- critter actions: procedural, springy, by bone name ----------------
  function act(root, name, o = {}) { const U = root.userData.clay; if (U.act !== name) { U.act = name; U.actT = 0; } U.ao = o; }
  function critter(root, dt) {
    const U = root.userData.clay, has = n => U.byName[n] != null, P = (n, o) => has(n) && pose(root, n, o);
    const t = U.t, a = U.act, sp = U.ao.speed ?? 1; U.actT = (U.actT || 0) + dt;
    if (a === 'run') U.ph += dt * 9.5 * sp; else U.ph += dt * 2;
    const s = Math.sin(U.ph), c = Math.cos(U.ph), b = Math.abs(s), br = Math.sin(t * 2.3);
    const tails = ['tail1', 'tail2', 'tail3', 'tail4'].filter(has);
    // blink
    U.blink -= dt; const bl = U.blink < 0.12 ? 0.12 : 1; if (U.blink < 0) U.blink = 1.8 + Math.random() * 2.6;
    const eyes = a === 'hit' ? 0.25 : a === 'sleep' ? 0.1 : a === 'cheer' ? 0.55 : bl;
    for (const e of ['eyeL', 'eyeR']) P(e, { scl: [1, eyes, 1], k: 900, z: 0.7 });
    if (a === 'run') {                       // a bouncy cartoon gallop that reads from any side, including straight behind
      const st = Math.sin(U.ph * 2 - 0.6), up = Math.max(0, st), dn = Math.max(0, -st);   // two footfalls per stride: up = airborne, dn = squash on contact
      P('body', { rot: [0.2, 0.12 * s, 0.16 * s], pos: [0.05 * s, 0.2 * up, 0], scl: [1 + 0.07 * dn - 0.03 * up, 1 - 0.09 * dn + 0.07 * up, 1 + 0.07 * dn], k: 420, z: 0.45 });
      P('head', { rot: [-0.1 + 0.14 * dn, -0.1 * s, -0.14 * s], pos: [0, -0.04 * dn, 0], k: 260, z: 0.35 });
      P('legL', { rot: [-1.1 * s, 0, -0.12 - 0.1 * Math.max(0, s)], pos: [0, 0.07 * Math.max(0, -s), 0], k: 800, z: 0.6 });
      P('legR', { rot: [1.1 * s, 0, 0.12 + 0.1 * Math.max(0, -s)], pos: [0, 0.07 * Math.max(0, s), 0], k: 800, z: 0.6 });
      P('armL', { rot: [1.1 * s, 0, -0.55 - 0.25 * b], k: 520, z: 0.45 }); P('armR', { rot: [-1.1 * s, 0, 0.55 + 0.25 * b], k: 520, z: 0.45 });
      P('earL', { rot: [-0.5 + 0.35 * dn, 0, -0.15 - 0.2 * up], k: 110, z: 0.22 }); P('earR', { rot: [-0.5 + 0.35 * dn, 0, 0.15 + 0.2 * up], k: 110, z: 0.22 });
      tails.forEach((n, i) => P(n, { rot: [0.06 + 0.07 * dn - 0.04 * up, 0.2 * Math.sin(U.ph - i * 0.8), 0.08 * Math.sin(U.ph - i * 0.8)], k: 160, z: 0.35 }));   // segments chain: keep each small
      P('mouth', { scl: [1, 1.4 + 0.4 * up, 1] });
    } else if (a === 'jump') {
      const k = Math.min(1, U.actT * 6);
      P('body', { rot: [-0.1, 0, 0], pos: [0, 0, 0], scl: [0.94, 1.1, 0.94], k: 220, z: 0.4 });
      P('head', { rot: [-0.25, 0, 0] });
      P('legL', { rot: [-0.9 * k, 0, 0], k: 400 }); P('legR', { rot: [-0.5 * k, 0, 0], k: 400 });
      P('armL', { rot: [-0.6, 0, -1.6 * k], k: 300 }); P('armR', { rot: [-0.6, 0, 1.6 * k], k: 300 });
      P('earL', { rot: [-0.8, 0, -0.25], k: 90, z: 0.28 }); P('earR', { rot: [-0.8, 0, 0.25], k: 90, z: 0.28 });
      tails.forEach((n, i) => P(n, { rot: [-0.45 - 0.1 * i, 0, 0], k: 110, z: 0.3 }));
      P('mouth', { scl: [1.2, 1.8, 1] });
    } else if (a === 'hit') {
      P('body', { rot: [-0.3, 0, 0.1], scl: [1.12, 0.88, 1.12], k: 300, z: 0.3 }); P('head', { rot: [-0.35, 0.2, 0.15] });
      P('armL', { rot: [-1.2, 0, -1.2] }); P('armR', { rot: [-1.2, 0, 1.2] }); P('legL', { rot: [0.4, 0, -0.3] }); P('legR', { rot: [-0.4, 0, 0.3] });
      P('earL', { rot: [0.3, 0, -0.6], k: 80, z: 0.2 }); P('earR', { rot: [0.3, 0, 0.6], k: 80, z: 0.2 });
      tails.forEach((n, i) => P(n, { rot: [-0.6, 0.4 * Math.sin(t * 20 - i), 0] }));
      P('mouth', { scl: [1.4, 2.2, 1] });
    } else if (a === 'cheer') {
      const h = Math.abs(Math.sin(t * 7));
      P('body', { pos: [0, 0.12 * h, 0], scl: [1, 1 + 0.06 * h, 1], rot: [0, 0, 0.08 * Math.sin(t * 3.5)], k: 300 });
      P('head', { rot: [-0.2, 0.25 * Math.sin(t * 3.5), 0] });
      P('armL', { rot: [0, 0, -2.5 + 0.35 * Math.sin(t * 12)], k: 400 }); P('armR', { rot: [0, 0, 2.5 - 0.35 * Math.sin(t * 12 + 1)], k: 400 });
      P('legL', { rot: [0, 0, 0] }); P('legR', { rot: [0, 0, 0] });
      P('earL', { rot: [0.1, 0, -0.2 * h], k: 120 }); P('earR', { rot: [0.1, 0, 0.2 * h], k: 120 });
      tails.forEach((n, i) => P(n, { rot: [-0.2, 0.6 * Math.sin(t * 14 - i * 0.8), 0], k: 200 }));
      P('mouth', { scl: [1.3, 1.9, 1] });
    } else if (a === 'sleep') {
      P('body', { rot: [0.25, 0, 0], scl: [1 + 0.03 * br, 1 - 0.03 * br, 1], k: 60 }); P('head', { rot: [0.5, 0, 0.3], k: 40 });
      P('earL', { rot: [0.3, 0, -0.5], k: 40 }); P('earR', { rot: [0.3, 0, 0.5], k: 40 }); P('armL', { rot: [0.3, 0, 0.1] }); P('armR', { rot: [0.3, 0, -0.1] });
      tails.forEach((n, i) => P(n, { rot: [0.1, 0.5, 0], k: 40 }));
    } else {   // idle: breathe, look around, flick ears, wag
      const look = Math.sin(t * 0.7) * 0.35 + Math.sin(t * 1.9) * 0.08, fl = Math.max(0, Math.sin(t * 1.3) - 0.92) * 9;
      P('body', { rot: [0, 0, 0.02 * Math.sin(t * 0.9)], pos: [0, 0, 0], scl: [1 - 0.012 * br, 1 + 0.022 * br, 1 - 0.012 * br], k: 120, z: 0.6 });
      P('head', { rot: [0.05 * Math.sin(t * 1.1), look, 0.08 * Math.sin(t * 0.8)], k: 90, z: 0.5 });
      P('armL', { rot: [0.08 * br, 0, -0.08], k: 120 }); P('armR', { rot: [0.08 * br, 0, 0.08], k: 120 }); P('legL', { rot: [0, 0, 0] }); P('legR', { rot: [0, 0, 0] });
      P('earL', { rot: [-0.05 - 0.4 * fl, 0, -0.06], k: 300, z: 0.3 }); P('earR', { rot: [-0.05, 0, 0.06 + 0.05 * br], k: 120, z: 0.3 });
      tails.forEach((n, i) => P(n, { rot: [0.05 * br, 0.35 * Math.sin(t * 2.6 - i * 0.9), 0], k: 120, z: 0.35 }));
      P('mouth', { scl: [1, 1, 1] });
    }
  }

  // ---------------- instancing props ----------------
  function scatter(K, list, o = {}) {
    const T = W3.THREE, src = K.build(), geo = src.mesh.geometry;
    const mat = material(o.look || 'clay', { ...o, vc: true, col: null, wind: o.wind || 0 });
    const im = new T.InstancedMesh(geo, mat, list.length), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    list.forEach((p, i) => { const s = p.s ?? 1; m4.compose(new T.Vector3(p.x, p.y ?? 0, p.z), q.setFromEuler(e.set(0, p.ry ?? Math.random() * 6.28, 0)), new T.Vector3(s, s * (p.sy ?? 1), s)); im.setMatrixAt(i, m4); });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; return im;
  }
  return { kit, material, act, pose, scatter, LOOKS, hexLin, ss, mix: mixc, get W3() { return W3; } };   // CLAY.W3: for recipe files outside the game's scope
})();
