// CHAM: the hero chameleons. Plain script, defines window.CHAM. Never throws.
//   CHAM.build(W3, k) -> Group        CHAM.pose(group, { t, state, ... }) -> true (it always draws its own tongue)
// How it works
//   skin   one continuous surface polygonised from smooth-blended round cones (surface nets), so limbs, head and belly flow into each other.
//          Two shapes (even k: swept casque and scalloped back, cheerful; odd k: spiky crown and spines, cheeky), built once and shared by all colours.
//   paint  belly, stripes, spots, blush, pupils, eyelids and dizzy spirals are painted in the fragment shader from the rest position: crisp at any size.
//   motion every joint angle is a damped spring; limbs are two-bone IK reaching for springy hand targets, so feet stay planted and everything overshoots.
//   draws  1 for the body (eyes included) + 1 for the tongue and speed ribbons, only while they show.
(function () {
  'use strict';
  var COLS = ['#5bd23a', '#9a5cff', '#ff5fae', '#2fb0ff', '#ffc928', '#1fd6b0'];
  var BELLY = ['#f0f7a0', '#ecd4ff', '#ffe3d8', '#d8f6ff', '#fff6cf', '#e0fbd6'];
  var BAND = ['#249a3c', '#5f2fd0', '#d42c84', '#1571dc', '#f0821c', '#0c9299'];
  var CREST = ['#ffe04a', '#ff8fdc', '#ffd070', '#7df3e4', '#ff7f4d', '#b6f56a'];
  var TONGUE = '#ff4f86', INK = '#24131f';
  var SZ = 1.5, NT = 18, NB = 20 + NT;
  // bones: 0 body 1 chest 2 hip 3 head 4 jaw 5 crest 6 near eye 7 far eye, 8.. limbs (near arm, far arm, near leg, far leg) x (upper, lower, hand), 20.. tail
  var B_CHEST = 1, B_HIP = 2, B_HEAD = 3, B_JAW = 4, B_CREST = 5, B_EYE = 6, B_LIMB = 8, B_TAIL = 20;
  var sin = Math.sin, cos = Math.cos, sqrt = Math.sqrt, abs = Math.abs, exp = Math.exp, PI = Math.PI, TAU = PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function lerp(a, b, f) { return a + (b - a) * f; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function hash(n) { n = sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }
  function idx(k) { return ((k | 0) % 6 + 6) % 6; }

  // ---------------- anatomy (rest pose, model units: +x forward, y up, +z the near side) ----------------
  var HINGE = [0.375, 0.175], OPEN = 0.46;                       // the mouth is modelled open by OPEN radians, the jaw bone closes it
  var EYE = [0.5, 0.4, 0.142], ER = 0.142, EYED = norm([0.52, 0.12, 0.84]);
  var NECK = [0.24, 0.17], CREST_P = [0.3, 0.47], CHEST_P = [0.06, 0.06], HIP_P = [-0.1, 0.03];
  var L1 = 0.265, L2 = 0.265, FOOT = -0.4;
  var LIMB = [                                                   // shoulder/hip, resting hand/foot, pole (which way the elbow or knee points)
    { s: [0.17, 0.05, 0.1], h: [0.24, FOOT + 0.045, 0.235], p: [-0.7, 0.1, 0.75] }, { s: [0.17, 0.05, -0.1], h: [0.24, FOOT + 0.045, -0.235], p: [-0.7, 0.1, -0.75] },
    { s: [-0.21, 0.02, 0.085], h: [-0.25, FOOT + 0.045, 0.235], p: [0.75, 0.25, 0.7] }, { s: [-0.21, 0.02, -0.085], h: [-0.25, FOOT + 0.045, -0.235], p: [0.75, 0.25, -0.7] }];
  var TX = [-0.32], TLEN = 1.42, TY = 0.03;                     // tail joints along -x, segments shrink towards the tip
  (function () { var r = 0.935, w = 1, sum = 0, i; for (i = 0; i < NT; i++) { sum += w; w *= r; } w = TLEN / sum; for (i = 0; i < NT; i++) { TX.push(TX[i] - w); w *= r; } })();
  function tailR(x) { var u = clamp((TX[0] - x) / TLEN, 0, 1); return 0.104 * Math.pow(1 - u, 0.9) * (1 - 0.12 * sin(u * PI)) + 0.026; }
  function lipY(x) { var a = Math.max(0, 0.6 - x), b = Math.max(0, x - 0.66); return 0.128 + 2.5 * a * a + 1.6 * b * b; }   // the smile line
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  // ---------------- distance field ----------------
  function cone(a, b, ra, rb, k, bone, zs) {                     // round cone from a (radius ra) to b (radius rb), blended by k; zs flattens it in z
    zs = zs || 1; var bx = b[0] - a[0], by = b[1] - a[1], bz = (b[2] - a[2]) / zs, l2 = bx * bx + by * by + bz * bz || 1e-9, rr = ra - rb;
    return { ax: a[0], ay: a[1], az: a[2] / zs, bx: bx, by: by, bz: bz, ra: ra, rb: rb, l2: l2, rr: rr, a2: l2 - rr * rr, il: 1 / l2, k: k, b: bone, zs: zs, iz: 1 / zs };
  }
  function dCone(p, x, y, z) {
    var X = x - p.ax, Y = y - p.ay, Z = z * p.iz - p.az, t = X * p.bx + Y * p.by + Z * p.bz, w = t - p.l2;
    var cx = X * p.l2 - p.bx * t, cy = Y * p.l2 - p.by * t, cz = Z * p.l2 - p.bz * t, x2 = cx * cx + cy * cy + cz * cz, y2 = t * t * p.l2, z2 = w * w * p.l2;
    var k = (p.rr < 0 ? -1 : 1) * p.rr * p.rr * x2, d;
    if ((w < 0 ? -1 : 1) * p.a2 * z2 > k) d = sqrt(x2 + z2) * p.il - p.rb;
    else if ((t < 0 ? -1 : 1) * p.a2 * y2 < k) d = sqrt(x2 + y2) * p.il - p.ra;
    else d = (sqrt(x2 * p.a2 * p.il) + t * p.rr) * p.il - p.ra;
    return d * p.zs;
  }
  function smin(a, b, k) { var h = k - abs(a - b); return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0); }
  function smax(a, b, k) { var h = k - abs(a - b); return (a > b ? a : b) + (h > 0 ? h * h / (4 * k) : 0); }

  function anatomy(alt) {
    var body = [], head = [], i, s;
    body.push(cone([0.03, 0.085, 0], [-0.1, 0.075, 0], 0.222, 0.205, 0.09, 0, 0.8));
    body.push(cone([0.17, 0.1, 0], [0.05, 0.08, 0], 0.165, 0.21, 0.09, 0, 0.82));
    body.push(cone([-0.22, 0.04, 0], [-0.1, 0.06, 0], 0.142, 0.19, 0.09, 0, 0.84));
    body.push(cone([-0.24, TY, 0], [-0.5, TY, 0], 0.138, tailR(-0.5) - 0.006, 0.06, 0));
    body.push(cone([0.17, 0.11, 0], [0.3, 0.215, 0], 0.15, 0.138, 0.08, 0, 0.9));
    for (i = 0; i < 4; i++) { s = LIMB[i]; var r = restLimb(i), h = s.h, e = r.e, sz = i % 2 ? -1 : 1, bb = B_LIMB + i * 3, leg = i > 1, th = leg ? 1.12 : 1;
      body.push(cone(s.s, e, 0.071 * th, 0.047, 0.05, bb));
      body.push(cone(e, h, 0.046, 0.037, 0.018, bb + 1));
      body.push(cone([h[0] + 0.012, h[1] + 0.008, h[2]], [h[0] + 0.082, h[1] - 0.004, h[2] + 0.016 * sz], 0.05, 0.053, 0.03, bb + 2));   // mitten
      body.push(cone(h, [h[0] - 0.056, h[1] - 0.014, h[2] - 0.004 * sz], 0.042, 0.041, 0.024, bb + 2)); }                                  // thumb
    head.push(cone([0.4, 0.31, 0], [0.47, 0.27, 0], 0.192, 0.19, 0.06, B_HEAD, 0.96));
    head.push(cone([0.5, 0.225, 0], [0.7, 0.18, 0], 0.165, 0.112, 0.07, B_HEAD, 1.06));
    head.push(cone([0.45, 0.2, 0.085], [0.54, 0.18, 0.08], 0.125, 0.115, 0.06, B_HEAD)); head.push(cone([0.45, 0.2, -0.085], [0.54, 0.18, -0.08], 0.125, 0.115, 0.06, B_HEAD));
    for (s = -1; s < 2; s += 2) head.push(cone([EYE[0] - 0.02, EYE[1] - 0.05, (EYE[2] - 0.035) * s], [EYE[0], EYE[1], EYE[2] * s], 0.135, 0.118, 0.05, B_HEAD));
    if (alt) {                                                   // spiky crown
      head.push(cone([0.37, 0.4, 0], [0.315, 0.735, 0], 0.125, 0.026, 0.05, B_CREST, 0.62));
      head.push(cone([0.32, 0.38, 0], [0.12, 0.655, 0], 0.115, 0.026, 0.05, B_CREST, 0.62));
      head.push(cone([0.29, 0.33, 0], [0.03, 0.46, 0], 0.1, 0.026, 0.05, B_CREST, 0.62));
    } else {                                                     // one tall swept casque that ends in a soft curl
      head.push(cone([0.41, 0.42, 0], [0.24, 0.61, 0], 0.158, 0.112, 0.08, B_CREST, 0.6));
      head.push(cone([0.24, 0.61, 0], [0.075, 0.73, 0], 0.112, 0.036, 0.04, B_CREST, 0.6));
      head.push(cone([0.3, 0.3, 0], [0.2, 0.5, 0], 0.13, 0.1, 0.06, B_CREST, 0.6));
    }
    return { body: body, head: head, alt: alt };
  }
  function restLimb(i) { var l = LIMB[i], o = { e: [0, 0, 0] }; ik(l.s[0], l.s[1], l.s[2], l.h[0], l.h[1], l.h[2], l.p[0], l.p[1], l.p[2]); o.e = [IK[0], IK[1], IK[2]]; return o; }
  var IK = new Float64Array(10);                                 // elbow xyz, plane normal xyz, stretch
  function ik(sx, sy, sz, hx, hy, hz, px, py, pz) {
    var dx = hx - sx, dy = hy - sy, dz = hz - sz, L = sqrt(dx * dx + dy * dy + dz * dz) || 1e-4, st = Math.max(1, L / ((L1 + L2) * 0.995)), l1 = L1 * st, l2 = L2 * st;
    dx /= L; dy /= L; dz /= L; var q = px * dx + py * dy + pz * dz, bx = px - q * dx, by = py - q * dy, bz = pz - q * dz, bl = sqrt(bx * bx + by * by + bz * bz);
    if (bl < 1e-3) { bx = -dy; by = dx; bz = 0.001; bl = sqrt(bx * bx + by * by + bz * bz); } bx /= bl; by /= bl; bz /= bl;
    var LL = Math.max(L, abs(l1 - l2) + 0.02), a = clamp((l1 * l1 - l2 * l2 + LL * LL) / (2 * LL), -l1, l1), h = sqrt(Math.max(0, l1 * l1 - a * a));
    IK[0] = sx + dx * a + bx * h; IK[1] = sy + dy * a + by * h; IK[2] = sz + dz * a + bz * h;
    IK[3] = dy * bz - dz * by; IK[4] = dz * bx - dx * bz; IK[5] = dx * by - dy * bx; IK[6] = st;
  }

  var CO = cos(OPEN), SO = sin(OPEN), dH = 0, isJaw = false, jx = 0, jy = 0;    // side results of field(): head distance, which side of the lips, closed-pose position
  function headD(P, x, y, z) { var d = 9, i, p; for (i = 0; i < P.length; i++) { p = P[i]; d = i ? smin(d, dCone(p, x, y, z), p.k) : dCone(p, x, y, z); } return d; }
  function field(B, x, y, z) {                                   // B: { l: body cones, u: head cones here, w: head cones at the closed-jaw position } | null lists are skipped
    var d = 9, i, p, l = B.l; for (i = 0; i < l.length; i++) { p = l[i]; d = smin(d, dCone(p, x, y, z), p.k); }
    dH = 0; isJaw = false; if (!B.h) return d;
    var H = headD(B.u, x, y, z), up = smax(H, -Math.max(y - lipY(x), HINGE[0] - x), 0.06), J = 9, lo = 9;
    var rx = x - HINGE[0], ry = y - HINGE[1]; jx = HINGE[0] + rx * CO - ry * SO; jy = HINGE[1] + rx * SO + ry * CO;
    if (jx > HINGE[0] - 0.12) { J = headD(B.w, jx, jy, z); lo = smax(smax(J, jy - lipY(jx), 0.06), HINGE[0] - 0.05 - jx, 0.03); }
    isJaw = lo < up; dH = isJaw ? J : H; return smin(d, smin(up, lo, 0.02), 0.06);
  }

  // ---------------- skin: surface nets on a sparse grid, then snapped to the exact surface ----------------
  // The model is symmetric, so only the z >= 0 half is polygonised: the first layer of cells straddles z = 0 and its vertices are pinned to the plane.
  function buildShape(alt) {
    var A = anatomy(alt), H = 0.0252, x0 = -0.54, y0 = -0.47, NX = 56, NY = 52, NZ = 16, BS = 4, SX = NY * NZ, F = new Float32Array(NX * SX).fill(9), lists = [], i, j, k, q, d;
    var bx = NX / BS, by = NY / BS, bz = NZ / BS, reach = H * 4.35, cut = H * 4.35 + 0.088, all = A.body, hd = A.head, ds = new Float64Array(all.length);
    for (i = 0; i < bx; i++) for (j = 0; j < by; j++) for (k = 0; k < bz; k++) {
      var cx = x0 + (i * BS + 1.5) * H, cy = y0 + (j * BS + 1.5) * H, cz = (k * BS + 1) * H, best = 9, id = (i * by + j) * bz + k, N = { l: [], u: [], w: [], h: false };
      for (q = 0; q < all.length; q++) { d = ds[q] = dCone(all[q], cx, cy, cz); if (d < best) best = d; }
      if (cx > -0.06 && cy > -0.24) { var rx = cx - HINGE[0], ry = cy - HINGE[1], qx = HINGE[0] + rx * CO - ry * SO, qy = HINGE[1] + rx * SO + ry * CO, hb = 9, wb = 9;
        for (q = 0; q < hd.length; q++) { d = dCone(hd[q], cx, cy, cz); if (d < hb) hb = d; if (d < cut) N.u.push(hd[q]); if (qx > HINGE[0] - 0.24) { d = dCone(hd[q], qx, qy, cz); if (d < wb) wb = d; if (d < cut) N.w.push(hd[q]); } }
        N.h = Math.min(hb, wb) < reach + 0.05; best = Math.min(best, hb, wb); }
      lists[id] = N; var far = best > reach + 0.024, deep = best < -reach && !N.h; if (!far && !deep) for (q = 0; q < all.length; q++) if (ds[q] < cut) N.l.push(all[q]);
      N.near = !far && !deep; if (far) continue;
      for (var a = 0; a < BS; a++) for (var b = 0; b < BS; b++) for (var c = 0; c < BS; c++) { var gi = i * BS + a, gj = j * BS + b, gk = k * BS + c;
        F[gi * SX + gj * NZ + gk] = deep ? -9 : field(N, x0 + gi * H, y0 + gj * H, (gk - 0.5) * H); }
    }
    var id2 = new Int32Array(NX * SX).fill(-1), P = [], Ls = [], I = [], pin = [];
    var C8 = [0, SX, NZ, SX + NZ, 1, SX + 1, NZ + 1, SX + NZ + 1], G0 = [], fv = new Float64Array(8);
    for (i = 0; i < NX - 1; i++) for (j = 0; j < NY - 1; j++) for (k = 0; k < NZ - 1; k++) {
      var bl = lists[((i >> 2) * by + (j >> 2)) * bz + (k >> 2)]; if (!bl.near) { k |= 3; continue; }
      var o = i * SX + j * NZ + k, mask = 0, sx = 0, sy = 0, sz = 0, n = 0, c0;
      for (c0 = 0; c0 < 8; c0++) if ((fv[c0] = F[o + C8[c0]]) < 0) mask |= 1 << c0;
      if (mask === 0 || mask === 255) continue;
      {
        for (c0 = 0; c0 < 8; c0++) for (var ax = 1; ax < 8; ax <<= 1) { if (c0 & ax) continue; var c1 = c0 | ax; if (((mask >> c0) & 1) === ((mask >> c1) & 1)) continue;
          var t = fv[c0] / (fv[c0] - fv[c1]);
          sx += (c0 & 1 ? 1 : 0) + (ax === 1 ? t : 0); sy += (c0 & 2 ? 1 : 0) + (ax === 2 ? t : 0); sz += (c0 & 4 ? 1 : 0) + (ax === 4 ? t : 0); n++; }
        id2[o] = P.length / 3; P.push(x0 + (i + sx / n) * H, y0 + (j + sy / n) * H, k ? (k - 0.5 + sz / n) * H : 0); pin.push(!k); Ls.push(bl); G0.push(fv[1] + fv[3] + fv[5] + fv[7] - fv[0] - fv[2] - fv[4] - fv[6], fv[2] + fv[3] + fv[6] + fv[7] - fv[0] - fv[1] - fv[4] - fv[5], k ? fv[4] + fv[5] + fv[6] + fv[7] - fv[0] - fv[1] - fv[2] - fv[3] : 0); }
      if (i && j && k) { var s0 = mask & 1;                       // quads around the three grid edges that start in this cell's corner
        if (s0 !== ((mask >> 1) & 1)) quad(I, id2, o, o - NZ, o - NZ - 1, o - 1, s0);
        if (s0 !== ((mask >> 2) & 1)) quad(I, id2, o, o - 1, o - SX - 1, o - SX, s0);
        if (s0 !== ((mask >> 4) & 1)) quad(I, id2, o, o - SX, o - SX - NZ, o - NZ, s0); }
    }
    var nv = P.length / 3, out = { P: P, N: [], M: [], SI: [], SW: [], I: I }, e = 0.007, v, g = [0, 0, 0];
    for (v = 0; v < nv; v++) {
      var X = P[v * 3], Y = P[v * 3 + 1], Z = P[v * 3 + 2], B = Ls[v], gg, s1;
      g[0] = G0[v * 3]; g[1] = G0[v * 3 + 1]; g[2] = G0[v * 3 + 2]; gg = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1; g[0] /= gg; g[1] /= gg; g[2] /= gg;
      s1 = clamp(field(B, X, Y, Z), -H * 0.7, H * 0.7); X -= g[0] * s1; Y -= g[1] * s1; Z -= g[2] * s1;
      grad(B, X, Y, Z, e, g); if (pin[v]) g[2] = 0; var gl = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1, nx = g[0] / gl, ny = g[1] / gl, nz = g[2] / gl;
      s1 = clamp(field(B, X, Y, Z) / gl, -H * 0.5, H * 0.5); X -= nx * s1; Y -= ny * s1; Z -= nz * s1; P[v * 3] = X; P[v * 3 + 1] = Y; P[v * 3 + 2] = Z; out.N.push(nx, ny, nz);
      var dn = dH, jn = isJaw, jn1 = jx, ao = clamp(1 - (0.08 - field(B, X + nx * 0.08, Y + ny * 0.08, Z + nz * 0.08)) * 6, 0.35, 1); dH = dn; isJaw = jn; jx = jn1; var cav = B.h ? clamp(dH, -0.1, 0.02) : 0.02, jaw = B.h && isJaw, tn = jaw ? OPEN * ss(0.36, 0.47, X) : 0, bx1 = HINGE[0] + (X - HINGE[0]) * cos(tn) - (Y - HINGE[1]) * sin(tn), by1 = HINGE[1] + (X - HINGE[0]) * sin(tn) + (Y - HINGE[1]) * cos(tn), li = skinWeights(B, X, Y, Z, jaw, out);
      out.M.push(li * 0.45, cav, clamp(bellyAt(bx1, by1, Z, jaw) - li * 0.4, -0.12, 0.12), ao);
    }
    var twin = new Int32Array(nv), ni = I.length;                 // mirror
    for (v = 0; v < nv; v++) { if (pin[v]) { twin[v] = v; continue; } twin[v] = P.length / 3; P.push(P[v * 3], P[v * 3 + 1], -P[v * 3 + 2]); out.N.push(out.N[v * 3], out.N[v * 3 + 1], -out.N[v * 3 + 2]);
      for (q = 0; q < 4; q++) { out.M.push(out.M[v * 4 + q]); var bn = out.SI[v * 4 + q]; if (bn >= B_LIMB && bn < B_TAIL) bn += ((bn - B_LIMB) / 3 | 0) % 2 ? -3 : 3; out.SI.push(bn); out.SW.push(out.SW[v * 4 + q]); } }
    for (i = 0; i < ni; i += 3) I.push(twin[I[i]], twin[I[i + 2]], twin[I[i + 1]]);
    out.stats = { skin: I.length / 3 }; eyes(out); fin(A, out); tail(out); innerTongue(out); out.stats.tris = out.I.length / 3; return out;
  }
  function quad(I, id, a, b, c, d, flip) { a = id[a]; b = id[b]; c = id[c]; d = id[d]; if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); }
  function grad(B, x, y, z, e, g) { var a = field(B, x + e, y - e, z - e), b = field(B, x - e, y - e, z + e), c = field(B, x - e, y + e, z - e), d = field(B, x + e, y + e, z + e), q = 1 / (4 * e);
    g[0] = (a - b - c + d) * q; g[1] = (c + d - a - b) * q; g[2] = (b + d - a - c) * q; }
  // > 0 inside the pale area: belly, throat, lower jaw, underside of the tail
  function bellyAt(x, y, z, jaw) { if (x > 0.2) return clamp(lerp(-0.02, lipY(Math.max(x, 0.4)) + (jaw ? 0.02 : -0.004), ss(0.17, 0.43, x)) - y, -0.2, 0.2); return clamp((x < -0.18 ? lerp(-0.045, -0.02, ss(-0.18, -0.4, x)) : lerp(-0.045, -0.02, ss(-0.18, 0.2, x))) - y, -0.2, 0.2); }

  // blended weights: which cones is this vertex closest to, softly
  var WB = new Float64Array(NB);
  function tailW(x, W, s) { var j = 0; while (j < NT - 1 && x < TX[j + 1]) j++; var f = j + (TX[j] - x) / (TX[j] - TX[j + 1]) - 0.5, a = Math.floor(f), t = ss(0, 1, f - a); if (x > TX[0]) t = ss(TX[0] + 0.05, TX[0] - 0.02, x) * 0.5, a = -1; put(W, a, (1 - t) * s); put(W, a + 1, t * s); }
  function put(W, a, w) { W[a < 0 ? B_HIP : B_TAIL + Math.min(a, NT - 1)] += w; }
  function torsoW(x, W, s) { if (x < TX[0] + 0.05) { tailW(x, W, s); return; } var h = ss(-0.02, -0.2, x), c = ss(-0.02, 0.16, x); W[B_HIP] += h * s; W[B_CHEST] += c * s; W[0] += (1 - h - c) * s; }
  function again(o, n) { var a = o.SI.length - n * 4, q; for (q = 0; q < 4; q++) { o.SI.push(o.SI[a + q]); o.SW.push(o.SW[a + q]); } }   // same weights as n vertices ago
  function pack(W, o) { var i, a, b, sum = 0, si = [0, 0, 0, 0], sw = [0, 0, 0, 0]; for (a = 0; a < 4; a++) { b = -1; for (i = 0; i < NB; i++) if (W[i] > 0.004 && (b < 0 || W[i] > W[b])) b = i; if (b < 0) break; si[a] = b; sw[a] = W[b]; sum += W[b]; W[b] = 0; }
    for (a = 0; a < 4; a++) { o.SI.push(si[a]); o.SW.push(sw[a] / (sum || 1)); } }
  function skinWeights(B, x, y, z, jaw, o) {                      // returns how much of this vertex belongs to a limb
    WB.fill(0); var i, p, d, dm = 9, tor = 0, T = 0.028, hd = 9, li = 0, sum, l = B.l;
    for (i = 0; i < l.length; i++) { d = dCone(l[i], x, y, z); if (d < dm) dm = d; } if (B.h) { hd = jaw || abs(dH) < 0.05 ? 0 : dH; if (hd < dm) dm = hd; }
    for (i = 0; i < l.length; i++) { p = l[i]; d = exp(-(dCone(p, x, y, z) - dm) / T); if (p.b) { WB[p.b] += d; li += d; } else if (d > tor) tor = d; }
    if (tor > 0) torsoW(x, WB, tor); sum = li + tor;
    if (hd < 1) { d = exp(-(hd - dm) / 0.03) * ss(0.1, 0.3, x + (y - 0.17) * 0.6 + (y > 0.38 ? 0.3 : 0)) * 2.2; sum += d;
      if (jaw) { var f = ss(HINGE[0] - 0.05, HINGE[0] + 0.07, jx); WB[B_JAW] += d * f * 3; WB[B_HEAD] += d * (1 - f); }
      else { var c = ss(0.42, 0.66, y) * ss(0.42, 0.24, x); WB[B_CREST] += d * c; WB[B_HEAD] += d * (1 - c); } }
    pack(WB, o); return li / (sum || 1);
  }
  function vert(o, p, n, m, b) { o.P.push(p[0], p[1], p[2]); o.N.push(n[0], n[1], n[2]); o.M.push(m[0], m[1], m[2], m[3]); if (b != null) { o.SI.push(b, 0, 0, 0); o.SW.push(1, 0, 0, 0); } }
  function eyeFrame(s) { var D = [EYED[0], EYED[1], EYED[2] * s], U = norm(cross([0, 1, 0], D)); return { D: D, U: U, V: cross(D, U), c: [EYE[0], EYE[1], EYE[2] * s] }; }
  // turret eyes: a rounded skin dome with a rolled rim around a glossy eyeball; both turn together, like a real chameleon's
  function eyes(o) {
    var prof = [], i, j, s, t0 = 0.98; [[0.86, t0 - 0.1, 1], [0.955, t0 - 0.035, 1], [1.035, t0 + 0.05, 0.75], [1.062, t0 + 0.16, 0.25], [1.045, t0 + 0.28, 0], [1.02, t0 + 0.42, 0], [1, 1.65, 0], [1, 1.95, 0], [1, 2.3, 0]].forEach(function (p) { prof.push(p); });
    for (s = 1; s > -2; s -= 2) { var f = eyeFrame(s), bone = s > 0 ? B_EYE : B_EYE + 1, SEG = 26, base = o.P.length / 3;
      for (i = 0; i < prof.length; i++) { var p = prof[i], a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], tr = b[0] * sin(b[1]) - a[0] * sin(a[1]), tz = b[0] * cos(b[1]) - a[0] * cos(a[1]), l = Math.hypot(tr, tz);
        for (j = 0; j <= SEG; j++) ring(o, f, ER, p[0] * sin(p[1]), p[0] * cos(p[1]), -tz / l, tr / l, j / SEG * TAU, [0, 0, -0.2, 1 - 0.35 * p[2]], bone, 0); }
      grid(o, base, prof.length, SEG, false); base = o.P.length / 3; var R = 0.93, sh = 0.1;
      for (i = 0; i < 9; i++) for (j = 0; j <= SEG; j++) { var th = i / 8 * 1.3; ring(o, f, ER, R * sin(th), R * cos(th) + sh, sin(th), cos(th), j / SEG * TAU, [s > 0 ? 1 : 2, 0, 0, 1], bone, 0); }
      grid(o, base, 9, SEG, false); }
  }
  function ring(o, f, S, r, h, nr, nh, a, m, bone) { var c = cos(a), s = sin(a), p = [0, 0, 0], n = [0, 0, 0]; for (var q = 0; q < 3; q++) { var u = f.U[q] * c + f.V[q] * s; p[q] = f.c[q] + S * (u * r + f.D[q] * h); n[q] = u * nr + f.D[q] * nh; } vert(o, p, n, m, bone); }
  function grid(o, base, rows, seg, flip) { for (var i = 0; i < rows - 1; i++) for (var j = 0; j < seg; j++) { var a = base + i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; if (flip) o.I.push(a, b, c, b, d, c); else o.I.push(a, c, b, b, c, d); } }
  // the crest along the back: soft scallops, or swept spines
  function fin(A, o) {
    var N = A.alt ? 91 : 73, xa = 0.13, xb = -0.62, base = o.P.length / 3, pts = [], i, q, S = [[-1, -0.35], [-0.72, 0.42], [0, 1], [0.72, 0.42], [1, -0.35]], n = A.alt ? 9 : 8, FB = { l: A.body.slice(0, 5), h: false };
    for (i = 0; i < N; i++) { var u = i / (N - 1), x = lerp(xa, xb, u), lo = 0, hi = 0.45, y; for (q = 0; q < 14; q++) { y = (lo + hi) / 2; if ((x < -0.42 ? y - TY - tailR(x) : field(FB, x, y, 0)) < 0) lo = y; else hi = y; }
      var f = u * n % 1, env = Math.pow(sin(PI * clamp(u * 0.94 + 0.06, 0, 1)), 0.6), hgt = A.alt ? 0.014 + 0.092 * Math.pow(f < 0.72 ? f / 0.72 : (1 - f) / 0.28, 1.15) : 0.016 + 0.052 * Math.pow(abs(sin(u * n * PI)), 0.75);
      pts.push([x - (A.alt ? 0.03 * hgt / 0.1 : 0), lo, hgt * env, 0.027 * (0.55 + 0.45 * env)]); }
    for (i = 0; i < N; i++) for (q = 0; q < 5; q++) { var p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)], dy = (b[1] + b[2] - a[1] - a[2]) / ((b[0] - a[0]) || 1e-3) * (q === 2 ? 1 : 0.5);
      vert(o, [p[0], p[1] + S[q][1] * Math.max(p[2], 0.02), S[q][0] * p[3]], norm([-dy * 0.7, q === 2 ? 1 : 0.35, S[q][0] * 1.3]), [4, S[q][1], -0.2, q === 0 || q === 4 ? 0.7 : 1]); if (q) again(o, 1); else { WB.fill(0); torsoW(p[0], WB, 1); pack(WB, o); } }
    for (i = 0; i < N - 1; i++) for (q = 0; q < 4; q++) { var c = base + i * 5 + q; o.I.push(c, c + 1, c + 5, c + 1, c + 6, c + 5); }
  }
  function tail(o) {
    var R = 58, SEG = 14, base = o.P.length / 3, i, j; for (i = 0; i <= R + 4; i++) { var cap = Math.max(0, i - R) / 4, x = lerp(-0.33, TX[NT], Math.min(1, i / R)), r = tailR(x), xx = x - sin(cap * PI / 2) * r, rr = r * cos(cap * PI / 2);
      for (j = 0; j <= SEG; j++) { var a = j / SEG * TAU, n = [-sin(cap * PI / 2), cos(a) * cos(cap * PI / 2), sin(a) * cos(cap * PI / 2)]; vert(o, [xx, TY + cos(a) * rr, sin(a) * rr], n, [0, 0, clamp((-0.35 - cos(a)) * 0.08, -0.2, 0.2), 1]); if (j) again(o, 1); else { WB.fill(0); tailW(x, WB, 1); pack(WB, o); } } }
    grid(o, base, R + 5, SEG, true);
  }
  function innerTongue(o) {
    var SEG = 14, base = o.P.length / 3, i, j; for (i = 0; i <= 7; i++) for (j = 0; j <= SEG; j++) { var th = i / 7 * PI, a = j / SEG * TAU, nx = cos(th), ny = sin(th) * cos(a), nz = sin(th) * sin(a), x = 0.545 + nx * 0.14, y = lipY(0.55) - 0.012 + ny * 0.034, z = nz * 0.082, rx = x - HINGE[0], ry = y - HINGE[1];
      vert(o, [HINGE[0] + rx * CO + ry * SO, HINGE[1] - rx * SO + ry * CO, z], [nx, ny, nz], [3, 0, 0, 0.9], B_JAW); } grid(o, base, 8, SEG, true);
  }

  // ---------------- material: standard PBR + painted skin, tone mapped by world3d's litify ----------------
  function g3(v) { return 'vec3(' + v.map(function (x) { return x.toFixed(4); }).join(',') + ')'; }
  function paintGLSL() {
    var n = eyeFrame(1), f = eyeFrame(-1); function ctr(e) { return g3([0, 1, 2].map(function (q) { return e.c[q] + e.D[q] * ER * 0.1; })); }
    return 'varying vec3 vR; varying vec4 vMk; uniform vec3 uBody, uBelly, uBand, uCrest, uTong; uniform vec4 uEyeN, uEyeF, uFace; uniform float uPat, uTm;\n' +
    'float chG = 0.0, chE = 0.0;\n' +
    // eyeball: q = (towards the nose, up, out of the socket); e = (top lid, bottom lid, tilt, dizzy)
    'vec3 chEye(vec3 q, vec4 e, float sd){ float r = length(q.xy), aa = fwidth(r) * 1.2 + 0.004; chG = 1.0; chE = 0.2; vec2 c = q.xy;\n' +
    ' vec3 col = mix(vec3(1.0, 0.985, 0.95), vec3(0.62, 0.66, 0.78), smoothstep(0.3, 1.0, r) * 0.5 + smoothstep(0.25, 0.95, c.y) * 0.3);\n' +
    ' float pr = uFace.x; vec3 iris = mix(uBand, uCrest, smoothstep(0.35, -0.5, c.y));\n' +
    ' col = mix(col, uBand * 0.35, smoothstep(aa, -aa, r - pr - 0.17)); col = mix(col, iris, smoothstep(aa, -aa, r - pr - 0.125)); col = mix(col, vec3(0.012, 0.006, 0.018), smoothstep(aa, -aa, r - pr));\n' +
    ' if (e.w > 0.01) { float an = atan(c.y, c.x * sd), sp = sin(an + r * 17.0 - uTm * 9.0); col = mix(col, mix(vec3(1.0, 0.98, 0.93), uBand * 0.45, smoothstep(-0.25, 0.25, sp)), e.w); }\n' +
    ' float hl = length((c - vec2(0.13, 0.22)) * vec2(1.0, 0.9)), h2 = length(c - vec2(-0.16, -0.2)); float hk = 1.0 - e.w; float a1 = smoothstep(aa, -aa, hl - 0.135) * hk, a2 = smoothstep(aa, -aa, h2 - 0.06) * 0.75 * hk; col = mix(col, vec3(1.0), max(a1, a2)); chE += max(a1, a2) * 0.9;\n' +
    ' float top = mix(1.12, -0.16, e.x) + e.z * c.x - c.x * c.x * (0.12 + 0.2 * (1.0 - e.x)) + c.x * c.x * 0.3 * e.x * e.x, bot = mix(-1.15, 0.16, e.y) - c.x * c.x * 0.75 * e.y, lid = max(c.y - top, bot - c.y); float hap = smoothstep(0.86, 0.98, e.y); lid = mix(lid, 1.0, hap);\n' +
    ' col *= mix(0.6, 1.0, smoothstep(0.0, 0.26, top - c.y)); vec3 sk = mix(uBody, uBand, 0.28 + 0.25 * smoothstep(0.35, 0.0, abs(lid)));\n' +
    ' float lm = smoothstep(-aa, aa, lid); col = mix(col, sk, lm); chG *= 1.0 - lm; chE *= 1.0 - lm; float arc = abs(c.y - bot) - 0.085 * smoothstep(0.86, 0.45, abs(c.x)); col = mix(col, uBand * 0.13, max(smoothstep(aa, -aa, arc) * hap, (1.0 - hap) * smoothstep(aa, -aa, abs(lid) - 0.05) * max(smoothstep(0.02, 0.12, e.x), smoothstep(0.02, 0.15, e.y)))); return col; }\n' +
    'float chBand(vec3 p){ float top = p.y, x = p.x + 0.10 * p.y; float s = 0.0;\n' +
    ' float w0 = p.x + 0.42, edge = smoothstep(-0.06, 0.24, top);\n' +
    ' if (w0 < 0.0) s = smoothstep(0.1, 0.3, sin(w0 * (uPat > 1.5 ? 46.0 : 34.0) * (1.0 - w0 * 0.35)) - 0.15);\n' +
    ' else if (uPat < 0.5) { float v = sin(x * 31.0 + 0.6); s = smoothstep(0.0, 0.14, v - mix(1.05, 0.05, edge)); }\n' +
    ' else if (uPat < 1.5) { vec2 g = vec2(p.x * 9.0, p.y * 9.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 c = fract(g) - 0.5; float h = fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 43758.5); s = smoothstep(0.03, -0.03, length(c) - (0.18 + 0.17 * h) * smoothstep(-0.08, 0.06, p.y)) * smoothstep(-0.05, -0.01, p.y); }\n' +
    ' else { float v = sin(x * 21.0 + 0.2), w = mix(1.1, 0.3, edge); s = smoothstep(0.0, 0.1, v - w) - smoothstep(0.0, 0.1, v - w - 0.42) * 0.75; }\n' +
    ' return s; }\n' +
    'vec3 chPaint(){ vec3 p = vR, c = uBody; float m = floor(vMk.x + 0.5); float ay = abs(p.z);\n' +
    ' if (m > 0.5 && m < 2.5) { vec3 e1, e2, e3, q; vec4 lid; float sd = m < 1.5 ? 1.0 : -1.0;\n' +
    '  if (m < 1.5) { q = p - ' + ctr(n) + '; e1 = ' + g3(n.U) + '; e2 = ' + g3(n.V) + '; e3 = ' + g3(n.D) + '; lid = uEyeN; } else { q = p - ' + ctr(f) + '; e1 = -' + g3(f.U) + '; e2 = ' + g3(f.V) + '; e3 = ' + g3(f.D) + '; lid = uEyeF; }\n' +
    '  q = normalize(q); c = chEye(vec3(dot(q, e1), dot(q, e2), dot(q, e3)), lid, sd); }\n' +
    ' else if (m > 2.5 && m < 3.5) { chG = 0.35; c = uTong * (0.75 + 0.25 * smoothstep(0.0, 0.02, ay)); }\n' +
    ' else if (m > 3.5) c = mix(mix(uBody, uBand, 0.35), uCrest, smoothstep(-0.1, 0.45, vMk.y));\n' +
    ' else { c = mix(uBody, uBand, 0.35 * smoothstep(0.12, 0.42, p.y) * smoothstep(0.32, 0.18, p.x)); float aw = fwidth(vMk.z) + 0.01, bel = smoothstep(-aw, aw, vMk.z);\n' +
    ' float limb = smoothstep(0.55, 0.8, vMk.x / 0.45); float hd = smoothstep(0.23, 0.31, p.x + max(0.0, p.y - 0.2) * 0.7);\n' +
    ' float st = mix(chBand(p) * (1.0 - hd), smoothstep(0.35, 0.55, sin(p.y * 52.0 + 1.0)) * smoothstep(-0.31, -0.27, p.y) * smoothstep(-0.06, -0.1, p.y) * 0.75, limb);\n' +
    ' c = mix(c, uBand, st * 0.8 * (1.0 - bel)); c = mix(c, uBelly, bel); c = mix(c, mix(uBody, uBelly, 0.5), limb * smoothstep(-0.30, -0.35, p.y));\n' +
    // casque tip, cheek blush, nostrils, mouth
    ' float cq = smoothstep(0.60, 0.70, p.y + (0.3 - p.x) * 0.35) * step(p.x, 0.42) * step(ay, 0.09), cs = smoothstep(0.2, 0.45, sin((p.y * 0.9 - p.x) * 46.0)) * smoothstep(0.47, 0.52, p.y) * smoothstep(0.38, 0.33, p.x) * step(ay, 0.1); c = mix(c, uBand, cs * 0.7 * (1.0 - cq)); c = mix(c, uCrest, cq);\n' +
    ' if (p.x > 0.3) { float bl = length(vec2(p.x - 0.485, (p.y - 0.255) * 1.2)); c = mix(c, mix(uBody, vec3(1.0, 0.2, 0.28), 0.62), smoothstep(0.062, 0.03, bl) * step(0.12, ay) * 0.8 * step(-0.01, vMk.y));\n' +
    '  float no = length(vec3(p.x - 0.785, p.y - 0.225, ay - 0.05)); c = mix(c, uBand * 0.18, smoothstep(0.018, 0.012, no)); }\n' +
    ' float mo = smoothstep(-0.024, -0.032, vMk.y); c = mix(c, uBand * 0.13, smoothstep(-0.0105, -0.0175, vMk.y)); c = mix(c, vec3(0.30, 0.012, 0.045), mo * smoothstep(-0.026, -0.05, vMk.y)); chG = mo * 0.2;\n' +
    ' c *= mix(vec3(0.42, 0.36, 0.5), vec3(1.0), vMk.w); }\n return c; }\n';
  }
  var PAINT = null;
  function skinMaterial(W3, ki) {
    var T = W3.THREE, lin = function (h) { return linear(T, h); };
    var m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0, envMapIntensity: 0.85 }); PAINT = PAINT || paintGLSL();
    var U = m.userData.cham = { uBody: { value: lin(COLS[ki]) }, uBelly: { value: lin(BELLY[ki]) }, uBand: { value: lin(BAND[ki]) }, uCrest: { value: lin(CREST[ki]) }, uTong: { value: lin(TONGUE) },
      uEyeN: { value: new T.Vector4() }, uEyeF: { value: new T.Vector4() }, uFace: { value: new T.Vector4(0.36, 0, 0, 0) }, uPat: { value: ki % 3 }, uTm: { value: 0 }, uGlw: { value: 0 } };
    m.onBeforeCompile = function (sh) { for (var u in U) sh.uniforms[u] = U[u];
      sh.vertexShader = 'attribute vec4 aMk; varying vec3 vR; varying vec4 vMk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vR = position; vMk = aMk;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlw;\n' + PAINT)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = chPaint();')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.14, chG);')
        .replace('#include <opaque_fragment>', ' float chF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);\n' +   // soft-touch: velvety rim, light bleeding through, a darker outline for readability
          ' outgoingLight += diffuseColor.rgb * (0.03 + 0.5 * pow(chF, 2.2)) * (1.0 - chG); outgoingLight *= 1.0 - 0.55 * smoothstep(0.72, 0.97, chF) * (1.0 - chG); outgoingLight = mix(outgoingLight, diffuseColor.rgb, chE);\n' +
          ' outgoingLight += uBody * uGlw * (0.1 + 1.5 * pow(chF, 1.8)) * (1.0 - chG);\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = function () { return 'cham2'; }; if (W3.litify) W3.litify(m); return m;
  }
  function linear(T, h) { var n = parseInt(h.slice(1), 16), f = function (x) { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; var c = new T.Color(); c.r = f(n >> 16 & 255); c.g = f(n >> 8 & 255); c.b = f(n & 255); return c; }

  // ---------------- tongue + speed ribbons: one small mesh rewritten each frame ----------------
  var TR = 27, TS = 10, RN = 3, RS = 12, FV = TR * (TS + 1) + RN * (RS + 1) * 3;
  function fxMesh(W3, ki) {
    var T = W3.THREE, g = new T.BufferGeometry(), C = new Float32Array(FV * 4), I = [], i, j, v = 0, tc = linear(T, TONGUE), tip = linear(T, '#ff2f74'), rc = linear(T, COLS[ki]);
    for (i = 0; i < TR; i++) for (j = 0; j <= TS; j++, v++) { var q = ss(16, 21, i); C[v * 4] = lerp(tc.r, tip.r, q); C[v * 4 + 1] = lerp(tc.g, tip.g, q); C[v * 4 + 2] = lerp(tc.b, tip.b, q); C[v * 4 + 3] = 1; }
    for (var r = 0; r < RN; r++) for (i = 0; i <= RS; i++) for (j = 0; j < 3; j++, v++) { var u = i / RS; C[v * 4] = lerp(rc.r, 1, 0.6); C[v * 4 + 1] = lerp(rc.g, 1, 0.6); C[v * 4 + 2] = lerp(rc.b, 1, 0.6); C[v * 4 + 3] = j === 1 ? 0.95 * sin(PI * Math.pow(u, 0.45)) * (1 - 0.7 * u) : 0; }
    for (i = 0; i < TR - 1; i++) for (j = 0; j < TS; j++) { var a = i * (TS + 1) + j, c = a + TS + 1; I.push(a, a + 1, c, a + 1, c + 1, c); }
    for (r = 0; r < RN; r++) for (i = 0; i < RS; i++) for (j = 0; j < 2; j++) { var b = TR * (TS + 1) + r * (RS + 1) * 3 + i * 3 + j; I.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); }
    var P = new T.BufferAttribute(new Float32Array(FV * 3), 3), N = new T.BufferAttribute(new Float32Array(FV * 3), 3); P.setUsage(T.DynamicDrawUsage); N.setUsage(T.DynamicDrawUsage);
    g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('color', new T.BufferAttribute(C, 4)); g.setIndex(I);
    var m = new T.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.3, side: T.DoubleSide, envMapIntensity: 0.9 }); m.forceSinglePass = true; m.name = 'tongue'; m.userData.uiKeepAlpha = 1;
    m.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);').replace('#include <opaque_fragment>', ' outgoingLight = mix(outgoingLight + diffuseColor.rgb * 0.18, diffuseColor.rgb, step(diffuseColor.a, 0.98));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = function () { return 'chamfx'; }; if (W3.litify) W3.litify(m);
    var mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false; return mesh;
  }

  // ---------------- build ----------------
  var SHAPES = [null, null];
  function shape(T, alt) {
    var c = SHAPES[alt]; if (c && c.T === T) return c;
    var t0 = typeof performance === 'undefined' ? 0 : performance.now(), s = buildShape(!!alt), P = s.P, N = s.N, I = s.I, i;
    for (i = 0; i < I.length; i += 3) { var a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];   // every triangle faces the way its normals point
      if ((uy * vz - uz * vy) * (N[a] + N[b] + N[d]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[d + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[d + 2]) < 0) { var q = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = q; } }
    var g = new T.BufferGeometry(), f = function (n, arr, sz) { g.setAttribute(n, new T.BufferAttribute(new Float32Array(arr), sz)); };
    f('position', P, 3); f('normal', N, 3); f('aMk', s.M, 4); f('skinWeight', s.SW, 4); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(s.SI), 4)); g.setIndex(new T.BufferAttribute(new Uint16Array(I), 1));
    g.boundingSphere = new T.Sphere(new T.Vector3(), 3); s.stats.ms = t0 && Math.round(performance.now() - t0); (window.CHAM.stats = window.CHAM.stats || [])[alt] = s.stats; return SHAPES[alt] = { T: T, geo: g, stats: s.stats };
  }
  function build(W3, k) {
    try { return build0(W3, k); } catch (e) { window.CHAM.error = String(e && e.stack || e); try { return new W3.THREE.Group(); } catch (e2) { return null; } }
  }
  function build0(W3, k) {
    var T = W3.THREE, ki = idx(k), sh = shape(T, ki % 2), bones = [], inv = [], i;
    for (i = 0; i < NB; i++) { bones.push({ matrixWorld: new T.Matrix4() }); inv.push(new T.Matrix4()); }
    var mesh = new T.SkinnedMesh(sh.geo, skinMaterial(W3, ki)); mesh.bindMode = 'detached'; mesh.bind(new T.Skeleton(bones, inv), new T.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new T.Sphere(new T.Vector3(), 3);
    var fx = fxMesh(W3, ki), g = new T.Group(), ch = new T.Group(); ch.scale.setScalar(SZ); ch.add(mesh, fx); g.add(ch);
    g.userData.ch = ch; g.userData.k = ki; g.userData.tris = sh.stats.tris + fx.geometry.index.count / 3; g.userData.st = newState(ki, bones, mesh, fx);
    pose(g, { t: 0, state: 'idle' }); return g;
  }

  // ---------------- animation state ----------------
  // spring channels
  var PITCH = 0, YAW = 1, ROLL = 2, PX = 3, PY = 4, PZ = 5, STR = 6, SQ = 7, CB = 8, HB = 9, HP = 10, HY = 11, HR = 12, JAW = 13, CRS = 14, CURL = 15, LIFT = 16, SIDE = 17,
    LT = 18, LB = 19, TILT = 20, PUP = 21, DIZ = 22, GLOW = 23, RIB = 24, AIR = 25, HS = 26, GN = 27, NC = 33;
  var tv = new Float64Array(NC), kv = new Float64Array(NC), zv = new Float64Array(NC), REST = new Float64Array(NC), RK = new Float64Array(NC), RZ = new Float64Array(NC).fill(0.42);
  (function () { var d = [[PITCH, 0.05, 190, 0.42], [YAW, -0.55, 90, 0.6], [ROLL, 0, 120, 0.4], [PX, 0, 200, 0.5], [PY, 0.02, 260, 0.38], [PZ, 0, 160, 0.5], [STR, 0, 260, 0.28], [SQ, 0, 300, 0.26], [CB, 0, 140, 0.35], [HB, 0, 110, 0.32],
    [HP, 0.03, 130, 0.4], [HY, -0.22, 90, 0.5], [HR, 0, 90, 0.4], [JAW, 0, 320, 0.4], [CRS, 0, 120, 0.18], [CURL, 1, 60, 0.3], [LIFT, 0, 80, 0.3], [SIDE, 0, 60, 0.35], [LT, 0, 700, 0.75], [LB, 0, 500, 0.7], [TILT, 0, 200, 0.6],
    [PUP, 0.4, 220, 0.4], [DIZ, 0, 400, 1], [GLOW, 0, 90, 0.8], [RIB, 0, 90, 0.9], [AIR, 0, 160, 0.9], [HS, 0, 340, 0.24]];
    d.forEach(function (a) { REST[a[0]] = a[1]; RK[a[0]] = a[2]; RZ[a[0]] = a[3]; }); for (var i = GN; i < NC; i++) { RK[i] = 260; RZ[i] = 0.6; } })();
  function A(i, v, k, z) { tv[i] = v; if (k) kv[i] = k; if (z) zv[i] = z; }
  var LM = new Uint8Array(4), LX = new Float64Array(12), LK = new Float64Array(4);        // limb target mode: 0 planted, 1 rides the body, 2 follows its position only
  function L(i, m, x, y, z, k) { LM[i] = m; LX[i * 3] = x; LX[i * 3 + 1] = y; LX[i * 3 + 2] = i % 2 ? -z : z; LK[i] = k || 210; }
  function arms(m, x, y, z, k) { L(0, m, x, y, z, k); L(1, m, x, y, z, k); }
  function legs(m, x, y, z, k) { L(2, m, x, y, z, k); L(3, m, x, y, z, k); }
  function plant(k) { for (var i = 0; i < 4; i++) { var h = LIMB[i].h; L(i, 0, h[0], h[1], abs(h[2]), k || 420); } }

  function newState(ki, bones, mesh, fx) {
    var i, S = { k: ki, alt: ki % 2, bones: bones, mesh: mesh, fx: fx, U: mesh.material.userData.cham, V: new Float64Array(NC), W: new Float64Array(NC), lp: new Float64Array(12), lv: new Float64Array(12),
      ta: new Float64Array(NT * 2), tw: new Float64Array(NT * 2), prev: '', since: 0, t: 0, first: true, spin: 0, spinW: 0, roll: 0, rollW: 0, tOn: false, fat: 1, tSince: -9, stuck: false, back: false, last: new Float64Array(3), gx: 0, gy: 0, vx: 0, vy: 0, pvx: 0, pvy: 0, pp: 0, R: [], F0: [], hand: [], pal: 0 };
    for (i = 0; i < 6; i++) S.R.push(new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));                                                                 // body, chest, hip, head, jaw/scratch, tail
    for (i = 0; i < 4; i++) S.hand.push(new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1])); return S;
  }
  // rest frames of the limb segments (shared): rows of the transposed frame
  var LF = []; for (var q0 = 0; q0 < 4; q0++) { var l0 = LIMB[q0]; ik(l0.s[0], l0.s[1], l0.s[2], l0.h[0], l0.h[1], l0.h[2], l0.p[0], l0.p[1], l0.p[2]); var e0 = [IK[0], IK[1], IK[2]], n0 = [IK[3], IK[4], IK[5]];
    LF.push({ e: e0, up: frame(new Float64Array(9), e0[0] - l0.s[0], e0[1] - l0.s[1], e0[2] - l0.s[2], n0[0], n0[1], n0[2]), lo: frame(new Float64Array(9), l0.h[0] - e0[0], l0.h[1] - e0[1], l0.h[2] - e0[2], n0[0], n0[1], n0[2]) }); }
  var ED = [eyeFrame(1), eyeFrame(-1)];

  // ---- tiny 3x3 maths on row-major arrays, no allocation ----
  function frame(o, dx, dy, dz, nx, ny, nz) { var l = sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l; o[0] = dx; o[3] = dy; o[6] = dz; o[1] = ny * dz - nz * dy; o[4] = nz * dx - nx * dz; o[7] = nx * dy - ny * dx; o[2] = nx; o[5] = ny; o[8] = nz; return o; }
  function mul(o, a, b) { for (var r = 0; r < 9; r += 3) { var x = a[r], y = a[r + 1], z = a[r + 2]; o[r] = x * b[0] + y * b[3] + z * b[6]; o[r + 1] = x * b[1] + y * b[4] + z * b[7]; o[r + 2] = x * b[2] + y * b[5] + z * b[8]; } return o; }
  function mulT(o, a, b) { for (var r = 0; r < 9; r += 3) { var x = a[r], y = a[r + 1], z = a[r + 2]; o[r] = x * b[0] + y * b[1] + z * b[2]; o[r + 1] = x * b[3] + y * b[4] + z * b[5]; o[r + 2] = x * b[6] + y * b[7] + z * b[8]; } return o; }   // a * transpose(b)
  function euler(o, rz, ry, rx) { var a = cos(rz), b = sin(rz), c = cos(ry), d = sin(ry), e = cos(rx), f = sin(rx); o[0] = a * c; o[1] = a * d * f - b * e; o[2] = a * d * e + b * f; o[3] = b * c; o[4] = b * d * f + a * e; o[5] = b * d * e - a * f; o[6] = -d; o[7] = c * f; o[8] = c * e; return o; }   // Rz Ry Rx
  var v3 = new Float64Array(3);
  function rot(m, x, y, z) { v3[0] = m[0] * x + m[1] * y + m[2] * z; v3[1] = m[3] * x + m[4] * y + m[5] * z; v3[2] = m[6] * x + m[7] * y + m[8] * z; return v3; }
  function put4(bone, m, sx, sy, sz, px, py, pz, cx, cy, cz) { var e = bone.matrixWorld.elements; e[0] = m[0] * sx; e[1] = m[3] * sx; e[2] = m[6] * sx; e[4] = m[1] * sy; e[5] = m[4] * sy; e[6] = m[7] * sy; e[8] = m[2] * sz; e[9] = m[5] * sz; e[10] = m[8] * sz;
    e[12] = px - e[0] * cx - e[4] * cy - e[8] * cz; e[13] = py - e[1] * cx - e[5] * cy - e[9] * cz; e[14] = pz - e[2] * cx - e[6] * cy - e[10] * cz; }
  function xf(bone, x, y, z) { var e = bone.matrixWorld.elements; v3[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; v3[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v3[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; return v3; }
  var RA = new Float64Array(9), RB = new Float64Array(9), RC = new Float64Array(9), RD = new Float64Array(9), GZ = new Float64Array(6), QX = new Float64Array(TR), QY = new Float64Array(TR), QZ = new Float64Array(TR), QR = new Float64Array(TR);

  var KNOWN = { idle: 1, sit: 1, reel: 1, fly: 1, twist: 1, drop: 1, fall: 1, out: 1, cheer: 1, sad: 1, soar: 1 };
  function resolve(s, bonked) {
    var st = s.state, mood = s.mood;
    if (st === 'swing' || st === 'haul' || st === 'zip') st = 'reel'; else if (st === 'dead') st = s.cause === 'flood' || s.cause === 'water' ? 'out' : 'fall'; else if (st === 'win') st = 'cheer'; else if (st === 'lose') st = 'sad'; else if (st === 'ride') st = 'twist';
    if (!KNOWN[st]) st = s.tongue ? 'reel' : num(s.speed, 0) > 0.3 ? 'fly' : 'idle';
    if (mood === 'win' && st !== 'cheer' && st !== 'twist') st = 'soar'; else if (mood === 'lose' && st !== 'fall' && st !== 'out') st = 'sad'; else if (mood === 'home' && st !== 'cheer' && st !== 'sad') st = 'idle';
    if (bonked && st !== 'out') st = 'fall'; return st;
  }
  function pose(g, s) { try { return pose0(g, s || {}); } catch (e) { window.CHAM.error = String(e && e.stack || e); return false; } }
  function pose0(g, s) {
    var S = g && g.userData && g.userData.st; if (!S) return false;
    var V = S.V, W = S.W, B = S.bones, t = num(s.t, S.t + 1 / 60), dt = t - S.t, k = S.k, alt = S.alt, i, j, q; if (dt < 0 || dt > 0.25) dt = 1 / 60; dt = Math.min(dt, 0.05); S.t = t;
    var bk = num(s.bonk, 9), st = resolve(s, bk >= 0 && bk < 1.15), sp = clamp(num(s.speed, st === 'fly' ? 0.7 : 0), 0, 1), ch = clamp(Math.max(num(s.charge, 0), num(s.load, 0)), 0, 1), dir = s.dir < 0 ? -1 : 1, home = s.mood === 'home';
    g.rotation.y = 0; var gs = abs(g.scale.x) || 1; g.scale.x = dir * gs;                                // mirrored, so the face always turns to the camera
    if (st !== S.prev) { change(S, S.prev, st, sp); S.prev = st; S.since = t; }
    // how the whole body moves on screen, from the group's own position
    var wx = g.position.x, wy = g.position.y, mx = (wx - S.gx) * dir / (gs * SZ), my = (wy - S.gy) / (gs * SZ); S.gx = wx; S.gy = wy; if (S.first || dt <= 0 || abs(mx) + abs(my) > 2.5) mx = my = 0; else { mx /= dt; my /= dt; }
    var f0 = 1 - exp(-dt * 14); S.pvx = S.vx; S.pvy = S.vy; S.vx += (mx - S.vx) * f0; S.vy += (my - S.vy) * f0; var ax = S.vx - S.pvx, ay = S.vy - S.pvy;
    // tongue target in model space
    var T = s.tongue, on = !!(T && isFinite(T.x) && isFinite(T.y)) && st !== 'fall' && st !== 'out', Ax = 0, Ay = 0, Az = 0, ang = 1.2;
    if (on) S.fat = T.thick ? 2.1 : 1;                                          // the twist's tongue must read from across the tree
    if (on) { Ax = dir * T.x / SZ; Ay = T.y / SZ; Az = num(T.z, 0) / SZ; var al = Math.hypot(Ax, Ay); if (al > 0.6) { Ax -= Ax / al * 0.12; Ay -= Ay / al * 0.12; } Az = Math.max(Az, -0.1) + 0.1; ang = Math.atan2(Ay, Ax); if (ang < -PI / 2) ang += TAU; }
    if (on !== S.tOn) { S.tOn = on; S.tSince = t; S.stuck = false; if (!on) { S.back = true; } } var tAge = t - S.tSince;
    if (on) { S.last[0] = Ax; S.last[1] = Ay; S.last[2] = Az; if (!S.stuck && tAge > 0.085) { S.stuck = true; W[STR] += 3.2; W[JAW] += 5; W[CRS] += 6; } }

    // ---- targets: rest first, then what this state changes ----
    tv.set(REST); kv.set(RK); zv.set(RZ);
    var br = sin(t * 2.6 + k), sway = sin(t * 1.25 + k), blinkP = (t + k * 1.37) % 3.7, blink = blinkP < 0.13 || (blinkP > 0.26 && blinkP < 0.36 && k % 3 === 1) ? 1 : 0, spinV = 0, rollV = 0, wave = 0.05, waveW = 2.2, happy = 0, dizzy = 0, flick = 0, loll = 0;
    var nx = 0.62, ny = 0.1, nz = 0.78, fx = 0.9, fy = 0.1, fz = -0.3, lidT = alt ? 0.3 : 0.05, lidB = alt ? 0.12 : 0.04, tilt = alt ? -0.2 : 0.06, pup = alt ? 0.38 : 0.42;
    var ws = Math.floor(t * 0.9 + k * 0.37), wa = hash(ws + k * 3.1) * TAU, wr = hash(ws * 1.7 + k) > 0.35 ? 0.55 : 0; fx += cos(wa) * wr * 0.5; fy += sin(wa) * wr; if (hash(ws + 9.3) > 0.72) { nx += cos(wa * 1.7) * 0.5; ny += sin(wa * 1.7) * 0.45; }
    if (st === 'idle' || st === 'sit') {
      plant(); A(PY, 0.018 + 0.007 * br); A(SQ, 0.022 * br); A(PX, 0.012 * sway); A(PITCH, 0.05 + 0.015 * sway); A(ROLL, 0.03 * sin(t * 0.8 + k)); A(HP, 0.04 + 0.03 * sin(t * 1.1 + k)); A(HR, 0.05 * sin(t * 0.7 + k * 2)); A(HY, -0.4 + 0.12 * sin(t * 0.55 + k)); fx -= 0.08; fz += 0.25; A(CURL, 1 + 0.05 * sin(t * 1.1 + k)); A(SIDE, 0.03 * sway); wave = 0.035;
      // small business, one bit every few seconds, different for each colour
      var cyc = (t + k * 1.9) / (home ? 4.2 : 5.6), cn = Math.floor(cyc), cf = (cyc - cn) * (home ? 4.2 : 5.6), pick = Math.floor(hash(cn * 3.3 + k * 7.7) * 4), en = ss(0.2, 0.5, cf) * ss(2.1, 1.7, cf);
      if (on || ch > 0.02) en = 0;
      if (en > 0) { if (pick === 0) { L(0, 1, 0.42, 0.34 + 0.05 * sin(t * 15), 0.34 + 0.07 * cos(t * 15), 300); A(PITCH, 0.12); A(HR, -0.16 * en); A(JAW, 0.32 * en); lidB += 0.35 * en; }                 // wave
        else if (pick === 1) { A(CURL, 1 - 0.75 * en); wave = 0.035 + 0.16 * en; waveW = 7; A(HY, 0.12); A(HP, 0.12); }                                                                            // uncurl and wag the tail
        else if (pick === 2) { A(HR, 0.34 * en * sin(cn * 9)); A(HY, -0.4 - 0.2 * en); A(HP, 0.1 * en); pup += 0.05 * en; lidT *= 1 - en; nx = 0.6; ny = 0.05; nz = 0.8; fx = 0.86; fy = 0.05; fz = 0.1; }                // curious tilt at the player
        else if (cf > 0.5 && cf < 1.0) { flick = sin((cf - 0.5) / 0.5 * PI); A(JAW, 0.3); A(HP, 0.12); } }                                                                                          // a quick lick
      if (home && !on && en <= 0) A(JAW, 0.16);
    } else if (st === 'reel') {
      var pa = clamp(on ? ang : 1.2, -0.7, 1.9), w0 = sin(t * 6);
      A(PITCH, pa - 0.06, 230, 0.34); A(YAW, -0.42); A(HY, -0.12); A(HP, 0.1); A(PY, 0); A(STR, 0.1 + 0.1 * sp); A(HB, 0.1 * w0); A(CB, 0.05); A(AIR, 1); A(CURL, 0.3); wave = 0.1; waveW = 5;
      arms(1, 0.5, -0.1 + 0.02 * w0, 0.2, 260); L(2, 1, -0.5, -0.3 + 0.05 * w0, 0.17, 90); L(3, 1, -0.42, -0.32 - 0.05 * w0, 0.17, 80); lidT = 0; lidB = 0.05; pup += 0.03;
    } else if (st === 'fly') {
      var up = clamp(num(s.vy, sp > 0.35 ? 30 : 0) / 30, -1, 1), u = Math.max(0, up), dn = Math.max(0, -up), mid = 1 - abs(up), lean = clamp(num(s.ang, 0), -0.8, 0.8) * dir;
      A(PITCH, u * (1.12 - lean * 0.5) + mid * 0.42 - dn * 0.2, 150, 0.42); A(YAW, -0.45 - 0.12 * dn); A(STR, u * (0.1 + 0.2 * sp) + 0.02, 220); A(CB, -0.1 * u + 0.12 * mid + 0.2 * dn); A(HB, 0.12 * u - 0.15 * mid - 0.22 * dn); A(AIR, 1); A(CURL, 0.12 * u + 0.75 * mid + 0.22 * dn); A(LIFT, -0.65 * dn); A(HP, -0.24 * u - 0.05 * mid - 0.12 * dn);
      A(JAW, 0.55 * u + 0.3 * mid + 0.62 * dn); wave = 0.09 + 0.08 * dn; waveW = 9; A(RIB, u * ss(0.25, 0.8, sp));
      var tuck = mid * 0.12; for (i = 0; i < 2; i++) L(i, 1, u * (i ? 0.56 : -0.06) + mid * 0.4 + dn * 0.3, u * (i ? 0.1 : -0.3) + mid * -0.12 + dn * (0.32 + 0.1 * sin(t * 17 + i * 2)), 0.36 + mid * 0.04 + dn * 0.12, 170);
      for (i = 2; i < 4; i++) L(i, 1, -0.5 * u - (0.26 - tuck) * mid - 0.36 * dn, -0.24 * u - 0.24 * mid - (0.18 + 0.08 * sin(t * 15 + i * 2)) * dn, 0.14 + 0.22 * mid + 0.22 * dn, 150);
      lidT = 0; lidB = 0.22 * u; pup -= 0.09 * dn; nx = 0.8; ny = 0.25 * u - 0.5 * dn; nz = 0.6; fx = 0.95; fy = 0.3 * u - 0.45 * dn; fz = -0.2;
    } else if (st === 'soar') {                                                                               // the victory flight on the result screen
      var fl = sin(t * 2.4 + k); A(PITCH, 0.22 + 0.13 * sin(t * 1.9 + k), 90); A(YAW, -0.6 + 0.12 * sin(t * 1.1)); A(ROLL, 0.22 * fl); A(PY, 0.05 * fl); A(STR, 0.07); A(CB, 0.14); A(HB, -0.12 + 0.05 * fl); A(AIR, 1); A(CURL, 0.45 + 0.12 * fl); A(LIFT, -0.12); A(HP, 0.12); A(HY, -0.25); A(HR, 0.12 * sin(t * 1.7)); A(JAW, 0.85 + 0.12 * sin(t * 8)); wave = 0.12; waveW = 6;
      L(0, 1, 0.3, 0.3 + 0.07 * sin(t * 7), 0.46, 160); L(1, 1, 0.5, 0.28 + 0.07 * sin(t * 7 + 1), 0.42, 160); L(2, 1, -0.46, -0.24 + 0.05 * sin(t * 6), 0.24, 130); L(3, 1, -0.52, -0.16 + 0.05 * sin(t * 6 + 2), 0.26, 130); happy = blinkP > 2.2 ? 1 : 0; lidT = 0; A(RIB, 0.7); loll = 0.5;
    } else if (st === 'twist') {
      rollV = 15; A(PITCH, on ? clamp(ang, 0.2, 1.8) : 1.25, 200); A(YAW, -0.25); A(HY, 0); A(HP, 0.05); A(STR, 0.26); A(AIR, 1); A(CURL, 0.55); A(JAW, 0.8); A(GLOW, 0.8 + 0.2 * sin(t * 14)); A(RIB, 1); wave = 0.14; waveW = 12; arms(1, 0.5, -0.06, 0.13, 300); legs(1, -0.5, -0.14, 0.1, 220); lidT = 0; lidB = 0.3; nx = 0.9; nz = 0.4; fz = -0.4;
    } else if (st === 'drop') {
      A(PITCH, 0.3, 160); A(PY, 0.03); A(STR, -0.02); A(SQ, 0.14); A(AIR, 1); A(CURL, 0.3); A(LIFT, -1.0); A(HP, -0.3); A(JAW, 0.4); wave = 0.1; waveW = 9; arms(1, 0.27, 0.42 + 0.05 * sin(t * 16), 0.33, 200); legs(2, -0.12, -0.42, 0.24, 180); L(3, 2, 0.02, -0.4, 0.22, 180); lidT = 0; pup += 0.02; nx = 0.65; ny = -0.55; nz = 0.6; fx = 0.8; fy = -0.6; fz = -0.2;
    } else if (st === 'fall') {
      spinV = -9.5 + 3 * sin(t * 4); dizzy = 1; A(YAW, -0.55 + 0.35 * sin(t * 5)); A(ROLL, 0.35 * sin(t * 6)); A(SQ, 0.08 * sin(t * 13)); A(AIR, 1); A(CURL, 0.45 + 0.35 * sin(t * 6)); A(JAW, 0.95 + 0.15 * sin(t * 12)); A(HR, 0.3 * sin(t * 8)); A(HP, 0.15); wave = 0.2; waveW = 13; loll = 1; lidT = lidB = 0;
      for (i = 0; i < 4; i++) L(i, 1, (i < 2 ? 0.36 : -0.34) + 0.2 * sin(t * 15 + i * 1.7), -0.12 + 0.3 * cos(t * 15 + i * 1.7), 0.38, 380);
    } else if (st === 'out') {                                                                                // belly up, bobbing on the water
      var bob = sin(t * 1.9 + k); A(ROLL, PI + 0.12 * sin(t * 1.3), 60, 0.4); A(YAW, 0.35 + 0.1 * sin(t * 0.7), 40); A(PITCH, 0.07 * bob, 50); A(PY, 0.05 * bob - 0.02, 60); A(CB, -0.12); A(HB, 0.1); A(AIR, 1); A(CURL, 0.6 + 0.06 * bob); A(HP, -0.3); fx = 0.45; fy = 0.12; fz = -0.85; A(HY, 0.1); A(JAW, 0.5); wave = 0.07; loll = 1; dizzy = 1; lidT = 0.2; lidB = 0.1; tilt = 0.25; pup = 0.26;
      var tz = Math.max(0, sin(t * 1.1)) > 0.9 ? 0.05 * sin(t * 30) : 0; arms(1, 0.3, -0.3, 0.32, 60); L(2, 1, -0.26, -0.42 + tz, 0.2, 60); L(3, 1, -0.36, -0.36 - tz, 0.24, 60);
    } else if (st === 'cheer') {
      var hp = (t * 1.55 + k * 0.31) % 1, hop = Math.max(0, sin(clamp((hp - 0.16) / 0.68, 0, 1) * PI)), land = ss(0.18, 0.02, hp) + ss(0.84, 0.97, hp), wv = sin(t * 13 + k);
      A(PITCH, 1.02 + 0.08 * sin(t * 4.8), 170, 0.36); A(YAW, -0.85); A(PX, -0.1); A(PY, 0.09 + 0.24 * hop - 0.05 * land, 520, 0.5); A(STR, 0.1 * hop - 0.13 * land, 400, 0.3); A(CB, -0.12); A(HP, -0.8); A(HY, 0.12 + 0.16 * sin(t * 4.8)); A(HR, 0.2 * sin(t * 4.8)); A(JAW, 0.95); A(CURL, 1 + 0.1 * hop); A(LIFT, -1.1); A(AIR, 0.7); wave = 0.1; waveW = 9;
      L(0, 2, 0.2 + 0.07 * wv, 0.56 + 0.05 * hop, 0.52, 260); L(1, 2, 0.2 - 0.07 * wv, 0.58 + 0.05 * hop, 0.52, 260); if (hop > 0.05) legs(2, -0.12, -0.42 - 0.05 * hop, 0.24, 320); else legs(0, -0.12, FOOT + 0.045, 0.24, 520); happy = 1; lidT = 0;
    } else if (st === 'sad') {
      var sg = Math.pow(Math.max(0, sin(t * 1.1 + k)), 3), sn = (t * 0.7 + k * 0.3) % 1 < 0.12 ? sin(t * 40) * 0.03 : 0;
      plant(260); A(PITCH, -0.09, 60); A(PY, -0.045 + 0.035 * sg, 70); A(SQ, -0.07 + 0.1 * sg, 80); A(YAW, -0.62); A(HP, -0.5 + 0.2 * sg + sn, 70); A(HY, -0.3 + 0.1 * sin(t * 0.8), 50); A(HR, 0.12); A(CB, -0.1); A(CURL, 0.1, 40); A(LIFT, 0.55, 50); A(JAW, 0.06 + 0.1 * sg); wave = 0.02; waveW = 1.2; lidT = 0.4 + 0.1 * sg; lidB = 0.05; tilt = 0.42; pup = 0.46; nx = 0.75; ny = -0.35; nz = 0.6; fx = 0.9; fy = -0.35; fz = -0.1;
    }
    if (ch > 0.01 && (st === 'idle' || st === 'sit' || st === 'reel')) {                                       // wind-up: crouch, coil, tremble, stare at the target
      A(PY, -0.1 * ch, 420, 0.5); A(PX, -0.07 * ch); A(SQ, -0.24 * ch, 420, 0.5); A(PITCH, 0.3 * ch + 0.012 * sin(t * 55) * ch); A(CB, 0.16 * ch); A(HP, 0.26 * ch); A(CURL, 1 + 0.22 * ch); lidB += 0.25 * ch; lidT = 0; tilt = -0.25; A(CRS, -0.25 * ch); if (st === 'reel') plant(); A(AIR, 0); }
    if (on) { A(JAW, Math.max(tv[JAW], 0.5), 700, 0.5); if (st !== 'reel') { A(HP, clamp(ang, -0.5, 0.9) * 0.55); A(HY, -0.1); A(PITCH, tv[PITCH] + clamp(ang, -0.3, 0.9) * 0.2); } }
    else if (S.back && tAge < 0.17) A(JAW, 0.45, 700, 0.5);
    if (S.back && !on && tAge > 0.17) { S.back = false; W[HS] -= 5; W[JAW] -= 8; W[CRS] -= 6; }                 // the tongue slaps home: gulp
    if (s.glow && tv[GLOW] < 0.5) A(GLOW, 0.5 + 0.12 * sin(t * 10)); if (s.bask) lidT = 1;
    var stam = num(s.stamina, 1); if (stam < 0.25 && st !== 'fall' && st !== 'out') lidT = Math.max(lidT, 0.4);
    if (happy) { lidB = 1; lidT = 0.12; tilt = 0; } if (dizzy) blink = 0;
    A(LT, blink && !happy ? 1 : lidT, blink ? 1600 : 0); A(LB, blink && !happy ? 0.35 : lidB); A(TILT, tilt); A(PUP, clamp(pup, 0.2, 0.5)); A(DIZ, dizzy);

    // eyes: `look` (world point), else the tongue target, else wander. Directions are in head space.
    var RH = S.R[3], lk = s.look, have = false, lx = 0, ly = 0, lz = 0, e0;
    if (lk && isFinite(lk.x) && isFinite(lk.y)) { lx = (lk.x - wx) * dir / (gs * SZ); ly = (lk.y - wy) / (gs * SZ); lz = num(lk.z, g.position.z) - g.position.z; lz = lz / (gs * SZ) + 0.35; have = true; } else if (on) { lx = Ax; ly = Ay; lz = Az + 0.3; have = true; }
    GZ[0] = nx; GZ[1] = ny; GZ[2] = nz; GZ[3] = fx; GZ[4] = fy; GZ[5] = fz;
    if (have && !happy && !dizzy && st !== 'out') { e0 = xf(B[B_HEAD], EYE[0], EYE[1], 0); lx -= e0[0]; ly -= e0[1]; lz -= e0[2]; for (i = 0; i < 2; i++) { if (i && !on && ch < 0.2 && st !== 'fly' && hash(ws + 4.1) > 0.45) break;      // the far eye sometimes minds its own business
      j = i * 3; GZ[j] = RH[0] * lx + RH[3] * ly + RH[6] * lz; GZ[j + 1] = RH[1] * lx + RH[4] * ly + RH[7] * lz; GZ[j + 2] = RH[2] * lx + RH[5] * ly + RH[8] * lz; } }
    for (i = 0; i < 2; i++) { j = i * 3; var D = ED[i].D, gl = Math.hypot(GZ[j], GZ[j + 1], GZ[j + 2]) || 1, gx = GZ[j] / gl, gy = GZ[j + 1] / gl, gz = GZ[j + 2] / gl, dp = gx * D[0] + gy * D[1] + gz * D[2], lim = 0.6;             // stay inside the socket's reach
      if (dp < lim) { var pxx = gx - D[0] * dp, pyy = gy - D[1] * dp, pzz = gz - D[2] * dp, pl = Math.hypot(pxx, pyy, pzz) || 1, sl = sqrt(1 - lim * lim) / pl; gx = D[0] * lim + pxx * sl; gy = D[1] * lim + pyy * sl; gz = D[2] * lim + pzz * sl; }
      A(GN + j, gx, have ? 420 : 0); A(GN + j + 1, gy, have ? 420 : 0); A(GN + j + 2, gz, have ? 420 : 0); }

    // ---- springs ----
    W[CRS] += clamp(-ax * 0.5 - ay * 0.4, -3, 3); W[HP] += clamp(-ay * 0.35, -2, 2);
    if (S.first) { for (i = 0; i < NC; i++) { V[i] = tv[i]; W[i] = 0; } } else { var n = Math.max(1, Math.ceil(dt / 0.007)), h = dt / n; for (q = 0; q < n; q++) for (i = 0; i < NC; i++) { W[i] += (kv[i] * (tv[i] - V[i]) - 2 * zv[i] * sqrt(kv[i]) * W[i]) * h; V[i] += W[i] * h; } }
    // free spins that always finish on a whole turn
    if (spinV) { S.spinW += (spinV - S.spinW) * (1 - exp(-dt * 12)); S.spin += S.spinW * dt; } else if (S.spin) { S.spin = settle(S, 'spinW', S.spin, dt); }
    if (rollV) { S.rollW += (rollV - S.rollW) * (1 - exp(-dt * 12)); S.roll += S.rollW * dt; } else if (S.roll) { S.roll = settle(S, 'rollW', S.roll, dt); }

    // ---- skeleton ----
    var R0 = S.R[0], R1 = S.R[1], R2 = S.R[2], R4 = S.R[4], pitch = V[PITCH] + S.spin, str = Math.max(-0.45, V[STR]), sq = Math.max(-0.5, V[SQ]), sx = (1 + str) / sqrt(1 + sq), sy = (1 + sq) / sqrt(1 + str), szz = 1 / sqrt((1 + str) * (1 + sq)), px = V[PX], py = V[PY], pz = V[PZ], p;
    euler(R0, pitch, V[YAW], V[ROLL] + S.roll); put4(B[0], R0, sx, sy, szz, px, py, pz, 0, 0, 0);
    euler(RA, V[CB], 0, 0); mul(R1, R0, RA); p = xf(B[0], CHEST_P[0], CHEST_P[1], 0); put4(B[B_CHEST], R1, sx, sy, szz, p[0], p[1], p[2], CHEST_P[0], CHEST_P[1], 0);
    euler(RA, V[HB], 0, 0); mul(R2, R0, RA); p = xf(B[0], HIP_P[0], HIP_P[1], 0); put4(B[B_HIP], R2, sx, sy, szz, p[0], p[1], p[2], HIP_P[0], HIP_P[1], 0);
    var hs = clamp(V[HS], -0.3, 0.3); euler(RA, V[HP] - V[CB] * 0.6, V[HY], V[HR]); mul(RH, R1, RA); p = xf(B[B_CHEST], NECK[0], NECK[1], 0); put4(B[B_HEAD], RH, 1 + hs, 1 - hs * 0.8, 1 - hs * 0.3, p[0], p[1], p[2], NECK[0], NECK[1], 0);
    var jaw = clamp(V[JAW], -0.04, 1.15); euler(RA, OPEN + 0.055 - jaw * 0.66, 0, 0); mul(R4, RH, RA); p = xf(B[B_HEAD], HINGE[0], HINGE[1], 0); put4(B[B_JAW], R4, 1, 1, 1, p[0], p[1], p[2], HINGE[0], HINGE[1], 0);
    euler(RA, V[CRS] * 0.5, 0, V[CRS] * 0.2); mul(R4, RH, RA); p = xf(B[B_HEAD], CREST_P[0], CREST_P[1], 0); put4(B[B_CREST], R4, 1, 1, 1, p[0], p[1], p[2], CREST_P[0], CREST_P[1], 0);
    for (i = 0; i < 2; i++) { var E = ED[i], j3 = GN + i * 3, dx = V[j3], dy = V[j3 + 1], dz = V[j3 + 2], dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl; var ux = dz, uz = -dx, ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;      // u = up x d
      RA[0] = ux; RA[3] = 0; RA[6] = uz; RA[1] = dy * uz; RA[4] = dz * ux - dx * uz; RA[7] = -dy * ux; RA[2] = dx; RA[5] = dy; RA[8] = dz; for (q = 0; q < 3; q++) { RB[q * 3] = E.U[q]; RB[q * 3 + 1] = E.V[q]; RB[q * 3 + 2] = E.D[q]; }
      mulT(RC, RA, RB); mul(RD, RH, RC); p = xf(B[B_HEAD], E.c[0], E.c[1], E.c[2]); var es = 1 + clamp(-hs * 0.4, -0.1, 0.1); put4(B[B_EYE + i], RD, es, es, es, p[0], p[1], p[2], E.c[0], E.c[1], E.c[2]); }

    // limbs: springy targets, then two-bone IK (a limb may stretch a little, like rubber)
    var cy = cos(V[YAW]), syw = sin(V[YAW]), air = clamp(V[AIR], 0, 1);
    for (i = 0; i < 4; i++) { var o = i * 3, X = LX[o], Y = LX[o + 1], Z = LX[o + 2], m = LM[i], lim0 = LIMB[i], sb = B[i < 2 ? B_CHEST : B_HIP], bi = B_LIMB + o;
      if (m === 1) { p = xf(B[0], X, Y, Z); X = p[0]; Y = p[1]; Z = p[2]; } else { var xx = X * cy + Z * syw; Z = -X * syw + Z * cy; X = xx; if (m === 2) { X += px; Y += py; Z += pz; } }
      if (S.first) { S.lp[o] = X; S.lp[o + 1] = Y; S.lp[o + 2] = Z; } else spring3(S.lp, S.lv, o, X, Y, Z, LK[i], m === 0 ? 0.75 : 0.36, dt);
      p = xf(sb, lim0.s[0], lim0.s[1], lim0.s[2]); var hx = p[0], hy = p[1], hz = p[2]; rot(R0, lim0.p[0], lim0.p[1], lim0.p[2]);
      var tx = S.lp[o] - hx, ty = S.lp[o + 1] - hy, tz0 = S.lp[o + 2] - hz, tl = Math.hypot(tx, ty, tz0) || 1, mxl = (L1 + L2) * 1.28, mn = 0.17, kf = tl > mxl ? mxl / tl : tl < mn ? mn / tl : 1; tx = hx + tx * kf; ty = hy + ty * kf; tz0 = hz + tz0 * kf;
      ik(hx, hy, hz, tx, ty, tz0, v3[0], v3[1], v3[2]); var ex = IK[0], ey = IK[1], ez = IK[2], sS = IK[6], sT = 1 / sqrt(sS), F = LF[i];
      frame(RA, ex - hx, ey - hy, ez - hz, IK[3], IK[4], IK[5]); limbM(B[bi], RA, F.up, sS, sT, hx, hy, hz, lim0.s);
      frame(RA, tx - ex, ty - ey, tz0 - ez, IK[3], IK[4], IK[5]); limbM(B[bi + 1], RA, F.lo, sS, sT, ex, ey, ez, F.e);
      mulT(RB, RA, F.lo); euler(RC, 0, V[YAW], 0); blend(RD, RC, RB, air); put4(B[bi + 2], RD, 1, 1, 1, tx, ty, tz0, lim0.h[0], lim0.h[1], lim0.h[2]); }

    // tail: a chain of springs; it lags behind every turn of the body, then catches up
    var turn = clamp(pitch - S.pp, -0.5, 0.5); S.pp = pitch; if (S.first) turn = 0; var cu = V[CURL], lift = V[LIFT], TA = S.ta, TW = S.tw, R5 = S.R[5]; p = xf(B[B_HIP], TX[0], TY, 0); var qx = p[0], qy = p[1], qz = p[2]; R5.set(R2);
    for (j = 0; j < NT; j++) { var ju = j / (NT - 1), tgt = j < 4 ? (0.16 * cu - 0.1 * (1 - cu)) * (1 - j * 0.2) + lift * 0.3 : 0, side = V[SIDE] * 0.3 + 0.012 * cu; tgt -= cu * (j < 2 ? 0.02 : 0.27 + 0.62 * Math.pow((j - 2) / (NT - 3), 1.25)); tgt += wave * sin(t * waveW - j * 0.55) * (0.5 + ju); side += wave * 0.7 * cos(t * waveW * 0.7 - j * 0.5);
      var tk = 230 - 120 * ju; if (S.first) { TA[j * 2] = tgt; TA[j * 2 + 1] = side; } else { if (j < 6) TW[j * 2] -= clamp(turn / Math.max(dt, 0.004), -14, 14) * 0.11; if (j < 8) { TW[j * 2] += clamp(ay * 0.12 - ax * 0.05, -1.5, 1.5); } spring2(TA, TW, j * 2, tgt, tk, 0.26, dt); spring2(TA, TW, j * 2 + 1, side, tk, 0.35, dt); }
      euler(RA, clamp(TA[j * 2], -1.3, 1.1), clamp(TA[j * 2 + 1], -0.6, 0.6), 0); mul(RB, R5, RA); R5.set(RB); var ts = j ? 1 + str * 0.5 : 1, tn = j ? 1 / sqrt(ts) : 1; put4(B[B_TAIL + j], R5, ts, tn, tn, qx, qy, qz, TX[j], TY, 0); p = xf(B[B_TAIL + j], TX[j + 1], TY, 0); qx = p[0]; qy = p[1]; qz = p[2]; }

    drawFx(S, t, tAge, on, Ax, Ay, Az, flick, loll, pitch, sp, st);
    var U = S.U; U.uTm.value = t % 100; U.uGlw.value = Math.max(0, V[GLOW]); U.uFace.value.x = clamp(V[PUP], 0.15, 0.56); U.uEyeN.value.set(clamp(V[LT], 0, 1.05), clamp(V[LB], 0, 1.05), V[TILT], clamp(V[DIZ], 0, 1)); U.uEyeF.value.copy(U.uEyeN.value);
    S.first = false; return true;
  }
  function change(S, a, b, sp) {                                                                              // kicks on state changes; the springs do the rest
    if (!a) return; var W = S.W, air = a !== 'idle' && a !== 'sit' && a !== 'sad' && a !== 'cheer';
    if ((b === 'idle' || b === 'sit') && air) { W[SQ] -= 6.5; W[PY] -= 2.1; W[HP] -= 3; W[CRS] -= 5; W[LT] += 14; }                    // landing: splat, nod, blink
    if ((b === 'fly' || b === 'twist') && a !== 'fall') { W[STR] += 5.5 + 3 * sp; W[CRS] -= 7; }                                        // slung
    if (b === 'fall') { W[SQ] -= 5; W[HP] += 5; W[CRS] += 8; }
    if (b === 'out') { W[SQ] -= 4; W[PY] -= 1.5; } if (b === 'cheer') W[STR] += 3; if (b === 'reel') W[STR] -= 2;
  }
  function settle(S, w, v, dt) { var g = S[w] < 0 ? Math.floor((v - 0.4) / TAU + 0.35) * TAU : Math.ceil((v + 0.4) / TAU - 0.35) * TAU, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (var i = 0; i < n; i++) { S[w] += (110 * (g - v) - 15 * S[w]) * h; v += S[w] * h; } if (abs(v - g) < 0.02 && abs(S[w]) < 0.2) { S[w] = 0; v = 0; S.pp -= g; } return v; }
  function spring2(a, w, i, x, k, z, dt) { var n = dt > 0.009 ? Math.ceil(dt / 0.009) : 1, h = dt / n, c = 2 * z * sqrt(k); for (var q = 0; q < n; q++) { w[i] += (k * (x - a[i]) - c * w[i]) * h; a[i] += w[i] * h; } }
  function spring3(a, w, i, x, y, z, k, d, dt) { spring2(a, w, i, x, k, d, dt); spring2(a, w, i + 1, y, k, d, dt); spring2(a, w, i + 2, z, k, d, dt); }
  function limbM(b, F, F0, s, w, px, py, pz, c) {                                                              // posed frame * stretch * inverse rest frame
    RB[0] = F[0] * s; RB[3] = F[3] * s; RB[6] = F[6] * s; RB[1] = F[1] * w; RB[4] = F[4] * w; RB[7] = F[7] * w; RB[2] = F[2] * w; RB[5] = F[5] * w; RB[8] = F[8] * w; mulT(RC, RB, F0); put4(b, RC, 1, 1, 1, px, py, pz, c[0], c[1], c[2]); }
  function blend(o, a, b, f) { for (var i = 0; i < 9; i++) o[i] = a[i] + (b[i] - a[i]) * f;                    // lerp two rotations, then square the axes up again
    var l = Math.hypot(o[0], o[3], o[6]) || 1; o[0] /= l; o[3] /= l; o[6] /= l; var d = o[0] * o[1] + o[3] * o[4] + o[6] * o[7]; o[1] -= o[0] * d; o[4] -= o[3] * d; o[7] -= o[6] * d; l = Math.hypot(o[1], o[4], o[7]) || 1; o[1] /= l; o[4] /= l; o[7] /= l;
    o[2] = o[3] * o[7] - o[6] * o[4]; o[5] = o[6] * o[1] - o[0] * o[7]; o[8] = o[0] * o[4] - o[3] * o[1]; }

  // the tongue starts deep in the throat, always leaves between the lips along the snout, then heads for its target
  function drawFx(S, t, tAge, on, Ax, Ay, Az, flick, loll, pitch, sp, st) {
    var V = S.V, B = S.bones, fx = S.fx, rib = V[RIB], P = fx.geometry.attributes.position, N = fx.geometry.attributes.normal, a = P.array, nn = N.array, i, j, p, jaw = clamp(V[JAW], 0, 1.1);
    var ly = lipY(0.7) - 0.004 - jaw * 0.045; p = xf(B[B_HEAD], 0.7, ly, 0); var mx = p[0], my = p[1], mz = p[2]; p = xf(B[B_HEAD], 0.5, lipY(0.5) - 0.03 - jaw * 0.02, 0); var ix = p[0], iy = p[1], iz = p[2], RH = S.R[3];
    var fwx = RH[0], fwy = RH[3], fwz = RH[6], tx = 0, ty = 0, tz = 0, wob = 0, freq = 9, phase = 0, bulb = 1, flat = 0, show = true, thin = 1;
    if (on) { var h = clamp(tAge / 0.085, 0, 1), e = 1 - (1 - h) * (1 - h); tx = lerp(mx, Ax, e); ty = lerp(my, Ay, e); tz = lerp(mz, Az, e); var a1 = Math.max(0, tAge - 0.085); wob = h < 1 ? 0.05 : 0.17 * exp(-a1 * 8); phase = tAge * 34; flat = h < 1 ? -0.25 : 0.45 + 0.5 * exp(-a1 * 9) * cos(a1 * 34); }
    else if (S.back && tAge < 0.17) { var r = 1 - tAge / 0.17; r = r * r * (3 - 2 * r); tx = lerp(mx + fwx * 0.05, S.last[0], r); ty = lerp(my + fwy * 0.05, S.last[1], r); tz = lerp(mz, S.last[2], r); wob = 0.22 * (1 - r) + 0.05; freq = 9; phase = tAge * 60; thin = 1.15; }
    else if (loll > 0) { if (st === 'soar') { tx = mx - 0.2 + 0.03 * sin(t * 9); ty = my - 0.17 + 0.06 * sin(t * 9 + 1); tz = mz + 0.3; } else if (st === 'out') { tx = mx + fwx * 0.16; ty = my - 0.14 * loll; tz = mz + 0.24; } else { var w0 = -S.spinW * 0.02; tx = mx + fwx * 0.2 - fwy * w0 + 0.05 * sin(t * 14); ty = my + fwy * 0.2 + fwx * w0 - 0.18; tz = mz + 0.16; } wob = 0.035; phase = t * 13; freq = 7; bulb = 0.85; thin = 1.25; }
    else if (flick > 0.01) { tx = mx + (fwx * 0.3 - RH[1] * -0.1) * flick; ty = my + (fwy * 0.3 + RH[4] * 0.1) * flick; tz = mz + fwz * 0.3 * flick; bulb = 0.75; wob = 0.02; phase = t * 20; }
    else show = false;
    fx.visible = show || rib > 0.03; if (!fx.visible) return;
    var v = 0, dx = tx - mx, dy = ty - my, dz = tz - mz, D = Math.hypot(dx, dy, dz) || 1e-3, c = Math.min(0.32, D * 0.42), cx = mx + fwx * c, cyy = my + fwy * c, cz = mz + fwz * c, NS = 21, px = -dy / D, py = dx / D, rBase = 0.046 * thin * Math.min(1.35, S.fat), rMid = clamp(0.042 - D * 0.0045, 0.02, 0.04) * thin * S.fat, rB = 0.082 * bulb * Math.min(1.5, S.fat) * clamp(D * 5, 0.4, 1);
    if (show) {
      for (i = 0; i < NS; i++) { if (i < 4) { var g0 = i / 4; QX[i] = lerp(ix, mx, g0); QY[i] = lerp(iy, my, g0); QZ[i] = lerp(iz, mz, g0); QR[i] = rBase; continue; }
        var u = (i - 4) / (NS - 5), m = 1 - u, env = sin(u * PI) * Math.min(1, u * 3), o = sin(u * freq - phase) * wob * Math.min(1, D) * env; QX[i] = m * m * mx + 2 * m * u * cx + u * u * tx + px * o; QY[i] = m * m * my + 2 * m * u * cyy + u * u * ty + py * o; QZ[i] = m * m * mz + 2 * m * u * cz + u * u * tz; QR[i] = lerp(rBase, rMid, ss(0, 0.35, u)) * (1 + 0.25 * ss(0.8, 1, u)); }
      var ex = QX[NS - 1] - QX[NS - 2], ey = QY[NS - 1] - QY[NS - 2], ez = QZ[NS - 1] - QZ[NS - 2], el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el; var lx = QX[NS - 1], lyy = QY[NS - 1], lz = QZ[NS - 1], fr = rB * (1 - 0.4 * flat), wr = rB * (1 + 0.3 * flat), BN = TR - NS;   // sticky bulb: splats flat when it grabs
      for (i = 0; i < BN; i++) { var th = 0.45 + (PI - 0.45) * i / (BN - 1), off = -cos(th) * fr; QX[NS + i] = lx + ex * off; QY[NS + i] = lyy + ey * off; QZ[NS + i] = lz + ez * off; QR[NS + i] = Math.max(0.0005, sin(th) * wr); }
      for (i = 0; i < TR; i++) { var i0 = Math.max(0, i - 1), i1 = Math.min(TR - 1, i + 1), Tx = i >= NS - 1 ? ex : QX[i1] - QX[i0], Ty = i >= NS - 1 ? ey : QY[i1] - QY[i0], Tz = i >= NS - 1 ? ez : QZ[i1] - QZ[i0], Tl = Math.hypot(Tx, Ty, Tz) || 1; Tx /= Tl; Ty /= Tl; Tz /= Tl;
        var ux = Ty, uy = -Tx, uz = 0, ul = Math.hypot(ux, uy); if (ul < 0.05) { ux = 1; uy = 0; ul = 1; } ux /= ul; uy /= ul; var wx = uy * Tz, wy = -ux * Tz, wz = ux * Ty - uy * Tx, nt = i < NS ? 0 : -cos(0.45 + (PI - 0.45) * (i - NS) / (BN - 1)), nr = sqrt(1 - nt * nt);
        for (j = 0; j <= TS; j++, v += 3) { var an = j / TS * TAU, co = cos(an), si = sin(an), Nx = ux * co + wx * si, Ny = uy * co + wy * si, Nz = uz * co + wz * si; a[v] = QX[i] + Nx * QR[i]; a[v + 1] = QY[i] + Ny * QR[i]; a[v + 2] = QZ[i] + Nz * QR[i]; nn[v] = Nx * nr + Tx * nt; nn[v + 1] = Ny * nr + Ty * nt; nn[v + 2] = Nz * nr + Tz * nt; } }
    } else { for (; v < TR * (TS + 1) * 3; v += 3) { a[v] = ix; a[v + 1] = iy; a[v + 2] = iz; } }
    // ribbons trail opposite to the way we move
    var sv = Math.hypot(S.vx, S.vy), rx = S.vx, ry = S.vy; if (sv < 1.5) { rx = cos(pitch); ry = sin(pitch); sv = 1; } rx /= -sv; ry /= -sv; var Lr = rib * (0.95 + 0.45 * sp);
    for (i = 0; i < RN; i++) { var of = (i - 1) * 0.17, bx = V[PX] - ry * of + rx * (0.3 + 0.1 * (i % 2)), by = V[PY] + rx * of + ry * (0.3 + 0.1 * (i % 2)) + 0.03, w = 0.075 * rib * (i === 1 ? 1.25 : 0.9), len = Lr * (i === 1 ? 1.1 : 0.8) * (0.92 + 0.08 * sin(t * 17 + i * 2));
      for (j = 0; j <= RS; j++) { var f = j / RS, wv = 0.035 * sin(f * 5 - t * 16 + i * 2) * f, gx = bx + rx * len * f - ry * wv, gy = by + ry * len * f + rx * wv, wd = rib > 0.03 ? w * (1 - f * 0.85) * ss(0, 0.12, f + 0.02) : 0; for (var q = -1; q < 2; q++, v += 3) { a[v] = gx - ry * wd * q; a[v + 1] = gy + rx * wd * q; a[v + 2] = -0.05; nn[v] = 0; nn[v + 1] = 0.3; nn[v + 2] = 0.95; } } }
    P.needsUpdate = true; N.needsUpdate = true;
  }

  // ---------------- 2D fallback (only when WebGL is missing): a small, friendly side view ----------------
  function portrait(g, x, y, size, o) {
    if (!g) return; o = o || {}; var k = idx(o.k), t = num(o.t, 0), mood = o.mood || 'home', S = num(size, 120) / 100, bad = mood === 'fall' || mood === 'trap' || mood === 'bird', sad = mood === 'lose', C = COLS[k], D = BAND[k], i, a, r;
    try { g.save(); g.translate(num(x, 0), num(y, 0)); g.scale(S, S * (1 + 0.02 * sin(t * 2.6))); g.rotate(mood === 'win' ? -0.3 : sad ? 0.08 : 0); g.lineCap = g.lineJoin = 'round';
      var line = function (c, w, f) { g.beginPath(); f(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }, blob = function (c, px, py, rx, ry, rr) { g.beginPath(); g.ellipse(px, py, rx, ry, rr || 0, 0, TAU); g.fillStyle = c; g.fill(); };
      var coil = function () { g.moveTo(-24, 2); g.quadraticCurveTo(-40, 8, -48, -2); for (i = 0; i < 22; i++) { a = 0.4 + i * 0.36; r = 14 * (1 - i / 26); g.lineTo(-42 - r * cos(a) * 0.9, -10 - r * sin(a) * -0.9 + (sad ? 10 : 0)); } }; line(C, 7, coil);
      var limb = function (c, hx, fx, bend) { line(c, 7, function () { g.moveTo(hx, 6); g.lineTo(hx + bend, 17); g.lineTo(fx, 29); }); blob(c, fx + 2, 30, 7, 4); }; limb(D, 14, 20, 6); limb(D, -16, -10, -8);
      blob(C, -4, 0, 28, 17, -0.08); blob(BELLY[k], -4, 8, 21, 8, -0.05); for (i = 0; i < 4; i++) line(D, 4, function () { g.moveTo(-20 + i * 10, -13 + abs(i - 1.5) * 1.5); g.lineTo(-21 + i * 10, -3); });
      limb(C, 10, 14, -7); limb(C, -20, -18, 8); g.beginPath(); g.moveTo(14, -18); g.quadraticCurveTo(6, -44, -4, -44); g.quadraticCurveTo(10, -50, 34, -26); g.fillStyle = CREST[k]; g.fill();
      blob(C, 27, -14, 20, 16, 0.1); blob(C, 40, -8, 14, 9, 0.1); line(INK, 2.4, function () { g.moveTo(51, -7); g.quadraticCurveTo(38, sad ? -10 : 2, 25, sad ? 0 : -8); });
      blob(D, 29, -23, 11.5, 11.5); blob('#fffaf0', 30, -23, 9, 9); if (bad) line(INK, 2.4, function () { g.moveTo(25, -28); g.lineTo(35, -18); g.moveTo(35, -28); g.lineTo(25, -18); }); else { blob(INK, 32, sad ? -21 : -23, 5, 5); blob('#ffffff', 33.6, sad ? -23 : -25, 1.8, 1.8); if (sad || k % 2) { g.beginPath(); g.arc(30, -23, 10, PI, TAU); g.lineTo(40, -25); g.lineTo(20, -25); g.fillStyle = D; g.fill(); } }
      blob('rgba(255,90,110,.45)', 26, -6, 4.5, 3); g.restore(); } catch (e) { try { g.restore(); } catch (e2) {} }
  }

  window.CHAM = { cols: COLS.slice(), build: build, pose: pose, portrait: portrait, mouth: [0.7 * SZ, lipY(0.7) * SZ, 0], foot: FOOT * SZ };
})();
