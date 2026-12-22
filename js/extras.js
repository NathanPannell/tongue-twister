// EXTRAS (Tongue Twister): WORLD.fruit (juicy pickup: mango, berry cluster, banana) + WORLD.water (muddy rising flood).
// Plain script, loaded after world.js. Patches WORLD.fruit / WORLD.water / WORLD.pose. Never throws.
(function () {
  try {
    if (!window.WORLD) return;
    var C = {}, warned = 0;
    function warn(e) { if (!warned) { warned = 1; try { console.warn('EXTRAS', e); } catch (_) {} } }
    function U(W3) { return (W3 && W3.U && W3.U.uTime) || C.uTime || (C.uTime = { value: 0 }); }
    function toy(W3, key, col) { if (C[key]) return C[key]; var m;
      try { m = W3.mat && W3.mat.toy ? W3.mat.toy(col) : null; } catch (e) { m = null; }
      if (!m) m = new W3.THREE.MeshLambertMaterial({ color: col });
      return C[key] = m; }
    function basic(W3, key, col, o) { if (C[key]) return C[key]; var T = W3.THREE; o = o || {};
      var m = new T.MeshBasicMaterial({ color: col, transparent: !!o.op, opacity: o.op || 1, depthWrite: !o.op, side: o.side || T.FrontSide });
      if (o.add) m.blending = T.AdditiveBlending; return C[key] = m; }

    // merge parts {geo, m: Matrix4, col} into one vertex-coloured geometry: one draw call per fruit
    function merge(W3, parts) { var T = W3.THREE, P = [], N = [], Cc = [], c = new T.Color(), L = new T.Color(), lin = !(T.ColorManagement && T.ColorManagement.enabled);
      for (var i = 0; i < parts.length; i++) { var q = parts[i], g = q.geo.index ? q.geo.toNonIndexed() : q.geo.clone(); g.applyMatrix4(q.m);
        if (!g.attributes.normal) g.computeVertexNormals();
        var pa = g.attributes.position, na = g.attributes.normal; if (typeof q.col !== 'function') c.set(q.col);
        for (var k = 0; k < pa.count; k++) { P.push(pa.getX(k), pa.getY(k), pa.getZ(k)); N.push(na.getX(k), na.getY(k), na.getZ(k));
          var cc = typeof q.col === 'function' ? c.set(q.col(pa.getX(k), pa.getY(k), pa.getZ(k))) : c; if (lin) { L.copy(cc).convertSRGBToLinear(); Cc.push(L.r, L.g, L.b); } else Cc.push(cc.r, cc.g, cc.b); } }
      var out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
      out.setAttribute('color', new T.Float32BufferAttribute(Cc, 3)); out.computeBoundingSphere(); return out; }
    function M4(W3, x, y, z, rx, ry, rz, sx, sy, sz) { var T = W3.THREE; return new T.Matrix4().compose(new T.Vector3(x || 0, y || 0, z || 0),
      new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz)); }
    function vcMat(W3, key, o) { if (C[key]) return C[key]; var m = null; o = o || {};
      try { m = W3.mat && W3.mat.toy ? W3.mat.toy('#ffffff', { vc: true, rough: o.rough == null ? 0.3 : o.rough, coat: 1 }) : null; } catch (e) { m = null; }
      if (!m) m = new W3.THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
      return C[key] = m; }
    // soft warm pulsing glow disc behind the fruit (additive, no depth write)
    function haloMat(W3) { if (C.halo) return C.halo; var T = W3.THREE;
      return C.halo = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        uniforms: { uTime: U(W3), uC: { value: new T.Color('#ffc24a') } },
        vertexShader: 'varying vec2 vU; varying float vP; void main(){ vU = uv - 0.5; vP = modelMatrix[3].x * 1.7 + modelMatrix[3].y * 0.9; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uC; uniform float uTime; varying vec2 vU; varying float vP; void main(){ float d = length(vU) * 2.0; float core = exp(-d * d * 3.2); float ring = exp(-pow((d - 0.7) * 7.0, 2.0)) * 0.35; float pu = 0.8 + 0.2 * sin(uTime * 3.0 + vP); gl_FragColor = vec4(uC, (core * 0.75 + ring) * pu * smoothstep(1.0, 0.8, d)); }' }); }

    // ---------------- FRUIT ----------------
    function SG(W3, r, w, h) { var k = 'sg' + r + '_' + (w || 18); return C[k] || (C[k] = new W3.THREE.SphereGeometry(r, w || 18, h || 14)); }
    function CG(W3, a, b2, h) { var k = 'cg' + a + b2 + h; return C[k] || (C[k] = new W3.THREE.CylinderGeometry(a, b2, h, 6)); }
    var ss = function (a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    function mixc(W3, a, b, k) { return new W3.THREE.Color(a).lerp(new W3.THREE.Color(b), k); }
    function glintP(W3, x, y, z, s) { return { geo: SG(W3, 0.05, 8, 6), m: M4(W3, x, y, z, 0, 0, -0.5, s * 1.3, s * 0.7, s * 0.4), col: '#ffffff' }; }
    function leafP(W3, x, y, z, rz, s) { return { geo: SG(W3, 0.1, 10, 6), m: M4(W3, x, y, z, 0.4, 0, rz, 2.4 * s, 0.35 * s, 1.0 * s),
      col: function (px, py, pz) { return Math.abs(pz - z) < 0.015 ? '#a6e04a' : '#2f9a34'; } }; }
    function mango(W3) { return [
      { geo: SG(W3, 0.4, 22, 16), m: M4(W3, 0, 0, 0, 0, 0, -0.25, 0.85, 1.0, 0.8), col: function (x, y) { return mixc(W3, mixc(W3, '#ffc21a', '#ff8a00', ss(-0.35, -0.05, y)), '#ff2d1f', ss(-0.05, 0.3, y + x * 0.4) * 0.9); } },
      { geo: CG(W3, 0.025, 0.035, 0.14), m: M4(W3, 0.06, 0.42, 0, 0, 0, -0.25), col: '#5a3a1a' },
      leafP(W3, 0.22, 0.47, 0, 0.5, 1), glintP(W3, -0.16, 0.16, 0.3, 1.5), glintP(W3, -0.22, 0.02, 0.28, 0.6)]; }
    function berries(W3) { var cols = ['#e0245e', '#b0174a', '#ff3d6a', '#8e1a5a', '#ff5a5a', '#c81f6a'], out = [];
      var P = [[0, 0.14, 0.06], [-0.2, -0.02, 0.1], [0.2, -0.02, 0.1], [0, -0.2, 0.14], [-0.11, 0.02, -0.13], [0.13, 0.04, -0.12]];
      for (var i = 0; i < P.length; i++) { out.push({ geo: SG(W3, 0.17, 16, 12), m: M4(W3, P[i][0], P[i][1], P[i][2]), col: cols[i] });
        if (P[i][2] > 0) out.push(glintP(W3, P[i][0] - 0.06, P[i][1] + 0.07, P[i][2] + 0.14, 0.75)); }
      out.push({ geo: CG(W3, 0.02, 0.025, 0.22), m: M4(W3, 0, 0.33, 0), col: '#4f7a22' });
      out.push(leafP(W3, -0.15, 0.4, 0, -0.5, 0.9), leafP(W3, 0.15, 0.4, 0, 0.5, 0.9)); return out; }
    function banana(W3) { var T = W3.THREE, pts = [], cv;
      for (var i = 0; i <= 8; i++) { var a = -1.05 + i / 8 * 2.1; pts.push(new T.Vector3(Math.sin(a) * 0.5, 0.25 - Math.cos(a) * 0.5, 0)); }
      var tg = C.banG; if (!tg) { tg = C.banG = new T.TubeGeometry(cv = new T.CatmullRomCurve3(pts), 24, 0.16, 10, false); var pa = tg.attributes.position, rs = 11;
        for (var k = 0; k < pa.count; k++) { var u = Math.floor(k / rs) / 24, f = 0.22 + 0.78 * Math.pow(Math.sin(Math.PI * u), 0.5), p = cv.getPoint(u);
          pa.setXYZ(k, p.x + (pa.getX(k) - p.x) * f, p.y + (pa.getY(k) - p.y) * f, p.z + (pa.getZ(k) - p.z) * f); }
        tg.computeVertexNormals(); }
      return [{ geo: tg, m: M4(W3), col: function (x, y, z) { return x > 0.36 ? mixc(W3, '#ffd83a', '#7fae2a', ss(0.36, 0.44, x)) : x < -0.4 ? '#4a2a14' : (Math.sin(x * 37 + y * 23) * Math.sin(y * 41 - z * 29) > 0.85 ? '#c9902a' : '#ffd83a'); } },
        { geo: CG(W3, 0.035, 0.045, 0.14), m: M4(W3, pts[8].x + 0.03, pts[8].y, 0, 0, 0, -0.9), col: '#6a8a28' },
        glintP(W3, -0.12, -0.17, 0.15, 1.3), glintP(W3, 0.1, -0.2, 0.15, 0.7)]; }
    var KINDS = [mango, berries, banana];
    function fruit(W3, CLAY, kind) {
      try { var T = W3.THREE, g = new T.Group(), b;
        var k = kind == null ? Math.floor(Math.random() * KINDS.length) : ((kind | 0) % KINDS.length + KINDS.length) % KINDS.length;
        var geo = C['fg' + k] || (C['fg' + k] = merge(W3, KINDS[k](W3)));
        b = new T.Mesh(geo, vcMat(W3, 'fruitMat')); b.frustumCulled = false; g.add(b);
        var halo = new T.Mesh(C.haloG || (C.haloG = new T.PlaneGeometry(2.4, 2.4)), haloMat(W3)); halo.position.z = -0.4; halo.renderOrder = 2; g.add(halo);
        b.scale.setScalar(1.3);
        g.userData = { kind: 'fruit', fk: k, b: b, halo: halo, ph: Math.random() * 6.28 }; return g;
      } catch (e) { warn(e); return null; }
    }
    function poseFruit(g, o) { var w = g.userData, t = (o && +o.t) || 0, b = w.b; if (!b) return;
      var bo = Math.sin(t * 2.6 + w.ph);
      b.rotation.y = Math.sin(t * 1.2 + w.ph) * 0.6; b.rotation.z = Math.sin(t * 1.7 + w.ph) * 0.15;
      var sq = 0.06 * Math.max(0, -bo); b.scale.set(1.3 * (1 + sq), 1.3 * (1 - sq + 0.04 * Math.max(0, bo)), 1.3 * (1 + sq));
      w.halo.scale.setScalar(1 + 0.08 * Math.sin(t * 3 + w.ph));
      g.scale.setScalar(1);  // the game enlarges the aimed fruit after pose; reset so it doesn't stick
    }

    // ---------------- WATER ----------------
    var WCOL = { mud: '#6b5a33', deep: '#3b3420', lite: '#a8955a', foam: '#efe4c4', olive: '#5d6431' };
    var TRUNK = { x: 0, z: -7.3, r: 5.0 };
    function water(W3, CLAY) {
      try { var T = W3.THREE, g = new T.Group(), ut = U(W3), col = function (h) { return new T.Color(h); };
        var uni = { uTime: ut, uMud: { value: col(WCOL.mud) }, uDeep: { value: col(WCOL.deep) }, uLite: { value: col(WCOL.lite) }, uFoam: { value: col(WCOL.foam) }, uOl: { value: col(WCOL.olive) },
          uTr: { value: new T.Vector3(TRUNK.x, TRUNK.z, TRUNK.r) } };
        var top = new T.Mesh(new T.PlaneGeometry(90, 66, 60, 44).rotateX(-Math.PI / 2).translate(0, 0, -27), new T.ShaderMaterial({
          transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: uni,
          vertexShader: 'uniform float uTime; varying vec3 vW; varying float vH;\n' +
            'void main(){ vec3 p = position; float t = uTime;\n' +
            ' float h = sin(p.x*0.55 + t*1.7)*0.12 + sin(p.z*0.7 - t*1.3 + p.x*0.2)*0.1 + sin((p.x+p.z)*1.3 + t*2.6)*0.05;\n' +
            ' p.y += h; vH = h; vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: 'uniform float uTime; uniform vec3 uMud, uDeep, uLite, uFoam, uOl, uTr; varying vec3 vW; varying float vH;\n' +
            'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }\n' +
            'float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x), mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x), f.y); }\n' +
            'void main(){ float t = uTime; vec2 q = vW.xz;\n' +
            ' float n = vn(q*0.35 + vec2(t*0.25, t*0.1)) * 0.6 + vn(q*1.1 - vec2(t*0.4, -t*0.2)) * 0.4;\n' +
            ' vec3 c = mix(uDeep, uMud, smoothstep(0.2, 0.8, n)); c = mix(c, uOl, smoothstep(0.55, 0.9, vn(q*0.18 + t*0.05)) * 0.5);\n' +
            ' c += uLite * smoothstep(0.08, 0.2, vH) * 0.35;\n' +
            ' float rip = sin(length(q - vec2(-6.0, 4.0))*2.2 - t*3.0) * sin(length(q - vec2(7.0, -2.0))*1.8 - t*2.4);\n' +
            ' c += uLite * smoothstep(0.75, 0.95, rip) * 0.25;\n' +
            ' float d = length(vec2(q.x - uTr.x, q.y - uTr.y)) - uTr.z;\n' +
            ' float fo = smoothstep(1.4, 0.0, d + vn(q*2.5 + t)*0.8) * step(-0.4, d);\n' +
            ' float fo2 = smoothstep(0.8, 1.0, vn(q*1.6 + vec2(t*0.6, 0.0))) * 0.6;\n' +
            ' c = mix(c, uFoam, clamp(fo + fo2*0.5, 0.0, 1.0));\n' +
            ' float a = 0.86 + fo*0.14; if (!gl_FrontFacing) { c = mix(c, uDeep * 0.9, 0.55); a = 0.93; }\n' +
            ' gl_FragColor = vec4(c, a); }' }));
        top.frustumCulled = false; top.renderOrder = 3; g.add(top);
        // the muddy body below the surface: you see this wall when the flood is above the camera
        var bm = new T.MeshBasicMaterial({ color: '#4a3a22', transparent: true, opacity: 0.88, depthWrite: false, side: T.DoubleSide });
        var body = new T.Mesh(new T.BoxGeometry(90, 60, 66).translate(0, -30.05, -27), bm); body.frustumCulled = false; body.renderOrder = 2; g.add(body);
        // debris: a leaf and a twig bobbing on the surface
        var deb = [];
        var lf = new T.Mesh(new T.SphereGeometry(0.4, 10, 6), toy(W3, 'dleaf', '#4f8a2a')); lf.scale.set(1.6, 0.18, 0.8); g.add(lf); deb.push({ m: lf, x: -5, z: -2, s: 0.4, p: 0 });
        var tw = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 2.6, 6), toy(W3, 'dtwig', '#5b3a1e')); tw.rotation.z = Math.PI / 2; var tg = new T.Group(); tg.add(tw); g.add(tg); deb.push({ m: tg, x: 6, z: -4, s: -0.3, p: 2 });
        var lf2 = new T.Mesh(new T.SphereGeometry(0.3, 10, 6), toy(W3, 'dleaf2', '#8a9a2a')); lf2.scale.set(1.5, 0.18, 0.8); g.add(lf2); deb.push({ m: lf2, x: 2, z: 1.5, s: 0.25, p: 4 });
        g.userData = { kind: 'water', deb: deb, top: top };
        return g;
      } catch (e) { warn(e); return null; }
    }
    function wave(x, z, t) { return Math.sin(x * 0.55 + t * 1.7) * 0.12 + Math.sin(z * 0.7 - t * 1.3 + x * 0.2) * 0.1; }
    function poseWater(g, o) { var w = g.userData, t = (o && +o.t) || 0; if (!w.deb) return;
      if (C.uTime && !(window.W3 && W3.U && W3.U.uTime)) C.uTime.value = t;
      for (var i = 0; i < w.deb.length; i++) { var d = w.deb[i], x = ((d.x + t * d.s + 12) % 24 + 24) % 24 - 12;
        d.m.position.set(x, wave(x, d.z, t) + 0.05, d.z); d.m.rotation.y = t * 0.3 + d.p; d.m.rotation.x = Math.sin(t * 2 + d.p) * 0.12; d.m.rotation.z = Math.cos(t * 1.7 + d.p) * 0.1; } }


    // ---------------- GOAL: golden sun-flower at the canopy top ----------------
    function goal(W3, CLAY) {
      try { var T = W3.THREE, g = new T.Group(), parts = [], i;
        var petal = new T.SphereGeometry(0.5, 12, 8);
        for (i = 0; i < 14; i++) { var a = i / 14 * Math.PI * 2;
          parts.push({ geo: petal, m: M4(W3, Math.cos(a) * 1.55, Math.sin(a) * 1.55, -0.1, 0, 0, a, 1.9, 0.62, 0.22),
            col: function (x, y) { return mixc(W3, '#d84a00', '#ffa000', ss(0.9, 2.6, Math.hypot(x, y))); } }); }
        for (i = 0; i < 14; i++) { var a2 = (i + 0.5) / 14 * Math.PI * 2;
          parts.push({ geo: petal, m: M4(W3, Math.cos(a2) * 1.35, Math.sin(a2) * 1.35, -0.25, 0, 0, a2, 1.6, 0.55, 0.2), col: '#b83400' }); }
        parts.push({ geo: new T.SphereGeometry(1.0, 24, 14), m: M4(W3, 0, 0, 0.05, 0, 0, 0, 1, 1, 0.38),
          col: function (x, y, z) { var r = Math.hypot(x, y), sd = Math.sin(x * 22) * Math.sin(y * 22) > 0.3; return r > 0.88 ? '#b8560c' : sd && r > 0.45 ? '#e0861a' : mixc(W3, '#fff6a0', '#ffb81a', ss(0.0, 0.8, r)); } });
        parts.push({ geo: CG(W3, 0.18, 0.24, 3.0), m: M4(W3, 0, -2.2, -0.4), col: '#4f9a2a' });
        parts.push(leafP(W3, -0.6, -2.7, -0.3, -0.5, 3.2), leafP(W3, 0.6, -3.1, -0.3, 0.5, 3.2));
        parts.push({ geo: SG(W3, 0.05, 8, 6), m: M4(W3, -0.35, 0.4, 0.42, 0, 0, -0.6, 5, 2.4, 1), col: '#fff6c8' });
        var head = new T.Group(); g.add(head);
        var fl = new T.Mesh(C.goalG || (C.goalG = merge(W3, parts)), vcMat(W3, 'goalMat', { rough: 0.35 })); fl.frustumCulled = false; head.add(fl);
        // big warm halo behind the head
        var core = new T.Mesh(new T.PlaneGeometry(2.6, 2.6), haloMat(W3)); core.position.z = 0.5; core.renderOrder = 4; head.add(core);
        var hm = haloMat(W3), halo = new T.Mesh(new T.PlaneGeometry(11, 11), hm); halo.position.z = -0.6; halo.scale.setScalar(1.2); halo.renderOrder = 2; g.add(halo);
        // soft light shaft falling down the trunk from the flower
        var shM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uTime: U(W3) },
          vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'uniform float uTime; varying vec2 vU; void main(){ float x = abs(vU.x - 0.5) * 2.0; float a = (1.0 - x * x) * pow(vU.y, 1.6) * (0.75 + 0.25 * sin(uTime * 1.5 + vU.y * 6.0)); gl_FragColor = vec4(vec3(1.0, 0.85, 0.45), a * 0.32); }' });
        var shaft = new T.Mesh(new T.PlaneGeometry(4.5, 30).translate(0, -15, 0), shM); shaft.position.z = -0.8; shaft.renderOrder = 1; shaft.frustumCulled = false; g.add(shaft);
        // sparkles orbiting the head
        var N = 40, sp = new Float32Array(N * 3), ph = new Float32Array(N);
        for (i = 0; i < N; i++) { var r = 2.2 + Math.random() * 2.2, aa = Math.random() * 6.28; sp[i * 3] = Math.cos(aa) * r; sp[i * 3 + 1] = Math.sin(aa) * r; sp[i * 3 + 2] = Math.random() * 0.8; ph[i] = Math.random() * 6.28; }
        var pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(sp, 3)); pg.setAttribute('aPh', new T.BufferAttribute(ph, 1));
        var pm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: U(W3), uPx: { value: (W3.renderer && W3.renderer.getPixelRatio ? W3.renderer.getPixelRatio() : 2) * 60 } },
          vertexShader: 'uniform float uTime, uPx; attribute float aPh; varying float vA; void main(){ float t = uTime * 0.4 + aPh; vec3 p = position; float c = cos(uTime*0.25), s = sin(uTime*0.25); p.xy = mat2(c,-s,s,c) * p.xy; p.y += sin(t*2.0)*0.3; vA = 0.5 + 0.5 * sin(uTime * 3.0 + aPh * 5.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (0.6 + vA) / -mv.z; gl_Position = projectionMatrix * mv; }',
          fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float st = max(0.0, 1.0 - abs(d.x) * 9.0) * max(0.0, 1.0 - abs(d.y) * 2.2) + max(0.0, 1.0 - abs(d.y) * 9.0) * max(0.0, 1.0 - abs(d.x) * 2.2); float a = (exp(-r * r * 30.0) + st) * vA; gl_FragColor = vec4(1.0, 0.92, 0.6, a); }' });
        var pts = new T.Points(pg, pm); pts.frustumCulled = false; pts.renderOrder = 3; g.add(pts);
        g.userData = { kind: 'goal', head: head, halo: halo, shaft: shaft }; return g;
      } catch (e) { warn(e); return null; }
    }
    function poseGoal(g, o) { var w = g.userData, t = (o && +o.t) || 0; if (!w.head) return;
      w.head.rotation.z = t * 0.25; var p = 1 + 0.05 * Math.sin(t * 2.2); w.head.scale.setScalar(p);
      w.head.rotation.x = Math.sin(t * 0.9) * 0.08; w.halo.scale.setScalar(1 + 0.12 * Math.sin(t * 2.2)); }

    // ---------------- SUNBEAM: sunlit resting branch with a warm shaft and motes ----------------
    function sunbeam(W3, CLAY) {
      try { var T = W3.THREE, g = new T.Group(), i;
        var geo = C.sbG || (C.sbG = merge(W3, [
          { geo: new T.CylinderGeometry(0.28, 0.4, 3.4, 10), m: M4(W3, 0, 0, 0, 0, 0, Math.PI / 2 - 0.08), col: function (x, y, z) { return y > 0.18 ? '#8ab84a' : (Math.sin(x * 9 + z * 5) > 0.6 ? '#6a3c20' : '#8a5530'); } },
          { geo: new T.CylinderGeometry(0.1, 0.16, 0.9, 6), m: M4(W3, 0.9, 0.35, 0, 0, 0, -0.7), col: '#7a4a2a' },
          leafP(W3, 1.25, 0.72, 0, -0.3, 2.2), leafP(W3, -1.55, 0.22, 0.1, 0.4, 2.0), leafP(W3, 0.55, 0.62, -0.2, 0.6, 1.6)]));
        var br = new T.Mesh(geo, vcMat(W3, 'sbMat', { rough: 0.6 })); br.frustumCulled = false; g.add(br);
        var uA = { value: 0.35 };
        var shM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uTime: U(W3), uA: uA },
          vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'uniform float uTime, uA; varying vec2 vU; void main(){ float e = sin(vU.x * 3.14159); float a = e * e * smoothstep(0.0, 0.25, vU.y) * smoothstep(1.0, 0.55, vU.y) * (0.8 + 0.2 * sin(uTime * 1.7 + vU.y * 5.0 + vU.x * 9.0)); gl_FragColor = vec4(1.0, 0.82, 0.42, a * uA); }' });
        var cone = new T.Mesh(new T.CylinderGeometry(0.5, 1.8, 7, 20, 1, true).translate(0, 3.3, 0), shM); cone.rotation.z = -0.25; cone.position.set(0.4, 0.2, -0.2); cone.frustumCulled = false; cone.renderOrder = 2; g.add(cone);
        var N = 24, sp = new Float32Array(N * 3), ph = new Float32Array(N);
        for (i = 0; i < N; i++) { sp[i * 3] = (Math.random() - 0.5) * 2.6; sp[i * 3 + 1] = Math.random() * 5; sp[i * 3 + 2] = (Math.random() - 0.5) * 1.2; ph[i] = Math.random() * 6.28; }
        var pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(sp, 3)); pg.setAttribute('aPh', new T.BufferAttribute(ph, 1));
        var pm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: U(W3), uA: uA, uPx: { value: (W3.renderer && W3.renderer.getPixelRatio ? W3.renderer.getPixelRatio() : 2) * 30 } },
          vertexShader: 'uniform float uTime, uPx; attribute float aPh; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y + uTime * 0.25 + aPh, 5.0) + 0.3; p.x += sin(uTime * 0.7 + aPh) * 0.3 + p.y * 0.25; vA = sin(3.14159 * (p.y - 0.3) / 5.0) * (0.6 + 0.4 * sin(uTime * 2.0 + aPh * 3.0)); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx / -mv.z; gl_Position = projectionMatrix * mv; }',
          fragmentShader: 'uniform float uA; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.9, 0.6, exp(-r * r * 24.0) * vA * (0.6 + uA)); }' });
        var pts = new T.Points(pg, pm); pts.frustumCulled = false; pts.renderOrder = 3; g.add(pts);
        g.userData = { kind: 'sunbeam', uA: uA, cone: cone, k: 0 }; return g;
      } catch (e) { warn(e); return null; }
    }
    function poseSunbeam(g, o) { var w = g.userData, t = (o && +o.t) || 0; if (!w.uA) return; o = o || {};
      w.k += ((o.occupied ? 1 : 0) - w.k) * 0.08; w.uA.value = 0.35 + 0.45 * w.k + 0.05 * Math.sin(t * 1.3);
      w.cone.scale.set(1 + 0.15 * w.k, 1, 1 + 0.15 * w.k); }

    WORLD.sunbeam = sunbeam;
    WORLD.goal = goal;
    WORLD.fruit = fruit;
    WORLD.water = water;
    var base = WORLD.pose;
    WORLD.pose = function (g, kind, s) {
      try {
        var k = g && g.userData && g.userData.kind;
        if (k === 'fruit') { poseFruit(g, s); return; }
        if (k === 'goal') { poseGoal(g, s); return; }
        if (k === 'sunbeam') { poseSunbeam(g, s); return; }
        if (kind === 'goal' || kind === 'sunbeam') return;
        if (kind === 'water' || k === 'water') { if (k === 'water') poseWater(g, s); return; }
      } catch (e) { warn(e); return; }
      return base && base.apply(this, arguments);
    };
  } catch (e) { try { console.warn('EXTRAS init', e); } catch (_) {} }
})();
