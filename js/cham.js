// CHAM: hero chameleon + sticky tongue. Plain script, defines window.CHAM. Never throws.
(function () {
  var OL = '#2b1a12';
  var COLS = ['#5bd23a', '#9a5cff', '#ff5fae', '#2fb0ff', '#ffc928', '#1fd6b0'];
  var TONGUE = ['#ff6f96', '#ffb03a', '#ff6f96', '#ff6f96', '#ff6f96', '#ff6f96']; // P2 gets a tangerine tongue so crossed tongues read
  var ORANGE = [255, 150, 30], RED = [240, 50, 40];
  var mem = {}, curK = 0;

  function hex(h) { h = String(h || '#5bd23a').replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; var n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  function rgb(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hash(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function now() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  var WHITE = [255, 255, 255], INK = hex(OL);

  // body palette for colour index + speed
  function palette(k, speed) {
    var base = hex(COLS[((k | 0) % 6 + 6) % 6]);
    var c = speed < 0.5 ? mix(base, ORANGE, speed * 2 * 0.85) : mix(mix(base, ORANGE, 0.85), RED, (speed - 0.5) * 2);
    return {
      body: c,
      light: mix(c, WHITE, 0.45),
      dark: mix(c, INK, 0.35),
      belly: mix(mix(c, [255, 240, 190], 0.6), WHITE, 0.15),
      stripe: mix(base, INK, 0.3), // variant identity, does not shift with speed
      crest: mix(base, WHITE, 0.1)
    };
  }

  // ---------- pieces (all in local 30-unit space, facing +x, y down) ----------
  function tailPts(curl, t, wob) {
    var pts = [], x = -9, y = 1, a = Math.PI + 0.25, N = 18, turn = 0.5 + curl * 9.5;
    pts.push([x, y]);
    for (var i = 1; i <= N; i++) {
      var f = i / N;
      var L = 1.9 * (1 - 0.62 * f) * (1.15 - curl * 0.3);
      a -= turn * (2 * f) / N + Math.sin(t * 3 - i * 0.45) * wob * f;
      x += Math.cos(a) * L; y += Math.sin(a) * L;
      pts.push([x, y]);
    }
    return pts;
  }
  function strokeTaper(g, pts, w0, w1, col) {
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = col;
    for (var i = 1; i < pts.length; i++) {
      var f = i / (pts.length - 1);
      g.lineWidth = w0 + (w1 - w0) * f;
      g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke();
    }
  }
  function drawTail(g, P) {
    var pts = tailPts(P.curl, P.t, P.tailWob);
    strokeTaper(g, pts, 7.2, 2.4, OL);
    strokeTaper(g, pts, 5.2, 0.9, rgb(P.pal.body));
    if (P.k % 2 === 1) { // P2: bold banded rings across the tail
      g.strokeStyle = rgb(P.pal.stripe); g.lineCap = 'butt';
      for (var j = 2; j < pts.length - 1; j += 2) {
        var a = pts[j - 1], b = pts[j], f = j / pts.length, w = 5.2 + (0.9 - 5.2) * f;
        var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w * 0.5, ny = dx / l * w * 0.5;
        g.lineWidth = 1.3 * (1 - f) + 0.5; g.beginPath(); g.moveTo(b[0] - nx, b[1] - ny); g.lineTo(b[0] + nx, b[1] + ny); g.stroke();
      }
    } else { // P1: spots
      g.fillStyle = rgb(P.pal.stripe);
      for (var i = 3; i < pts.length - 2; i += 3) { var p = pts[i]; g.beginPath(); g.arc(p[0], p[1] - 0.5, 1.1 * (1 - i / pts.length) + 0.4, 0, 6.283); g.fill(); }
    }
  }
  function leg(g, P, hx, hy, fx, fy, front) {
    g.lineCap = 'round';
    g.strokeStyle = OL; g.lineWidth = 4.4; g.beginPath(); g.moveTo(hx, hy); g.lineTo(fx, fy); g.stroke();
    g.strokeStyle = rgb(front ? P.pal.body : P.pal.dark); g.lineWidth = 2.6; g.beginPath(); g.moveTo(hx, hy); g.lineTo(fx, fy); g.stroke();
    // mitten foot: two toe blobs (chameleon grip)
    g.fillStyle = rgb(front ? P.pal.body : P.pal.dark); g.strokeStyle = OL; g.lineWidth = 1.1;
    var spread = P.grip ? 0.9 : 1.6;
    for (var s = -1; s <= 1; s += 2) { g.beginPath(); g.arc(fx + s * spread, fy + 0.3, 1.35, 0, 6.283); g.fill(); g.stroke(); }
  }
  function drawLegs(g, P, front) {
    var gx = P.grav[0], gy = P.grav[1], L = 6;
    var sw = P.legSwing;
    var hips = front ? [[6, 3.5, 0], [-5, 4, 1]] : [[8, 3, 2], [-3, 4.5, 3]];
    for (var i = 0; i < 2; i++) {
      var h = hips[i], ph = h[2];
      var fx, fy;
      if (P.pose === 'fly') { // splay: front reach forward-up, back kick back
        var r = ph % 2 === 0 ? 1 : -1;
        fx = h[0] + r * 4.5 + Math.sin(P.t * 18 + ph) * 0.6; fy = h[1] + 3.2;
      } else if (P.pose === 'dangle') {
        fx = h[0] + gx * L + Math.sin(P.t * 4 + ph * 1.7) * sw; fy = h[1] + gy * L * 0.9;
      } else if (P.pose === 'spread') {
        fx = h[0] + (h[0] > 0 ? 3.5 : -3.5); fy = h[1] + 1.2;
      } else { // stand
        fx = h[0] + (h[0] > 0 ? 1.2 : -1.2); fy = h[1] + 4.2;
      }
      leg(g, P, h[0], h[1], fx, fy, front);
    }
  }
  function drawBodyShape(g, P) {
    var pal = P.pal, br = P.breath;
    // dorsal crest bumps (variant colour)
    g.fillStyle = rgb(pal.crest); g.strokeStyle = OL; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(-9, -3);
    if (P.k % 2 === 1) { for (var i = 0; i < 6; i++) { var x0 = -9 + i * 2.85; g.lineTo(x0 + 1.2, -11.5 - br - (i === 2 || i === 3 ? 1.2 : 0)); g.lineTo(x0 + 2.85, -5.8); } }
    else for (var i = 0; i < 5; i++) { var x0 = -9 + i * 3.4; g.quadraticCurveTo(x0 + 1.7, -10.2 - br, x0 + 3.4, -5.5 + (i === 4 ? 1 : 0)); }
    g.lineTo(8, -2); g.closePath(); g.fill(); g.stroke();
    // body
    var grd = g.createLinearGradient(0, -7, 0, 8);
    grd.addColorStop(0, rgb(pal.light)); grd.addColorStop(0.45, rgb(pal.body)); grd.addColorStop(1, rgb(pal.dark));
    g.fillStyle = grd; g.strokeStyle = OL; g.lineWidth = 1.7;
    g.beginPath(); g.ellipse(0, 0.5, 11, 7 + br, -0.05, 0, 6.283); g.fill(); g.stroke();
    // belly
    g.save(); g.beginPath(); g.ellipse(0, 0.5, 11 - 0.85, 7 + br - 0.85, -0.05, 0, 6.283); g.clip();
    g.fillStyle = rgb(pal.belly); g.beginPath(); g.ellipse(1, 7.5, 10, 4.2, 0, 0, 6.283); g.fill();
    // stripes
    g.strokeStyle = rgb(pal.stripe, 0.85); g.lineWidth = 1.9; g.lineCap = 'round';
    for (var s = 0; s < 3; s++) { var sx = -6 + s * 4.6; g.beginPath(); g.moveTo(sx, -6); g.quadraticCurveTo(sx + 1.6, -1.5, sx - 0.2, 2.5); g.stroke(); }
    g.restore();
    // top highlight
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.ellipse(-2, -4, 5, 1.4, -0.12, 0, 6.283); g.fill();
  }
  function eye(g, P, cx, cy, R, look, blink, style, far) {
    var pal = P.pal;
    // turret: skin cone
    g.fillStyle = rgb(far ? pal.dark : pal.body); g.strokeStyle = OL; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, R * 1.18, 0, 6.283); g.fill(); g.stroke();
    // white
    var w = g.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
    w.addColorStop(0, '#ffffff'); w.addColorStop(1, '#dfe6ee');
    g.fillStyle = w; g.lineWidth = 1.1;
    g.beginPath(); g.arc(cx, cy, R * 0.92, 0, 6.283); g.fill(); g.stroke();
    if (style === 'x') {
      g.strokeStyle = OL; g.lineWidth = 1.7; g.lineCap = 'round'; var q = R * 0.5;
      g.beginPath(); g.moveTo(cx - q, cy - q); g.lineTo(cx + q, cy + q); g.moveTo(cx + q, cy - q); g.lineTo(cx - q, cy + q); g.stroke();
      return;
    }
    if (style === 'spiral') {
      g.strokeStyle = OL; g.lineWidth = 1.1; g.beginPath();
      var sp = P.t * 9 * (far ? -1 : 1);
      for (var i = 0; i < 26; i++) { var f = i / 25, a = sp + f * 12, r = f * R * 0.75; var px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.stroke(); return;
    }
    if (style === 'happy') {
      g.strokeStyle = OL; g.lineWidth = 1.7; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy + R * 0.25, R * 0.5, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); return;
    }
    var lx = clamp(look[0], -1, 1), ly = clamp(look[1], -1, 1), ll = Math.hypot(lx, ly); if (ll > 1) { lx /= ll; ly /= ll; }
    var px = cx + lx * R * 0.42, py = cy + ly * R * 0.42, pr = R * (P.pupil || 0.46);
    g.fillStyle = '#1c120c'; g.beginPath(); g.arc(px, py, pr, 0, 6.283); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - pr * 0.35, py - pr * 0.4, pr * 0.38, 0, 6.283); g.fill();
    // eyelid (blink / droop), skin coloured from the top
    var lid = style === 'droop' ? Math.max(blink, 0.5) : blink;
    if (lid > 0.02) {
      g.save(); g.beginPath(); g.arc(cx, cy, R * 0.92, 0, 6.283); g.clip();
      g.fillStyle = rgb(far ? pal.dark : pal.body);
      var ly2 = cy - R + lid * R * 2.0;
      g.fillRect(cx - R, cy - R - 1, R * 2, ly2 - (cy - R) + 1);
      g.strokeStyle = OL; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - R, ly2); g.lineTo(cx + R, ly2); g.stroke();
      g.restore();
    }
  }
  function drawHead(g, P, behind) {
    var pal = P.pal;
    if (behind) { // far eye peeks over the head
      eye(g, P, 14.2, -9.2, 3.9, P.lookB, P.blinkB, P.eyeStyle, true);
      return;
    }
    // casque
    g.fillStyle = rgb(pal.crest); g.strokeStyle = OL; g.lineWidth = 1.4;
    if (P.k % 2 === 1) {
      // P2: swept-back spiky casque + three nose horns (Jackson's chameleon)
      g.beginPath(); g.moveTo(5, -6); g.lineTo(1.5, -14.5); g.lineTo(7, -11.5); g.lineTo(8, -16); g.lineTo(11.5, -9); g.closePath(); g.fill(); g.stroke();
    } else {
      // P1: tall round helmet casque
      g.beginPath(); g.moveTo(5, -6); g.quadraticCurveTo(4, -15.5, 9.5, -15); g.quadraticCurveTo(12, -12, 12.5, -8); g.closePath(); g.fill(); g.stroke();
    }
    // head
    var grd = g.createLinearGradient(0, -10, 0, 5);
    grd.addColorStop(0, rgb(pal.light)); grd.addColorStop(0.5, rgb(pal.body)); grd.addColorStop(1, rgb(pal.dark));
    g.fillStyle = grd; g.lineWidth = 1.7;
    g.beginPath(); g.moveTo(5, -7); g.quadraticCurveTo(12, -11.5, 18.5, -2.5); g.quadraticCurveTo(19.5, 2.5, 14, 3.8); g.quadraticCurveTo(7, 5, 4.5, 2); g.closePath(); g.fill(); g.stroke();
    // cheek blush
    g.fillStyle = 'rgba(255,120,120,0.35)'; g.beginPath(); g.ellipse(14.5, 1, 2, 1.2, 0, 0, 6.283); g.fill();
    // mouth
    g.strokeStyle = OL; g.lineWidth = 1.2; g.lineCap = 'round'; g.beginPath();
    if (P.mouth === 'frown') { g.moveTo(18.2, 1.2); g.quadraticCurveTo(14, -0.5, 10.5, 1.6); }
    else if (P.mouth === 'grin') { g.stroke(); g.fillStyle = '#7a2238'; g.beginPath(); g.moveTo(19, -0.6); g.quadraticCurveTo(15, 6.5, 9.5, 0.2); g.quadraticCurveTo(14.5, 1.8, 19, -0.6); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(17.8, -0.1); g.quadraticCurveTo(14.5, 1.6, 11, 0.6); g.lineTo(11.6, 1.5); g.quadraticCurveTo(14.5, 2.6, 17.4, 0.9); g.fill(); g.beginPath(); }
    else if (P.mouth === 'open') { g.moveTo(18.6, 0.2); g.quadraticCurveTo(14, 3.6, 10, 0.8); }
    else { g.moveTo(18.6, 0); g.quadraticCurveTo(14.5, 2.6, 10.5, 0.2); }
    g.stroke();
    if (P.k % 2 === 1) { // nose horns, drawn over the snout
      g.fillStyle = '#fff1c8'; g.strokeStyle = OL; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(16.5, -4.2); g.lineTo(22.5, -6.2); g.lineTo(17.6, -2.6); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(13.5, -9.2); g.lineTo(17.5, -13.2); g.lineTo(15.2, -8.4); g.closePath(); g.fill(); g.stroke();
    }
    // nostril
    g.fillStyle = OL; g.beginPath(); g.arc(17.4, -2.6, 0.45, 0, 6.283); g.fill();
    // near eye: big turret
    eye(g, P, 10.6, -6, 5.1, P.lookA, P.blinkA, P.eyeStyle, false);
  }

  // local <-> world
  function toWorld(P, lx, ly) {
    var x = lx * P.stx * P.S, y = ly * P.sty * P.S;
    var c = Math.cos(P.rot), s = Math.sin(P.rot);
    var rx = x * c - y * s, ry = x * s + y * c;
    return [P.x + rx * P.dir, P.y + ry];
  }
  function toLocalDir(P, wx, wy) { // world direction -> local direction (unit)
    var x = wx * P.dir, y = wy, c = Math.cos(-P.rot), s = Math.sin(-P.rot);
    var lx = x * c - y * s, ly = x * s + y * c, l = Math.hypot(lx, ly) || 1;
    return [lx / l, ly / l];
  }

  function tongue(g, x0, y0, x1, y1, S, age, t, col, flap) {
    col = col || TONGUE[((curK | 0) % 6 + 6) % 6];
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy); if (len < 0.5) return;
    var nx = -dy / len, ny = dx / len;
    var amp = flap ? flap * S : Math.min(len * 0.18, 9 * S) * Math.exp(-age * 5) + S * 0.4;
    if (flap) age = t * 0.7;
    var w = clamp(3.4 * S - len / 70, 1.3 * S * 0.6, 3.4 * S);
    var N = 14, pts = [];
    for (var i = 0; i <= N; i++) {
      var f = i / N, env = flap ? f : Math.sin(f * Math.PI);
      var o = Math.sin(f * 9 - age * 28) * amp * env;
      pts.push([x0 + dx * f + nx * o, y0 + dy * f + ny * o]);
    }
    function path() { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    path(); g.strokeStyle = OL; g.lineWidth = w + 1.6 * S * 0.6; g.stroke();
    path(); g.strokeStyle = col || '#ff6f96'; g.lineWidth = w; g.stroke();
    path(); g.strokeStyle = 'rgba(255,220,230,0.75)'; g.lineWidth = Math.max(0.6, w * 0.3); g.stroke();
    if (flap) { g.fillStyle = col || '#ff6f96'; g.beginPath(); g.arc(pts[N][0], pts[N][1], w * 0.75, 0, 6.283); g.fill(); return; }
    // sticky splat tip
    var r = 3.1 * S * (1 + 0.25 * Math.exp(-age * 10));
    g.fillStyle = '#ff4f86'; g.strokeStyle = OL; g.lineWidth = 1.1 * S * 0.7;
    g.beginPath();
    for (var j = 0; j <= 10; j++) { var a = j / 10 * 6.283, rr = r * (j % 2 ? 0.78 : 1.12); var px = x1 + Math.cos(a) * rr, py = y1 + Math.sin(a) * rr; if (j) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(x1 - r * 0.3, y1 - r * 0.35, r * 0.3, 0, 6.283); g.fill();
  }

  function drawAll(g, P) {
    g.save();
    g.translate(P.x, P.y); g.scale(P.dir * P.S, P.S); g.rotate(P.rot); g.scale(P.stx, P.sty);
    drawTail(g, P);
    drawLegs(g, P, false);
    drawHead(g, P, true);
    drawBodyShape(g, P);
    drawLegs(g, P, true);
    drawHead(g, P, false);
    g.restore();
  }

  function lookDarts(t, seed) {
    var i = Math.floor(t * 1.1 + seed), f = t * 1.1 + seed - i;
    var a0 = hash(i + seed * 7) * 6.283, a1 = hash(i + 1 + seed * 7) * 6.283;
    var m = clamp((f - 0.85) / 0.15, 0, 1), a = a0 + (a1 - a0) * m;
    return [Math.cos(a) * 0.9, Math.sin(a) * 0.9];
  }
  function blinkAt(t, seed) {
    var per = 2.6 + hash(seed) * 1.6, ph = (t + seed * 1.3) % per;
    return ph < 0.14 ? Math.sin(ph / 0.14 * Math.PI) : 0;
  }

  function getCtx() { try { return typeof ctx !== 'undefined' ? ctx : null; } catch (e) { return null; } }

  function draw(sx, sy, size, o) {
    var g = getCtx(); if (!g) return;
    try { drawInner(g, sx, sy, size, o || {}); } catch (e) { try { g.restore(); } catch (e2) {} }
  }

  function drawInner(g, sx, sy, size, o) {
    sx = num(sx, 0); sy = num(sy, 0); size = num(size, 30);
    var k = num(o.k, 0) | 0; curK = k; var dir = o.dir < 0 ? -1 : 1, ang = num(o.ang, 0), state = o.state || 'idle';
    var t = num(o.t, now()), rt = now();
    var ghost = g.globalAlpha < 0.99;
    var key = (o.id != null ? o.id : '') + ':' + k + (ghost ? 'g' : 'm');
    var m = mem[key] || (mem[key] = { state: state, vstate: state, since: rt, last: rt, curl: 1, tongueOn: false, tongueSince: rt, spin: 0 });
    var dt = clamp(rt - m.last, 0, 0.1); m.last = rt;
    
    var tt = o.tongueTo && o.tongueTo.length >= 2 && isFinite(o.tongueTo[0]) && isFinite(o.tongueTo[1]) ? o.tongueTo : null;
    if (!!tt !== m.tongueOn) { m.tongueOn = !!tt; m.tongueSince = rt; }
    // the game sends 'fly' while perched on the ground: a near-zero speed held for a moment reads as idle
    if (state === 'fly' && typeof o.speed === 'number' && o.speed < 0.03 && !tt) { m.still = (m.still || 0) + dt; if (m.still > 0.18) state = 'idle'; } else m.still = 0;
    if (m.vstate !== state) { m.vstate = state; m.since = rt; }
    var age = rt - m.since, tAge = rt - m.tongueSince;
    var speed = typeof o.speed === 'number' ? clamp(o.speed, 0, 1) : state === 'fly' ? 0.75 : state === 'swing' ? clamp(Math.abs(ang) / 1.1, 0, 1) * 0.7 : 0;
    var S = size / 30;
    var P = { k: k, x: sx, y: sy, S: S, dir: dir, rot: 0, stx: 1, sty: 1, t: t, pal: palette(k, speed), curl: m.curl, tailWob: 0.05,
      lookA: [1, 0], lookB: [0, 0], blinkA: 0, blinkB: 0, eyeStyle: 'normal', mouth: 'smile', pose: 'stand', grip: true,
      grav: [0, 1], legSwing: 0.5, breath: 0 };

    var curlTarget = 1;
    if (state === 'idle') {
      P.breath = Math.sin(t * 3) * 0.45; P.rot = Math.sin(t * 1.3) * 0.03; curlTarget = 1;
      P.sty = 1 + Math.sin(t * 3) * 0.025; P.stx = 1 - Math.sin(t * 3) * 0.015;
    } else if (state === 'swing') {
      P.pose = 'dangle'; curlTarget = 0.85; P.tailWob = 0.12;
      if (tt) { var ax = (tt[0] - sx) * dir, ay = tt[1] - sy; P.rot = Math.atan2(ay, ax) * 0.55; }
      else P.rot = -0.5 + ang * 0.3 * dir;
      // tongue snap squash, wobbly recoil
      var sq = Math.exp(-age * 7) * Math.cos(age * 26) * 0.32;
      P.stx = 1 - sq; P.sty = 1 + sq;
    } else if (state === 'fly') {
      P.pose = 'fly'; curlTarget = 0.12; P.grip = false; P.tailWob = 0.2; P.mouth = 'open';
      P.rot = -0.65 + Math.sin(t * 7) * 0.06;
      var st = 0.55 * Math.exp(-age * 3.2) + 0.18 * clamp(speed, 0, 1);
      P.stx = 1 + st; P.sty = 1 / (1 + st * 0.9);
      if (o.glow && age < 0.55) P.rot += -age / 0.55 * 6.283; // show-off flip on chain
    } else if (state === 'dead') {
      var cause = o.cause || 'fall';
      P.pose = 'spread'; P.grip = false; curlTarget = 0.4; P.tailWob = 0.3; P.mouth = 'open';
      P.eyeStyle = cause === 'trap' ? 'x' : 'spiral';
      P.rot = t * 7 * (cause === 'bird' ? 0.5 : 1);
    }
    m.curl += (curlTarget - m.curl) * clamp(dt * (curlTarget < m.curl ? 10 : 4), 0, 1);
    P.curl = m.curl;
    P.grav = toLocalDir(P, 0, 1);

    // eyes: A tracks target / travel, B wanders
    if (tt) { P.lookA = toLocalDir(P, tt[0] - sx, tt[1] - sy); }
    else if (state === 'fly') P.lookA = toLocalDir(P, 0, -1);
    else P.lookA = [0.8 + Math.sin(t * 0.7) * 0.2, Math.sin(t * 0.9) * 0.3];
    P.lookB = lookDarts(t, k * 3.7 + (ghost ? 11 : 0));
    P.blinkA = blinkAt(t, k + 1); P.blinkB = blinkAt(t + 0.05, k + 1);
    if (state === 'fly') { P.lookB = P.lookA.slice(); P.pupil = 0.36; } // both eyes lock up when flung, wide-eyed

    // glow aura
    if (o.glow) {
      var pr = size * (1.05 + Math.sin(t * 10) * 0.08);
      var gg = g.createRadialGradient(sx, sy, size * 0.15, sx, sy, pr);
      gg.addColorStop(0, 'rgba(255,190,60,0.55)'); gg.addColorStop(0.6, 'rgba(255,130,20,0.25)'); gg.addColorStop(1, 'rgba(255,110,0,0)');
      g.save(); g.fillStyle = gg; g.beginPath(); g.arc(sx, sy, pr, 0, 6.283); g.fill(); g.restore();
    }
    // speed streaks
    if (state === 'fly' && speed > 0.4) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineCap = 'round'; g.lineWidth = Math.max(1, S * 1.4);
      for (var i = 0; i < 3; i++) { var ox = (i - 1) * size * 0.28, l = size * (0.4 + 0.3 * hash(i + Math.floor(t * 12))); g.beginPath(); g.moveTo(sx + ox, sy + size * 0.35); g.lineTo(sx + ox, sy + size * 0.35 + l); g.stroke(); }
      g.restore();
    }
    // contact shadow when perched
    if (state === 'idle') {
      g.save(); g.fillStyle = 'rgba(40,20,10,0.25)'; g.beginPath(); g.ellipse(sx, sy + 8.6 * S, 12 * S, 2.6 * S, 0, 0, 6.283); g.fill(); g.restore();
    }

    g.save();
    // tongue behind the head
    var mouth = toWorld(P, 18, 0.5);
    if (tt) { // thwip: tip shoots out with a little overshoot, then sticks
      var sh = clamp(tAge / 0.09, 0, 1), ov = sh < 1 ? sh * (1 + 0.15 * Math.sin(sh * Math.PI)) : 1;
      tongue(g, mouth[0], mouth[1], mouth[0] + (tt[0] - mouth[0]) * ov, mouth[1] + (tt[1] - mouth[1]) * ov, S, tAge, t);
    }
    else if (state === 'idle') {
      // occasional lazy flick
      var fl = (t + k * 0.9) % 4.2; if (fl < 0.35) { var e = Math.sin(fl / 0.35 * Math.PI); var tip = toWorld(P, 18 + e * 9, 0.5 + e * 1.5); tongue(g, mouth[0], mouth[1], tip[0], tip[1], S * 0.7, 1, t); }
    } else if (state === 'dead') {
      var tip2 = toWorld(P, 22, 4); tip2[1] += size * 0.25; tongue(g, mouth[0], mouth[1], tip2[0], tip2[1], S * 0.7, 0.5, t);
    }
    drawAll(g, P);
    g.restore();
  }

  // ---------- portrait: big close-up on any 2D context ----------
  function portrait(c2d, x, y, size, o) {
    if (!c2d) return;
    try { portraitInner(c2d, num(x, 0), num(y, 0), num(size, 120), o || {}); } catch (e) { try { c2d.restore(); } catch (e2) {} }
  }
  function sparkle(g, x, y, r, t) {
    g.save(); g.translate(x, y); g.rotate(t); g.fillStyle = '#fff6c2'; g.strokeStyle = OL; g.lineWidth = r * 0.12;
    g.beginPath(); for (var i = 0; i < 8; i++) { var a = i / 8 * 6.283, rr = i % 2 ? r * 0.35 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  function portraitInner(g, x, y, size, o) {
    var k = num(o.k, 0) | 0; curK = k; var mood = o.mood || 'home', t = num(o.t, now());
    var S = size / 40;
    var P = { k: k, x: x, y: y, S: S, dir: 1, rot: 0, stx: 1, sty: 1, t: t, pal: palette(k, 0), curl: 1, tailWob: 0.06,
      lookA: [0.3, 0.2], lookB: lookDarts(t, k * 3.7), blinkA: blinkAt(t, k + 1), blinkB: blinkAt(t, k + 1), eyeStyle: 'normal', mouth: 'smile',
      pose: 'stand', grip: true, grav: [0, 1], legSwing: 0.4, breath: Math.sin(t * 3) * 0.45 };
    g.save();
    if (mood === 'home') {
      P.rot = Math.sin(t * 1.4) * 0.05; P.lookA = [Math.sin(t * 0.8) * 0.5, 0.1];
      P.sty = 1 + Math.sin(t * 3) * 0.03;
      var fl = t % 3.5; if (fl < 0.4) { var e = Math.sin(fl / 0.4 * Math.PI); var m0 = toWorld(P, 18, 0.5), m1 = toWorld(P, 18 + e * 14, 0.5 + e * 2); tongue(g, m0[0], m0[1], m1[0], m1[1], S * 0.8, 1, t); }
      drawAll(g, P);
    } else if (mood === 'win') {
      // soaring through open sky: arms out, tail streaming, tongue flapping in the wind, big grin
      P.rot = -0.42 + Math.sin(t * 2.2) * 0.06; P.mouth = 'grin'; P.pose = 'spread'; P.grip = false; P.curl = 0.12 + Math.sin(t * 3) * 0.05; P.tailWob = 0.35;
      P.lookA = [1, -0.4]; P.lookB = [0.9, -0.2]; P.pupil = 0.4; P.stx = 1.08; P.sty = 0.95;
      P.y = y + Math.sin(t * 2.2) * size * 0.04;
      // wind streaks
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineCap = 'round'; g.lineWidth = size * 0.022;
      for (var w = 0; w < 5; w++) { var ph = (t * 1.6 + w * 0.37) % 1, wy = y + (hash(w) - 0.5) * size * 0.8, wx = x + size * (0.6 - ph * 1.4);
        g.globalAlpha *= 1; g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx - size * 0.28, wy + size * 0.12); g.stroke(); }
      g.restore();
      var a0 = toWorld(P, 15.5, 1.8), a1 = toWorld(P, -6, 4);
      tongue(g, a0[0], a0[1], a1[0] - size * 0.15, a1[1] + size * 0.02, S * 0.75, 0, t * 9, null, 3.2);
      drawAll(g, P);
      for (var i = 0; i < 4; i++) { var a = t * 1.5 + i * 1.57; sparkle(g, x + Math.cos(a) * size * 0.62, y + Math.sin(a) * size * 0.45 - size * 0.1, size * (0.05 + 0.025 * Math.sin(t * 6 + i)), t * 2 + i); }
    } else if (mood === 'lose') {
      P.rot = 0.22; P.eyeStyle = 'droop'; P.mouth = 'frown'; P.lookA = [0.2, 0.9]; P.lookB = [-0.2, 0.9]; P.curl = 0.6;
      P.blinkA = 0.55; P.blinkB = 0.55; P.sty = 0.94; P.breath = Math.sin(t * 1.5) * 0.3;
      drawAll(g, P);
      // sweat drop
      g.fillStyle = '#9fe0ff'; g.strokeStyle = OL; g.lineWidth = S; var dx = x + size * 0.15, dy = y - size * 0.42 + (t * 12 % 8) * S;
      g.beginPath(); g.moveTo(dx, dy - 3 * S); g.quadraticCurveTo(dx + 2.4 * S, dy + 1.5 * S, dx, dy + 2 * S); g.quadraticCurveTo(dx - 2.4 * S, dy + 1.5 * S, dx, dy - 3 * S); g.fill(); g.stroke();
    } else if (mood === 'fall') {
      P.stx = 1.45; P.sty = 0.42; P.eyeStyle = 'spiral'; P.pose = 'spread'; P.mouth = 'open'; P.curl = 0.3; P.y = y + size * 0.12;
      var b = toWorld(P, 18, 0.5); tongue(g, b[0], b[1], b[0] + size * 0.25, b[1] + size * 0.06, S * 0.8, 1, t);
      drawAll(g, P);
      for (var j = 0; j < 3; j++) { var a2 = t * 3 + j * 2.09; sparkle(g, x + Math.cos(a2) * size * 0.3, y - size * 0.25 + Math.sin(a2) * size * 0.07, size * 0.06, t * 4); }
    } else if (mood === 'trap') {
      // only tail + back legs (rest is inside the flytrap)
      g.translate(x, y); g.scale(S, S); g.rotate(-1.2 + Math.sin(t * 9) * 0.15);
      P.curl = 0.75 + Math.sin(t * 6) * 0.2; P.t = t; P.tailWob = 0.35; P.pose = 'fly'; P.grip = false;
      g.translate(9, 0);
      drawTail(g, P);
      leg(g, P, -5, 2, -9 + Math.sin(t * 16) * 2, 7, true);
      leg(g, P, -3, 3, 1 + Math.sin(t * 16 + 2) * 2, 8, false);
      g.fillStyle = rgb(P.pal.body); g.strokeStyle = OL; g.lineWidth = 1.7; g.beginPath(); g.ellipse(-3, 1, 7, 5.5, 0, Math.PI * 0.5, Math.PI * 1.5); g.fill(); g.stroke();
    } else if (mood === 'bird') {
      // dangling upside down by the tail, eyes spinning
      var sw = Math.sin(t * 2.5) * 0.25;
      g.translate(x, y - size * 0.2); g.rotate(sw); g.translate(-x, -(y - size * 0.2));
      P.rot = -Math.PI / 2 - 0.1; P.eyeStyle = 'spiral'; P.mouth = 'open'; P.pose = 'dangle'; P.grip = false; P.curl = 0.25; P.y = y + size * 0.15;
      P.grav = toLocalDir(P, 0, 1);
      var c0 = toWorld(P, 18, 0.5); tongue(g, c0[0], c0[1], c0[0] + Math.sin(t * 3) * size * 0.05, c0[1] + size * 0.22, S * 0.7, 0.4, t);
      drawAll(g, P);
    } else drawAll(g, P);
    g.restore();
  }

  window.CHAM = { cols: COLS.slice(), draw: draw, portrait: portrait };
})();

// ---------- 3D (CLAY) chameleon: build(W3, CLAY, k) -> Group, pose(g, s) -> true (draws its own tongue). Never throws. ----------
(function () {
  if (!window.CHAM) return;
  var COLS = window.CHAM.cols, INK = '#2b1a12', TONG = ['#ff3f8a', '#ff3f8a', '#ff3f8a', '#ff3f8a', '#ff3f8a', '#ff3f8a'];
  var SZ = 1.5, NT = 6, NG = 10;
  var EA = [0.45, 0.2, 0.11], EB = [0.64, 0.27, -0.05], RA = 0.155, RB = 0.135, D0 = [0.22, 0.12, 0.97];
  var MR = [0.68, -0.04, 0.02];
  function nrm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  D0 = nrm(D0);
  function add3(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }

  function build(W3, CLAY, k) {
    try { return build0(W3, CLAY, k); } catch (e) { try { return new W3.THREE.Group(); } catch (e2) { return null; } }
  }
  function build0(W3, CLAY, k) {
    var T = W3.THREE, ki = ((k | 0) % 6 + 6) % 6, col = COLS[ki], alt = ki % 2 === 1, mix = CLAY.mix, ss = CLAY.ss;
    var K = CLAY.kit({ look: 'candy', detail: 0.9 });
    // skin weights per vertex (for the speed colour shift): wrap K.add
    var W = [], add0 = K.add;
    K.add = function (bone, geo, o) { var n = geo.attributes.position.count; var w = o && o.skin ? 1 : 0; for (var i = 0; i < n; i++) W.push(w); return add0(bone, geo, o); };
    var skin = function (x, y, z) { return mix(mix(col, '#ffffff', ss(0.08, 0.3, y) * 0.35), INK, ss(-0.05, -0.3, y) * 0.25); };
    var dark = mix(col, INK, 0.35), lite = mix(col, '#ffffff', 0.25), belly = mix(col, '#fff3c4', 0.6);
    K.bone('torso', null, [0, 0, 0]).bone('skull', 'torso', [0.25, 0.04, 0])
     .bone('eyA', 'skull', EA).bone('eyB', 'skull', EB)
     .bone('lidA', 'skull', [EA[0], EA[1] + RA * 1.15, EA[2]]).bone('lidB', 'skull', [EB[0], EB[1] + RB * 1.15, EB[2]])
     .bone('dzA', 'skull', add3(EA, D0, RA)).bone('dzB', 'skull', add3(EB, D0, RB))
     .bone('jaw', 'skull', [0.3, -0.05, 0])
     .bone('lFN', 'torso', [0.2, -0.14, 0.13]).bone('lFF', 'torso', [0.24, -0.14, -0.13]).bone('lBN', 'torso', [-0.22, -0.14, 0.13]).bone('lBF', 'torso', [-0.18, -0.14, -0.13])
     .bone('fx', 'torso', [0, 0, 0]);
    for (var i = 0; i < NT; i++) K.bone('t' + i, i ? 't' + (i - 1) : 'torso', [-0.36 - i * 0.12, -0.02, 0]);
    for (var j = 0; j < NG; j++) K.bone('tg' + j, null, [0, 0, 0]);
    K.bone('tip', null, [0, 0, 0]);
    // body + belly + stripes
    // ONE continuous swept body: snout -> head -> neck -> deep flattened belly -> tail, split across bones at matching radii
    var RK = [[0.8, 0.03], [0.7, 0.1], [0.52, 0.19], [0.36, 0.15], [0.26, 0.17], [0.05, 0.28], [-0.2, 0.22], [-0.36, 0.1], [-1.08, 0.012]];
    var YK = [[0.8, -0.02], [0.52, 0.07], [0.34, 0.05], [0.05, 0.07], [-0.3, 0.0], [-0.36, -0.02], [-1.1, -0.02]];
    var lerpK = function (K2, x) { if (x >= K2[0][0]) return K2[0][1]; for (var q = 1; q < K2.length; q++) if (x >= K2[q][0]) { var f = (x - K2[q][0]) / (K2[q - 1][0] - K2[q][0]); f = f * f * (3 - 2 * f); return K2[q][1] + (K2[q - 1][1] - K2[q][1]) * f; } return K2[K2.length - 1][1]; };
    var sweep = function (bone, xa, xb, zs, cf, n) { var pts = []; n = n || 8; for (var q = 0; q <= n; q++) { var x = xa + (xb - xa) * q / n; pts.push([x, lerpK(YK, x), 0]); }
      K.tube(bone, pts, function (u) { return lerpK(RK, xa + (xb - xa) * u); }, 0, { steps: n * 3, seg: [22], caps: false, scale: [1, 1, zs], skin: 1, col: cf }); };
    var bodyCol = function (x, y, z) { var yb = lerpK(YK, x); return y < yb - 0.1 ? mix(skin(x, y, z), belly, ss(yb - 0.1, yb - 0.2, y)) : skin(x, y, z); };
    sweep('torso', 0.27, -0.37, 0.62, bodyCol, 10);
    // dorsal crest
    for (var c = 0; c < 6; c++) { var cx = -0.3 + c * 0.11, cy = 0.3 * Math.sqrt(Math.max(0, 1 - (cx / 0.42) * (cx / 0.42))) + 0.06 * (1 - (cx / 0.42) * (cx / 0.42)) - 0.02;
      if (alt) K.cone('torso', 0.04, 0.13, { at: [cx, cy + 0.05, 0], rot: [0, 0, 0.35], seg: [8], col: lite });
      else K.sph('torso', 0.05, { at: [cx, cy + 0.01, 0], seg: [10, 8], col: lite }); }
    // head (snout tapers) + jaw + inner mouth + mouth line + blush
    sweep('skull', 0.79, 0.25, 0.78, bodyCol, 10); K.sph('skull', 0.03, { at: [0.79, -0.02, 0], scale: [1, 1, 0.78], seg: [10, 8], skin: 1, col: col });
    K.ell('skull', [0.15, 0.05, 0.11], { at: [0.5, -0.07, 0], seg: [14, 8], col: '#7a2238' });
    K.tube('jaw', [[0.72, -0.07, 0], [0.55, -0.1, 0], [0.36, -0.07, 0]], 0.03, 0.06, { steps: 10, seg: [12], scale: [1, 1, 1.9], skin: 1, col: belly });
    K.tube('skull', [[0.7, -0.035, 0.05], [0.6, -0.06, 0.12], [0.44, -0.04, 0.15], [0.36, -0.01, 0.14]], 0.011, 0.008, { steps: 10, seg: [6], col: INK });
    K.ell('skull', [0.05, 0.03, 0.02], { at: [0.58, 0, 0.135], col: '#ff8f9e' });
    K.sph('skull', 0.012, { at: [0.71, 0.04, 0.06], col: INK });
    // casque
    if (alt) { K.cone('skull', 0.13, 0.34, { at: [0.3, 0.29, 0], rot: [0, 0, 0.75], scale: [1, 1, 0.5], seg: [14], round: 1, skin: 1, col: lite });
      K.cone('skull', 0.03, 0.2, { at: [0.78, 0.07, 0], rot: [0, 0, -1.35], seg: [8], col: '#fff1c8' });
      K.cone('skull', 0.022, 0.12, { at: [0.56, 0.27, 0.07], rot: [0.3, 0, -0.6], seg: [8], col: '#fff1c8' });
    } else { K.cone('skull', 0.14, 0.36, { at: [0.3, 0.29, 0], rot: [0, 0, 0.7], scale: [1, 1, 0.5], seg: [14], round: 1, skin: 1, col: lite }); }
    // eyes: turret, white, pupil, catchlight; lids; dizzy spirals
    [['eyA', 'lidA', 'dzA', EA, RA], ['eyB', 'lidB', 'dzB', EB, RB]].forEach(function (e) {
      var c0 = e[3], r = e[4];
      var er = [Math.PI / 2 - Math.asin(D0[1]), Math.atan2(D0[0], D0[2]), 0];
      K.sph(e[0], r, { at: c0, seg: [22, 16], skin: 1, col: col });
      K.cone(e[0], r * 0.92, r * 1.25, { at: add3(c0, D0, r * 0.5), rot: er, seg: [20], round: 1, skin: 1, col: col });
      K.torus(e[0], r * 0.36, r * 0.09, { at: add3(c0, D0, r * 1.08), rot: [-Math.asin(D0[1]), Math.atan2(D0[0], D0[2]), 0], seg: [18, 6], skin: 1, col: mix(col, INK, 0.25) });
      K.sph(e[0], r * 0.4, { at: add3(c0, D0, r * 1.06), seg: [16, 12], col: '#ffffff', gloss: 1 });
      K.sph(e[0], r * 0.27, { at: add3(c0, D0, r * 1.26), seg: [12, 10], col: '#1c120c', gloss: 1 });
      K.sph(e[0], r * 0.09, { at: add3(add3(c0, D0, r * 1.48), [-0.6, 0.8, 0], r * 0.12), seg: [8, 6], col: '#ffffff', gloss: 1 });
      K.sph(e[1], r * 1.13, { at: add3(c0, D0, r * 0.75), seg: [18, 14], skin: 1, col: col });
      var pc = add3(c0, D0, r * 1.02), rot = [-Math.asin(D0[1]), Math.atan2(D0[0], D0[2]), 0];
      K.ell(e[2], [r * 0.95, r * 0.95, r * 0.08], { at: pc, rot: rot, seg: [16, 8], col: '#ffffff' });
      var sp = []; for (var q = 0; q <= 24; q++) { var f = q / 24, a = f * 11, rr = f * r * 0.8; sp.push([Math.cos(a) * rr, Math.sin(a) * rr, r * 0.09]); }
      var tg = new T.TubeGeometry(new T.CatmullRomCurve3(sp.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); })), 28, r * 0.07, 4, false);
      K.add(e[2], tg, { at: pc, rot: rot, col: INK });
    });
    // legs: Z-shaped (upper limb out sideways, elbow/knee, lower limb down), two-toed pincer feet gripping
    [['lFN', 0.2, 1, 1], ['lFF', 0.24, -1, 0], ['lBN', -0.22, 1, 1], ['lBF', -0.18, -1, 0]].forEach(function (l) {
      var cc = l[3] ? col : dark, sz = l[2], fwd = l[1] > 0 ? 1 : -1, hx = l[1];
      var hip = [hx, -0.05, sz * 0.04], elb = [hx - fwd * 0.05, -0.17, sz * 0.27], ft = [hx + fwd * 0.03, -0.36, sz * 0.2];
      K.tube(l[0], [hip, [(hip[0] + elb[0]) / 2, (hip[1] + elb[1]) / 2 + 0.02, (hip[2] + elb[2]) / 2], elb], 0.065, 0.052, { steps: 6, seg: [10], skin: 1, col: cc });
      K.tube(l[0], [elb, [(elb[0] + ft[0]) / 2, (elb[1] + ft[1]) / 2, (elb[2] + ft[2]) / 2], ft], 0.05, 0.04, { steps: 6, seg: [10], skin: 1, col: cc });

      K.ell(l[0], [0.07, 0.034, 0.042], { at: [ft[0] + 0.045, ft[1] - 0.02, ft[2]], rot: [0, 0, -0.5], seg: [10, 8], skin: 1, col: cc });
      K.ell(l[0], [0.07, 0.034, 0.042], { at: [ft[0] - 0.045, ft[1] - 0.02, ft[2]], rot: [0, 0, 0.5], seg: [10, 8], skin: 1, col: cc });
    });
    // tail
    for (var ti = 0; ti < NT; ti++) { var r0 = 0.095 - ti * 0.013, x0 = -0.34 - ti * 0.12;
      sweep('t' + ti, -0.355 - ti * 0.12, -0.355 - ti * 0.12 - 0.125, 0.85, function () { return col; }, 4); if (ti === NT - 1) K.sph('t' + ti, 0.014, { at: [-1.075, -0.02, 0], seg: [8, 6], skin: 1, col: col });
      if (alt) K.torus('t' + ti, r0 * 0.98, 0.016, { at: [x0 - 0.075, -0.02, 0], rot: [0, Math.PI / 2, 0], seg: [14, 5], col: mix(col, INK, 0.35) });
      else K.sph('t' + ti, r0 * 0.42, { at: [x0 - 0.07, -0.02 + r0 * 0.45, r0 * 0.7], seg: [8, 6], col: dark }); }
    // speed streaks (hidden unless flung)
    [[-0.62, 0.34, 0.15], [-0.75, 0.02, 0.28], [-0.6, -0.3, 0.12]].forEach(function (q) { K.ell('fx', [0.2, 0.016, 0.016], { at: q, seg: [10, 4], col: '#ffffff', gloss: 1 }); });
    // tongue segments (unit length along +x) + sticky splat tip
    var tc = TONG[ki];
    for (var g2 = 0; g2 < NG; g2++) { K.cyl('tg' + g2, 0.042, 0.042, 1, { at: [0.5, 0, 0], rot: [0, 0, -Math.PI / 2], open: true, seg: [12], col: tc, gloss: 1 }); K.sph('tg' + g2, 0.042, { seg: [12, 8], col: tc, gloss: 1 }); }
    K.ell('tip', [0.12, 0.12, 0.09], { seg: [16, 12], col: '#ff2f7a', gloss: 1 });
    for (var b = 0; b < 6; b++) { var ba = b / 6 * 6.283; K.sph('tip', 0.045, { at: [Math.cos(ba) * 0.11, Math.sin(ba) * 0.11, 0], seg: [8, 6], col: '#ff2f7a', gloss: 1 }); }
    var ch = K.build({ size: SZ });
    hull(ch, T, CLAY, ch.userData.clay.byName.tg0, ch.userData.clay.byName['tg' + (NG - 1)]);
    var grp = new T.Group(); grp.add(ch);
    var geo = ch.mesh.geometry, ca = geo.attributes.color;
    grp.userData.ch = ch; grp.userData.tris = K.tris; grp.userData.k = ki;
    grp.userData.tint = { orig: Float32Array.from(ca.array), w: Float32Array.from(W), lvl: -1, base: CLAY.hexLin(col) };
    grp.userData.st = { T: T, prev: '', since: 0, lt: 0, tOn: false, tSince: 0, lastA: null, mouth: new T.Vector3(), v: new T.Vector3(), q: new T.Quaternion(), e: new T.Euler(), ux: new T.Vector3(1, 0, 0), d: new T.Vector3(), wander: 0 };
    // rest: hide tongue + fx + dizzy
    for (var h = 0; h < NG; h++) setB(ch, 'tg' + h, [0, 0, 0], [0.001, 0.001, 0.001], [0, 0, 0]);
    setB(ch, 'tip', [0, 0, 0], [0.001, 0.001, 0.001], [0, 0, 0]);
    ['lidA', 'lidB', 'dzA', 'dzB', 'fx'].forEach(function (n) { setB(ch, n, [0, 0, 0], [0.001, 0.001, 0.001], [0, 0, 0]); });
    return grp;
  }
  function hull(ch, T, CLAY, p0, p1) {
    try {
      var U = ch.userData.clay, NB = U.mats.length;
      var ink = new T.ShaderMaterial({ side: T.BackSide, uniforms: { uBone: { value: U.mats }, uW: { value: 0.016 }, uC: { value: new T.Color(INK) }, uP0: { value: p0 == null ? -9 : p0 - 0.5 }, uP1: { value: p1 == null ? -9 : p1 + 0.5 } },
        vertexShader: 'uniform mat4 uBone[' + NB + ']; uniform float uW, uP0, uP1; attribute float aPart;\nvoid main(){ mat4 B = uBone[int(aPart + 0.5)]; vec3 p = (B * vec4(position, 1.0)).xyz; vec3 n = normalize(mat3(B) * normal);\n float s = clamp(length(B[1].xyz), 0.0, 1.0); if (aPart > uP0 && aPart < uP1) s = 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p + n * uW * s, 1.0); }',
        fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.0); }' });
      var m = new T.Mesh(ch.mesh.geometry, ink); m.frustumCulled = false; m.castShadow = false; ch.add(m);
    } catch (e) {}
  }
  function setB(ch, name, rot, scl, pos) {
    var U = ch.userData.clay, i = U.byName[name]; if (i == null) return; var S = U.st[i];
    S.tr = rot.slice(); S.ts = scl.slice(); S.tp = pos.slice();
    for (var a = 0; a < 3; a++) { S.r[a].v = rot[a]; S.r[a].w = 0; S.s[a].v = scl[a]; S.s[a].w = 0; S.p[a].v = pos[a]; S.p[a].w = 0; }
  }
  function kick(ch, name, scl) { var U = ch.userData.clay, i = U.byName[name]; if (i == null) return; var S = U.st[i]; for (var a = 0; a < 3; a++) { S.s[a].v = scl[a]; S.s[a].w = 0; } }
  function tint(g, CL, lvl) {
    var D = g.userData.tint, ch = g.userData.ch; if (!D || D.lvl === lvl) return; D.lvl = lvl;
    var f = lvl / 10, OR = CL.hexLin('#ff8a1e'), RD = CL.hexLin('#f0302a'), tg = f < 0.5 ? [0, 1, 2].map(function (q) { return D.base[q] + (OR[q] - D.base[q]) * f * 2 * 0.85; }) : [0, 1, 2].map(function (q) { var o = D.base[q] + (OR[q] - D.base[q]) * 0.85; return o + (RD[q] - o) * (f - 0.5) * 2; });
    var a = ch.mesh.geometry.attributes.color, A = a.array, O = D.orig, W = D.w, b = D.base, lb = b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11 + 1e-4, lt = tg[0] * 0.3 + tg[1] * 0.59 + tg[2] * 0.11 + 1e-4;
    for (var i = 0; i < W.length; i++) { var j = i * 3; if (!W[i] || f === 0) { A[j] = O[j]; A[j + 1] = O[j + 1]; A[j + 2] = O[j + 2]; continue; }
      var lo = (O[j] * 0.3 + O[j + 1] * 0.59 + O[j + 2] * 0.11) / lb;
      for (var q = 0; q < 3; q++) A[j + q] = O[j + q] * (1 - f) + tg[q] * lo * f * 0.95; }
    a.needsUpdate = true;
  }

  function pose(g, s) {
    try { return pose0(g, s); } catch (e) { return false; }
  }
  function pose0(g, s) {
    var ch = g && g.userData && g.userData.ch, CL = window.CLAY; if (!ch || !CL || !s) return false;
    var U = ch.userData.clay, S = g.userData.st, T = S.T;
    var P = function (n, o) { CL.pose(ch, n, o); };
    var t = +s.t || 0, mood = s.mood, st = s.state || 'idle', dir = s.dir < 0 ? -1 : 1;
    if (mood === 'win') st = 'fly'; if (mood === 'lose' || mood === 'home') st = 'idle';
    var sp = typeof s.speed === 'number' ? Math.max(0, Math.min(1, s.speed)) : st === 'fly' ? 0.7 : 0;
    var dt = t - S.lt; if (!(dt > 0 && dt < 0.1)) dt = 1 / 60; S.lt = t;
    g.rotation.y = 0; g.scale.x = dir * Math.abs(g.scale.x || 1); // mirror (not turn) so the big near eye and grin always face the camera
    var tv = s.tongue && isFinite(s.tongue.x) && isFinite(s.tongue.y) ? s.tongue : null;
    if (st === 'dead') tv = null;
    var A = tv ? [dir * tv.x / SZ, tv.y / SZ, (tv.z || 0) / SZ] : null;
    if (A) { var al = Math.hypot(A[0], A[1]); if (al > 0.6) { A[0] -= A[0] / al * 0.18; A[1] -= A[1] / al * 0.18; } A[2] += 0.12; } // tip sits on the surface (leaf or buddy), a little toward the camera
    if (!!A !== S.tOn) { S.tOn = !!A; S.tSince = t; S.stuck = false; }
    var load = typeof s.load === 'number' && isFinite(s.load) ? Math.max(0, Math.min(1, s.load)) : 0;
    if (st !== S.prev) { if (st === 'fly' && (S.prev === 'swing' || (S.load || 0) > 0.15)) kick(ch, 'torso', [1.6 + 0.3 * (S.load || 0), 0.66 - 0.1 * (S.load || 0), 0.66 - 0.1 * (S.load || 0)]); S.prev = st; S.since = t; }
    if (load > 0.02 || st !== 'fly') S.load = load;
    var age = t - S.since, tAge = t - S.tSince;
    // colour shift + chain glow
    tint(g, CL, Math.round(Math.min(1, sp + (s.glow ? 0.25 : 0)) * 10));
    try { var u = ch.mesh.material.userData.clay; if (u) u.uGlow.value = s.glow ? 0.45 + 0.25 * Math.sin(t * 12) : s.bask ? 0.3 + 0.08 * Math.sin(t * 1.2) : 0; } catch (e) {}
    // body
    var rot = 0, curl = 1, br = Math.sin(t * 3);
    var legs = { lFN: 0, lFF: 0, lBN: 0, lBF: 0 }, lk = 200, jaw = 0, lid = -1, dz = false, la = [1, 0];
    if (st === 'fly') {
      rot = 0.95 + 0.08 * Math.sin(t * 7); if (s.glow && age < 0.55) rot += age / 0.55 * 6.283;
      var e = 0.12 + 0.18 * sp;
      P('torso', { rot: [0, 0, rot], scl: [1 + e, 1 / (1 + e * 0.7), 1 / (1 + e * 0.7)], k: 260, z: 0.35 });
      legs = { lFN: 1.3 + 0.2 * Math.sin(t * 16), lFF: 1.1, lBN: -1.3 + 0.2 * Math.sin(t * 16 + 2), lBF: -1.1 }; lk = 300;
      curl = 0.08; jaw = -0.45; la = [0.2, 1];
      if (mood === 'win') { jaw = -0.55; legs = { lFN: 2.2, lFF: 2.0, lBN: -2.0, lBF: -1.8 }; rot = 0.3; P('torso', { rot: [0.35 * Math.sin(t * 2.4), 0.2 * Math.sin(t * 1.2), 0.3 + 0.12 * Math.sin(t * 3)], pos: [0, 0.08 * Math.sin(t * 2.4), 0], scl: [1.05, 0.97, 0.97], k: 200, z: 0.4 }); legs.lFN += 0.3 * Math.sin(t * 9); legs.lFF += 0.3 * Math.sin(t * 9 + 1); la = [1, 0.3]; }
    } else if (st === 'swing') {
      rot = A ? Math.atan2(A[1], A[0]) * 0.85 : 0.6;
      P('torso', { rot: [0, 0, rot], scl: [1 + 0.08 * sp, 1, 1], k: 240, z: 0.32 });
      var ga = -rot; legs = { lFN: ga + 0.35 * Math.sin(t * 5), lFF: ga + 0.35 * Math.sin(t * 5 + 1), lBN: ga + 0.35 * Math.sin(t * 5 + 2), lBF: ga + 0.35 * Math.sin(t * 5 + 3) }; lk = 50;
      curl = 0.85 + 0.15 * Math.sin(t * 2); la = A ? [A[0], A[1]] : [0, 1];
    } else if (st === 'dead') {
      var cs = s.cause === 'bird' ? 4 : s.cause === 'trap' ? 10 : 7;
      rot = t * cs; P('torso', { rot: [0, 0, rot], scl: [1.1, 0.9, 1.1], k: 400, z: 0.5 });
      legs = { lFN: 1.6, lFF: 1.2, lBN: -1.6, lBF: -1.2 }; curl = 0.35; jaw = -0.6; dz = true;
    } else {
      rot = 0.03 * Math.sin(t * 1.3);
      if (mood === 'lose') { rot = -0.18; curl = 0.45; lid = 0.6; la = [0.3, -1]; P('skull', { rot: [0, 0, -0.25], k: 120, z: 0.5 }); }
      var hop = Math.max(0, Math.sin(t * 0.9 + g.userData.k * 2) - 0.93) * 14; // little happy hop every few seconds
      P('torso', { rot: [0.06 * Math.sin(t * 0.8), 0.25 * Math.sin(t * 0.45 + g.userData.k), rot + 0.05 * Math.sin(t * 1.7)], pos: [0, 0.03 * br + 0.12 * hop, 0], scl: [1 - 0.03 * br - 0.05 * hop, 1 + 0.06 * br + 0.08 * hop, 1 + 0.04 * br], k: 160, z: 0.45 });
      curl = mood === 'lose' ? curl : 1.05 + 0.1 * Math.sin(t * 1.1);
      var stp = Math.max(0, Math.sin(t * 1.4 + g.userData.k)); legs = { lFN: 0.55 * stp * stp, lFF: -0.06 * Math.sin(t * 1.7), lBN: -0.08 * Math.sin(t * 1.7 + 1), lBF: 0.08 * Math.sin(t * 1.7 + 1) };
      la = mood === 'lose' ? la : [Math.cos(t * 0.7) * 0.8 + 0.4, Math.sin(t * 0.9) * 0.5];
    }
    var bk = typeof s.bonk === 'number' && isFinite(s.bonk) && s.bonk >= 0 && s.bonk < 1.2 && st !== 'dead' ? s.bonk : -1, bonked = bk >= 0;
    if (bonked) { // knocked: back-tumble, then dizzy (spiral eyes, lolling tongue, flailing limbs) fading back to normal
      var fade = 1 - Math.max(0, bk - 0.8) / 0.4;
      if (bk < 0.3) { var e3 = bk / 0.3; rot = rot + 6.283 * (1 - (1 - e3) * (1 - e3)); }
      else rot = rot + 0.35 * Math.sin(t * 9) * fade;
      P('torso', { rot: [0.25 * Math.sin(t * 7) * fade, 0, rot], scl: [1.05, 0.95, 1.05], k: bk < 0.3 ? 900 : 260, z: 0.4 });
      if (bk < 0.3) { var TI = U.byName.torso, TS = U.st[TI]; TS.r[2].v = rot; TS.r[2].w = 0; TS.tr = [0, 0, rot]; }
      legs = { lFN: 1.4 * Math.sin(t * 22), lFF: -1.4 * Math.sin(t * 22 + 1), lBN: -1.2 * Math.sin(t * 20 + 2), lBF: 1.2 * Math.sin(t * 20 + 3) }; lk = 500;
      jaw = -0.45 * fade; if (bk < 1.0) dz = true; curl = 0.5;
    }
    var glance = 0;
    if (mood === 'home') { var gp = (t + g.userData.k * 2.1) % 4.4; glance = gp < 1.1 ? Math.sin(gp / 1.1 * Math.PI) : 0;
      if (glance > 0.2) { la = [1, 0.15]; } }
    if (mood === 'home') P('skull', { rot: [0.35 * Math.sin(t * 1.3) + 0.25 * glance, 0.3 * Math.sin(t * 0.6) * (1 - glance), 0.18 * Math.sin(t * 0.9) + 0.2 * glance], k: 160, z: 0.35 });
    else if (mood !== 'lose') P('skull', { rot: [st === 'idle' ? 0.12 * Math.sin(t * 0.7) : 0, st === 'idle' ? 0.35 * Math.sin(t * 0.55 + 1) : 0, st === 'swing' ? 0.15 + 0.1 * Math.sin(t * 3) : st === 'fly' ? -0.15 : 0.1 * Math.sin(t * 1.1)], k: 140, z: 0.4 });
    if (s.carry === 'bottom' && st !== 'dead') { // the hauler: straining, legs pumping, eyes up at the anchor
      var pm = Math.sin(t * 12);
      P('torso', { rot: [0, 0, rot + 0.04 * Math.sin(t * 40)], scl: [1.08, 0.9 + 0.04 * pm, 1.06], k: 320, z: 0.45 });
      legs = { lFN: 0.8 * pm, lFF: -0.8 * pm, lBN: -0.8 * pm, lBF: 0.8 * pm }; lk = 500; jaw = 0.02; la = A ? [A[0], A[1]] : [0.2, 1]; curl = 0.7 + 0.1 * pm;
    } else if (s.carry === 'top' && st !== 'dead') { // the rider: hugging with front legs, grinning, tail wrapped round the buddy
      var bb = Math.sin(t * 12);
      P('torso', { rot: [0, 0, rot - 0.15], pos: [0, 0.02 * bb, 0], scl: [1, 1 + 0.03 * bb, 1], k: 300, z: 0.45 });
      legs = { lFN: -1.25, lFF: -1.15, lBN: 0.9, lBF: 0.8 }; lk = 260; jaw = -0.28; la = [0.5, 0.3]; curl = 1.3;
    }
    if (load > 0.02 && st !== 'dead') { // slingshot charge: crouch, squash, coil, tremble, eyes locked
      var tr = Math.sin(t * 45) * 0.025 * load;
      P('torso', { rot: [0, 0, rot + tr], pos: [0, -0.1 * load, 0], scl: [1 + 0.22 * load, 1 - 0.3 * load, 1 + 0.18 * load], k: 320, z: 0.5 });
      curl = Math.min(1.25, curl + 0.35 * load); for (var ln in legs) legs[ln] += (ln.charAt(1) === 'F' ? -0.7 : 0.7) * load;
      jaw = -0.12 * load; la = A ? [A[0], A[1]] : [0.3, 1];
    }
    if (mood === 'home') { jaw = -0.16 - 0.1 * glance; if (glance > 0.05) legs.lFN = 2.3 + 0.45 * Math.sin(t * 14); } // friendly grin + wave at the buddy
    for (var n in legs) P(n, { rot: [0, 0, legs[n]], k: lk, z: 0.3 });
    P('jaw', { rot: [0, 0, jaw], k: 260, z: 0.4 });
    for (var i = 0; i < NT; i++) P('t' + i, { rot: [curl * 0.06 + 0.03 * Math.sin(t * 2 - i), 0.12 * Math.sin(t * 2.5 - i * 0.7) * (st === 'fly' ? 2 : 1), curl * (0.42 + 0.2 * i) + (st === 'fly' ? 0.25 * Math.sin(t * 9 - i * 0.9) : 0.06 * Math.sin(t * 3 - i * 0.6)) + (st === 'swing' ? -0.25 * (+s.ang || 0) * dir : 0)], k: 150 - i * 12, z: 0.3 });
    // speed streaks
    var fxs = st === 'fly' && sp > 0.35 && mood !== 'win' ? 1 : mood === 'win' ? 1 : 0.001;
    setB(ch, 'fx', [0, 0, 0], fxs > 0.01 ? [0.8 + sp * 0.8 + 0.1 * Math.sin(t * 30), 1, 1] : [0.001, 0.001, 0.001], [0, 0, 0]);
    // eyes: A tracks tongue/travel, B wanders with darts, blinks; dead = dizzy spirals
    var phi = Math.atan2(la[1], la[0]) - rot;
    P('eyA', { rot: [-Math.sin(phi) * 0.38, Math.cos(phi) * 0.32, 0], k: 500, z: 0.55 });
    var wi = Math.floor(t * 1.2 + g.userData.k * 0.37), wa = Math.sin(wi * 12.9898 + g.userData.k) * 43758.5; wa = (wa - Math.floor(wa)) * 6.283;
    if ((load > 0.3 || glance > 0.2) && st !== 'dead') P('eyB', { rot: [-Math.sin(phi) * 0.38, Math.cos(phi) * 0.32, 0], k: 700, z: 0.5 }); else P('eyB', { rot: [-Math.sin(wa) * 0.42, Math.cos(wa) * 0.42, 0], k: 700, z: 0.5 });
    var blink = ((t + g.userData.k * 1.3) % 3.3) < 0.12 ? 1 : 0;
    var stam = typeof s.stamina === 'number' && isFinite(s.stamina) ? s.stamina : 1, tired = st !== 'dead' && stam < 0.25 ? (0.25 - stam) / 0.25 : 0;
    if (tired > 0) { lid = Math.max(lid, 0.35 + 0.25 * tired); P('torso', { pos: [0.015 * tired * Math.sin(t * 50), 0, 0], k: 600, z: 0.3 }); }
    if (s.bask && st !== 'dead') { lid = 0.98; P('jaw', { rot: [0, 0, -0.12], k: 200, z: 0.5 }); }
    var lv = dz ? 0.001 : Math.max(blink, lid > 0 ? lid : 0.02);
    var lvB = Math.max(lv, blink), wa1 = lv > 0.06 ? 1 : 0.001, wb1 = lvB > 0.06 ? 1 : 0.001;
    P('lidA', { scl: [wa1, lv > 0.06 ? lv : 0.001, wa1], k: 900, z: 0.7 }); P('lidB', { scl: [wb1, lvB > 0.06 ? lvB : 0.001, wb1], k: 900, z: 0.7 });
    if (dz) { setB(ch, 'dzA', [0, 0, -t * 9], [1, 1, 1], [0, 0, 0]); setB(ch, 'dzB', [0, 0, t * 9], [1, 1, 1], [0, 0, 0]); }
    else { setB(ch, 'dzA', [0, 0, 0], [0.001, 0.001, 0.001], [0, 0, 0]); setB(ch, 'dzB', [0, 0, 0], [0.001, 0.001, 0.001], [0, 0, 0]); }
    // tongue
    var M = S.mouth.set(MR[0], MR[1], MR[2]).applyMatrix4(U.mats[U.byName.skull]);
    var B = null, wob = 0, flap = false, splat = false, snapT = false;
    if (A) { var sh = Math.min(1, tAge / 0.08), ov = sh < 1 ? sh * (1 + 0.2 * Math.sin(sh * Math.PI)) : 1;
      B = [M.x + (A[0] - M.x) * ov, M.y + (A[1] - M.y) * ov, M.z + (A[2] - M.z) * ov]; var sa = Math.max(0, tAge - 0.08); wob = 0.3 * Math.exp(-sa * 6) + 0.015; splat = sh >= 1; S.lastA = A.slice();
      if (splat && !S.stuck) { S.stuck = true; kick(ch, 'torso', [0.66, 1.38, 1.38]); } }
    else if (S.lastA && tAge < 0.12 && st !== 'dead') { var r2 = 1 - tAge / 0.12; B = [M.x + (S.lastA[0] - M.x) * r2 * r2, M.y + (S.lastA[1] - M.y) * r2 * r2, M.z + (S.lastA[2] - M.z) * r2 * r2]; wob = 0; snapT = true; }
    else if (st === 'dead' || (bonked && bk > 0.3)) { B = [M.x + 0.15 + 0.08 * Math.sin(t * 6), M.y - 0.45, M.z + 0.05]; wob = 0.08; }
    else if (mood === 'win') { B = [M.x - 0.35, M.y + 0.75 + 0.08 * Math.sin(t * 5), M.z + 0.4]; wob = 0.18; flap = true; }
    else if (st === 'idle') { var fl = (t + g.userData.k * 0.9) % (mood === 'home' ? 3.2 : 4.6); if (mood === 'home' && fl < 0.35) rot += 0.5 * Math.sin(fl / 0.35 * Math.PI); if (fl < 0.35) { var ee = Math.sin(fl / 0.35 * Math.PI); var fd = [Math.cos(rot), Math.sin(rot)]; B = [M.x + fd[0] * 0.45 * ee, M.y + fd[1] * 0.45 * ee - 0.03, M.z]; wob = 0.05; } }
    if (B) {
      var dx = B[0] - M.x, dy = B[1] - M.y, dzz = B[2] - M.z, L = Math.hypot(dx, dy, dzz) || 1e-3, px = -dy / L, py = dx / L;
      var th = Math.max(0.45, Math.min(1.15, 1.25 - L * 0.06)) * (snapT ? 0.6 : 1), pts = [];
      for (var q = 0; q <= NG; q++) { var f = q / NG, env = flap ? f : Math.sin(f * Math.PI), o = Math.sin(f * 8 - (flap ? t * 14 : tAge * 30)) * wob * Math.min(1, L) * env;
        pts.push([M.x + dx * f + px * o, M.y + dy * f + py * o, M.z + dzz * f]); }
      for (var sg = 0; sg < NG; sg++) { var a0 = pts[sg], a1 = pts[sg + 1]; S.d.set(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]); var ll = S.d.length() || 1e-4; S.d.divideScalar(ll);
        S.q.setFromUnitVectors(S.ux, S.d); S.e.setFromQuaternion(S.q, 'YXZ');
        var tw = th * (1.15 - sg * 0.055); setB(ch, 'tg' + sg, [S.e.x, S.e.y, S.e.z], [ll * 1.1, tw, tw], [a0[0], a0[1], a0[2]]); }
      if (splat) { var sq = 1.15 + 0.5 * Math.exp(-(tAge - 0.08) * 9) * Math.cos((tAge - 0.08) * 30); setB(ch, 'tip', [0, 0, 0], [sq, sq, 1], B); }
      else setB(ch, 'tip', [0, 0, 0], flap || st === 'dead' ? [0.5, 0.5, 0.8] : [0.6, 0.6, 0.6], pts[NG]);
    } else { for (var h = 0; h < NG; h++) setB(ch, 'tg' + h, [0, 0, 0], [0.001, 0.001, 0.001], [M.x, M.y, M.z]); setB(ch, 'tip', [0, 0, 0], [0.001, 0.001, 0.001], [M.x, M.y, M.z]); }
    return true;
  }
  window.CHAM.build = build; window.CHAM.pose = pose; window.CHAM.mouth = MR;
})();
