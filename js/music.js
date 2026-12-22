// MUSIC: all the sound of Tongue Twister. Everything is synthesised here; there are no audio files.
// How it works: each instrument and effect is computed once into a small buffer (a few ms each, spread over idle time after load), and a note is then just
// one buffer source and one gain, so a full arrangement stays light on a phone. Effects are tuned to the song, so a good run plays a tune.
// The song: G major, 116 to 132 bpm. intensity(0..1) picks the section at two-bar boundaries: hook, groove, steel-pan chorus, build, then the payoff a tone higher.
// Calls: init(ctx, dest, { muted }) start(seed) menu() stop() intensity(0..1) danger(0..1) mute(bool) duck(bool) sfx(name, arg) or sfx.<name>(arg)
//   sfx arg: a number (countdown: seconds left) or { far: true } for the buddy's sounds (quieter, to the right). Nothing here ever throws.
(function () {
  'use strict';
  const SR = 32000, TAU = Math.PI * 2, R = () => Math.random(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12), ftom = f => 69 + 12 * Math.log2(f / 440), lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);

  // ===================== 1. synthesis: plain float arrays =====================
  let rs = 1234567; const rnd = () => (rs = (rs * 16807) % 2147483647) / 1073741824 - 1;          // seeded noise: the same sounds every time
  const SIN = new Float32Array(4097); for (let i = 0; i <= 4096; i++) SIN[i] = Math.sin(i / 4096 * TAU);
  const make = sec => new Float32Array(Math.ceil(sec * SR));
  function mix(a, b, at, v) { const o = Math.round((at || 0) * SR); for (let i = 0; i < b.length && o + i < a.length; i++) a[o + i] += b[i] * (v === undefined ? 1 : v); return a; }
  // rounded start and end, level set by the peak
  function finish(d, atk, rel, peak) {
    let m = 0; const a = Math.max(1, atk * SR | 0), r = Math.max(1, rel * SR | 0), n = d.length;
    for (let i = 0; i < n; i++) { if (i < a) d[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / a); if (n - i <= r) d[i] *= (n - i - 1) / r; const x = Math.abs(d[i]); if (x > m) m = x; }
    if (m) for (let i = 0; i < n; i++) d[i] *= (peak || 0.9) / m; return d;
  }
  // struck things: a sum of decaying sines [frequency, level, decay time]
  function modal(sec, parts) {
    const d = make(sec); for (const [f, v, tau] of parts) { if (f > SR * 0.45) continue; const r = Math.exp(-1 / (tau * SR)), w = TAU * f / SR, k = 2 * r * Math.cos(w), q = r * r; let y1 = v * r * Math.sin(w), y2 = 0; for (let i = 1; i < d.length; i++) { d[i] += y1; const y = k * y1 - q * y2; y2 = y1; y1 = y; } }
    return d;
  }
  // filtered noise with a moving centre: kind 0 low-pass, 1 band-pass. f and v are functions of time in seconds
  function hiss(sec, f, q, kind, v) {
    const d = make(sec); let a = 0, b = 0, g = 0, k = 1 / q, h = 0;
    for (let i = 0; i < d.length; i++) { if (i % 32 === 0) { g = Math.tan(Math.PI * Math.min(0.45, f(i / SR) / SR)); h = 1 / (1 + g * (g + k)); } const x = rnd(), v3 = x - b, v1 = h * a + g * h * v3, v2 = b + g * h * a + g * g * h * v3; a = 2 * v1 - a; b = 2 * v2 - b; d[i] = (kind ? v1 * k : v2) * v(i / SR); }
    return d;
  }
  // a gliding tone; h = levels of the harmonics
  function glide(sec, f, v, h) { const d = make(sec); let p = 0, F = f(0), V = v(0), dF = 0, dV = 0; for (let i = 0; i < d.length; i++) { if (i % 16 === 0) { const t = (i + 16) / SR; dF = (f(t) - F) / 16; dV = (v(t) - V) / 16; } F += dF; V += dV; p += F / SR; let s = 0; for (let k = 0; k < h.length; k++) if (h[k]) s += h[k] * SIN[p * (k + 1) * 4096 & 4095]; d[i] = s * V; } return d; }
  // a throat: harmonics shaped by moving mouth resonances [centre, level, width]
  function voice(sec, f, mouth, v, n, tilt) {
    const d = make(sec), a = new Float32Array(n), b = new Float32Array(n); let p = 0, F = f(0), V = v(0), dF = 0, dV = 0;
    const shape = (o, t) => { const F = f(t), M = mouth(t); for (let k = 0; k < n; k++) { const x = F * (k + 1); let s = 0; if (x < SR * 0.4) for (const [c, l, w] of M) { const z = (x - c) / w; s += l / (1 + z * z); } o[k] = s / Math.pow(k + 1, tilt); } };
    shape(b, 0); for (let i = 0; i < d.length; i++) { const j = i % 128; if (!j) { a.set(b); shape(b, (i + 128) / SR); } if (i % 16 === 0) { const t = (i + 16) / SR; dF = (f(t) - F) / 16; dV = (v(t) - V) / 16; } F += dF; V += dV; const m = j / 128; p += F / SR; let s = 0; for (let k = 0; k < n; k++) s += (a[k] + (b[k] - a[k]) * m) * SIN[p * (k + 1) * 4096 & 4095]; d[i] = s * V; }
    return d;
  }
  const dec = tau => t => Math.exp(-t / tau), hump = (a, b) => t => t < a ? ease(t / a) : Math.exp(-(t - a) / b), arch = len => t => t <= 0 || t >= len * 0.9999 ? 0 : Math.pow(Math.sin(Math.PI * t / len), 1.3);
  // points [[time, value], ...] joined by smooth curves
  const path = pts => t => { for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return lerp(x, y, ease(clamp((t - a) / (b - a), 0, 1))); } return pts[pts.length - 1][1]; };

  // Every sound: name -> [samples, midi note it was made at]
  const MK = {}, at = (base, fn) => () => [fn(mtof(base)), base];
  for (const b of [52, 62, 72, 82]) {
    MK['mar' + b] = at(b, f => { const k = Math.pow(261 / f, 0.45); return finish(mix(modal(0.75, [[f, 1, 0.17 * k], [f * 3.93, 0.2, 0.045 * k], [f * 9.2, 0.04, 0.014]]), hiss(0.03, () => 700, 0.8, 0, dec(0.007)), 0, 0.5), 0.003, 0.2); });      // marimba
    MK['kal' + b] = at(b, f => { const k = Math.pow(392 / f, 0.35); return finish(modal(1.1, [[f, 1, 0.26 * k], [f * 1.003, 0.35, 0.3 * k], [f * 2, 0.14, 0.13], [f * 5.4, 0.07, 0.03], [f * 6.3, 0.04, 0.02]]), 0.003, 0.4); });                          // kalimba
    MK['pan' + b] = at(b, f => { const k = Math.pow(523 / f, 0.35); return finish(modal(0.95, [[f, 1, 0.2 * k], [f * 1.0025, 0.4, 0.24 * k], [f * 2.0, 0.42, 0.17 * k], [f * 2.011, -0.34, 0.15 * k], [f * 3.01, 0.17, 0.1 * k], [f * 4.03, 0.08, 0.06]]), 0.005, 0.35); }); // steel pan
    MK['uke' + b] = () => { const f = mtof(b), N = Math.round(SR / f - 0.5), l = new Float32Array(N), d = make(0.6); let z = 0; for (let i = 0; i < N; i++) { z += (rnd() - z) * 0.35; l[i] = z; } const c = l.slice(); for (let i = 0; i < N; i++) l[i] = c[i] - 0.8 * c[(i + (N * 0.22 | 0)) % N];
      for (let i = 0, j = 0, y = 0; i < d.length; i++) { const x = l[j]; l[j] = (x * 0.5 + y * 0.5) * 0.992; y = x; d[i] = x; j = (j + 1) % N; } return [finish(d, 0.003, 0.25), ftom(SR / (N + 0.5))]; };                                                  // small nylon string
  }
  for (const b of [43, 52]) MK['bas' + b] = at(b, f => finish(modal(0.95, [[f, 1, 0.3], [f * 2, 0.75, 0.2], [f * 3, 0.42, 0.13], [f * 4, 0.2, 0.08], [f * 5, 0.1, 0.05], [f * 7, 0.05, 0.03]]), 0.006, 0.4));                                      // round plucked bass; phones hear the overtones
  MK.pad = () => { const L = 2, f = Math.round(261.6 * L) / L, d = make(L); for (const [o, p] of [[0, 0.1], [0.5, 0.6], [-0.5, 0.3]]) for (let k = 1; k <= 7; k++) { const v = Math.pow(k, -1.7), F = f * k + o * (k > 1 ? 2 : 1); for (let i = 0; i < d.length; i++) d[i] += v * SIN[(F * i / SR + p * k) * 4096 & 4095]; } return [finish(d, 0.00004, 0.00004), ftom(f)]; };
  // hand percussion
  const skin = (sec, f, bend, tau, slap) => () => [finish(mix(glide(sec, t => f * (1 + bend * Math.exp(-t / 0.018)), dec(tau), [1, 0.16, 0.07]), hiss(0.05, () => 1500, 0.9, 1, dec(0.009)), 0, slap), 0.003, 0.05)];
  MK.kick = () => [finish(mix(glide(0.32, t => 62 + 95 * Math.exp(-t / 0.03), dec(0.09), [1, 0.3, 0.12]), hiss(0.03, () => 600, 0.8, 0, dec(0.008)), 0, 0.4), 0.003, 0.1)];
  MK.cl = skin(0.4, 185, 0.35, 0.11, 0.3); MK.ch = skin(0.32, 292, 0.3, 0.08, 0.35); MK.cm = skin(0.12, 330, 0.25, 0.025, 0.4); MK.cs = skin(0.16, 370, 0.5, 0.035, 1.3); MK.tom = skin(0.6, 118, 0.45, 0.17, 0.35);
  for (const i of [0, 1, 2]) MK['shk' + i] = () => [finish(hiss(0.09, () => 5200 + i * 350, 1.1, 1, t => arch(0.075)(t)), 0.006, 0.03)];
  MK.clap = () => { const d = make(0.2); for (const [o, v] of [[0, 0.5], [0.012, 0.6], [0.025, 1]]) mix(d, hiss(0.15, () => 1350, 1.1, 1, dec(o > 0.02 ? 0.035 : 0.006)), o, v); return [finish(d, 0.003, 0.05)]; };
  MK.wood = () => [finish(modal(0.12, [[830, 1, 0.022], [1390, 0.4, 0.012]]), 0.002, 0.04)];
  MK.air = () => [finish(hiss(1.5, t => 5200 - 1800 * t, 0.6, 1, hump(0.012, 0.33)), 0.01, 0.5)];                                                      // soft splash of leaves on a section start
  MK.rise = () => [finish(hiss(1.9, t => 500 * Math.pow(7, t / 1.9), 1.3, 1, t => Math.pow(t / 1.9, 2)), 0.05, 0.03)];
  MK.bird0 = () => { const d = make(0.7); for (let i = 0; i < 5; i++) mix(d, glide(0.08, t => 2300 + 500 * Math.sin(i * 1.7) - 4000 * t, arch(0.07), [1]), i * 0.095, 1 - i * 0.12); return [finish(d, 0.01, 0.05)]; };
  MK.bird1 = () => { const d = make(0.7); mix(d, glide(0.2, t => 1568 + 150 * t, arch(0.19), [1, 0.08])); mix(d, glide(0.3, t => 2093 - 500 * t, arch(0.28), [1, 0.08]), 0.25, 0.9); return [finish(d, 0.01, 0.05)]; };
  MK.leaves = () => { const L = 4, d = hiss(L + 0.5, () => 750, 0.6, 0, () => 1), o = make(L), n = SR / 2; for (let i = 0; i < o.length; i++) { const k = i < n ? i / n : 1; o[i] = (d[i] * Math.sqrt(k) + (i < n ? d[i + L * SR] * Math.sqrt(1 - k) : 0)) * (0.6 + 0.4 * SIN[i / o.length * 4096 | 0]); } return [finish(o, 0.00004, 0.00004)]; };

  // ---- effects ----
  for (const i of [0, 1, 2]) {
    const k = [1, 1.09, 0.93][i];
    MK['thwip' + i] = () => { const d = glide(0.16, path([[0, 360 * k], [0.075, 900 * k], [0.16, 790 * k]]), hump(0.016, 0.03), [1, 0.12, 0.05]); mix(d, hiss(0.11, path([[0, 900], [0.09, 2300 * k]]), 1.4, 1, arch(0.1)), 0, 0.5); return [finish(d, 0.008, 0.04)]; };                       // a soft lick through the air
    MK['grab' + i] = () => { const d = glide(0.12, path([[0, 380 * k], [0.035, 690 * k], [0.12, 600 * k]]), hump(0.007, 0.022), [1, 0.2, 0.08]); mix(d, hiss(0.06, () => 1200 * k, 0.8, 0, dec(0.014)), 0, 0.5); mix(d, glide(0.05, t => 900 * k + 6500 * t, arch(0.045), [1]), 0.035 + i * 0.006, 0.3); return [finish(d, 0.005, 0.03)]; }; // sticky pop
    MK['land' + i] = () => { const d = glide(0.17, t => (205 + 120 * Math.exp(-t / 0.02)) * k, hump(0.006, 0.032), [1, 0.45, 0.2]); mix(d, hiss(0.16, t => 1300 * k * Math.exp(-t / 0.08) + 300, 0.7, 0, hump(0.008, 0.035)), 0, 0.7); return [finish(d, 0.005, 0.04)]; };                           // feet on a padded branch
    MK['fling' + i] = () => { const d = hiss(0.36, path([[0, 560 * k], [0.12, 1500 * k], [0.36, 620 * k]]), 1.5, 1, arch(0.34)); mix(d, glide(0.24, t => (265 + 330 * ease(Math.min(1, t / 0.12))) * k * (1 + 0.09 * Math.exp(-t / 0.07) * Math.sin(TAU * 17 * t)), hump(0.018, 0.055), [1, 0.3, 0.12, 0.05]), 0.005, 0.75); return [finish(d, 0.012, 0.08)]; }; // little catapult: bwip and a puff
    // the signature: the band creaks as it stretches, lets go with a jaw-harp boi-oi-oing, and the chameleon whoops up to a note of the tune
    MK['twist' + i] = () => {
      const top = mtof([74, 71, 79][i]), S = 0.15, d = make(1.35);
      mix(d, glide(S + 0.03, t => 125 + 260 * Math.pow(t / S, 1.7), t => (0.45 + 0.55 * t / S) * (0.55 + 0.45 * Math.sin(TAU * (26 + 60 * t) * t)) * arch(S + 0.03)(t * 0.98 + 0.002), [1, 0.5, 0.3, 0.16, 0.08]), 0, 0.42);
      const wob = t => Math.sin(TAU * (11 - 5 * t) * t + 0.6) * Math.exp(-t / 0.33);
      mix(d, voice(0.95, t => 98 * (1 + 0.55 * Math.exp(-t / 0.03) + 0.05 * wob(t)), t => [[260, 0.5, 120], [820 + 560 * wob(t), 1, 130], [1750 + 700 * wob(t), 0.35, 200]], t => Math.exp(-t / 0.24) * (0.8 + 0.2 * wob(t)), 18, 0.35), S, 1.05);
      const w = [[[0, 0.42], [0.09, 0.5], [0.33, 1.06], [0.4, 1], [0.6, 0.72]], [[0, 0.5], [0.08, 0.62], [0.14, 0.52], [0.36, 1.05], [0.44, 1], [0.6, 0.8]], [[0, 0.38], [0.12, 0.5], [0.4, 1.04], [0.47, 1], [0.6, 0.62]]][i], f0 = path(w.map(([t, x]) => [t, x * top]));
      mix(d, voice(0.62, t => f0(t) * (1 + 0.012 * Math.sin(TAU * 6.5 * t)), t => { const o = Math.min(1, t / 0.3); return [[lerp(330, 620, o), 1, 150], [lerp(750, 1150, o), 0.6, 200], [2500, 0.07, 300]]; }, path([[0, 0], [0.05, 0.8], [0.35, 1], [0.48, 0.75], [0.61, 0]]), 9, 0.7), S + 0.05, 0.62);
      mix(d, glide(0.2, t => 70 + 110 * Math.exp(-t / 0.03), dec(0.06), [1, 0.4, 0.15]), S, 0.45); return [finish(d, 0.012, 0.25), 67];
    };
    MK['squawk' + i] = () => { const d = make(0.62), s = (len, a, b, c) => voice(len, t => path([[0, a], [len * 0.35, b], [len, c]])(t) * (1 + 0.05 * Math.sin(TAU * 31 * t)), t => [[950 + 500 * Math.sin(Math.PI * t / len), 1, 260], [2150, 0.28, 300]], t => arch(len)(t) * (0.8 + 0.2 * Math.sin(TAU * 31 * t)), 9, 0.6); mix(d, s(0.2, 430 * k, 640 * k, 470 * k)); mix(d, s(0.3, 410 * k, 560 * k, 300 * k), 0.23, 0.85); return [finish(d, 0.015, 0.05)]; }; // grumpy parrot
  }
  MK.bonk = () => { const d = make(0.75); mix(d, modal(0.3, [[520, 1, 0.05], [1130, 0.4, 0.025], [1850, 0.12, 0.01]])); mix(d, glide(0.2, t => 95 + 90 * Math.exp(-t / 0.03), dec(0.05), [1, 0.4]), 0, 0.6);                                                        // coconut, then a small boing
    mix(d, glide(0.6, t => 205 - 60 * t + 60 * Math.exp(-t / 0.2) * Math.sin(TAU * 13 * t), hump(0.03, 0.15), [1, 0.35, 0.16, 0.06]), 0.05, 0.5); return [finish(d, 0.004, 0.15)]; };
  MK.chomp = () => { const d = make(0.62); for (const [o, v] of [[0, 1], [0.13, 0.75]]) { mix(d, modal(0.14, [[440, 1, 0.03], [990, 0.5, 0.016], [1600, 0.15, 0.008]]), o, v); mix(d, glide(0.16, t => 90 + 120 * Math.exp(-t / 0.025), dec(0.045), [1, 0.4, 0.15]), o, v * 0.8); }  // clop-clop, gulp
    mix(d, voice(0.26, path([[0, 210], [0.1, 170], [0.25, 260]]), t => [[330 + 500 * t, 1, 140], [900, 0.2, 200]], arch(0.25), 7, 0.8), 0.33, 0.55); return [finish(d, 0.004, 0.06)]; };
  MK.snapwarn = () => { const d = make(0.5); for (let i = 0, t = 0; i < 6; i++) { mix(d, modal(0.08, [[520 + i * 45, 1, 0.014], [1130 + i * 60, 0.25, 0.007]]), t, 0.45 + i * 0.11); t += 0.115 - i * 0.012; } return [finish(d, 0.003, 0.03)]; };                               // wooden rattle, speeding up
  MK.splash = () => { const d = make(1.3); mix(d, glide(0.4, t => 75 + 230 * Math.exp(-t / 0.06), hump(0.012, 0.1), [1, 0.3, 0.12])); mix(d, hiss(1.0, t => 350 + 1500 * Math.exp(-t / 0.2), 0.7, 0, hump(0.05, 0.2)), 0.02, 0.8);                                                  // ploomp, then bubbles
    [[0.36, 420], [0.5, 560], [0.6, 480], [0.76, 700], [0.95, 620]].forEach(([o, f], i) => mix(d, glide(0.08, t => f + 3800 * t, arch(0.07), [1, 0.1]), o, 0.42 - i * 0.05)); return [finish(d, 0.008, 0.2)]; };
  MK.gap = () => { const d = make(0.42), s = (f, l) => voice(l, t => f * (1 + 0.06 * Math.sin(Math.PI * t / l)), () => [[420, 1, 180], [950, 0.35, 220]], arch(l), 7, 0.8); mix(d, s(330, 0.13)); mix(d, s(262, 0.2), 0.17); return [finish(d, 0.015, 0.04)]; };                       // "nuh-uh", mouth closed
  MK.wah = at(62, f => finish(voice(0.5, t => f * (1 + 0.008 * Math.sin(TAU * 5.5 * t)), path2(0.5), t => path([[0, 0], [0.05, 1], [0.36, 0.8], [0.49, 0]])(t), 12, 0.55), 0.02, 0.05));                                                                                             // muted horn: wah
  MK.waah = at(59, f => finish(voice(1.25, t => f * (1 - 0.012 * t + 0.02 * Math.min(1, t) * Math.sin(TAU * 5 * t)), path2(1.25), t => path([[0, 0], [0.05, 1], [0.8, 0.7], [1.24, 0]])(t), 12, 0.55), 0.02, 0.1));
  function path2(len) { const p = path([[0, 380], [len * 0.35, 1050], [len, 420]]); return t => [[p(t), 1, 240], [p(t) * 2.1, 0.25, 300]]; }

  // ===================== 2. output graph and voices =====================
  let C = null, G = null, raw = {}, bufs = {}, manual = false, isMuted = false, hidden = false, paused = false;
  function sound(n) { if (!raw[n]) { const [d, m] = MK[n](); let a = d.length, z = a; while (z > 1 && Math.abs(d[z - 1]) < 0.003) z--; a = z; while (a > 1 && Math.abs(d[a - 1]) < 0.05) a--; raw[n] = { d: d.subarray(0, z), m: m || 60, a: a / SR }; } return raw[n]; }
  function buffer(n) { if (!bufs[n]) { const s = sound(n), b = C.createBuffer(1, s.d.length, SR); b.getChannelData(0).set(s.d); bufs[n] = { b, m: s.m, a: s.a }; s.d = null; } return bufs[n]; }
  const ZONES = [52, 62, 72, 82], zone = (n, m) => n + (n === 'bas' ? (m < 48 ? 43 : 52) : ZONES[clamp(Math.round((m - 52) / 10), 0, 3)]), TUNED = { mar: 1, kal: 1, pan: 1, uke: 1, bas: 1 };
  // instrument strips: level, pan, reverb
  const STRIPS = { lead: [0.72, 0.05, 0.2], dbl: [0.38, -0.2, 0.28], mar: [0.3, -0.38, 0.14], kal: [0.5, 0.42, 0.35], uke: [0.3, 0.3, 0.12], bas: [0.27, 0, 0], pad: [0.055, 0, 0.35], kick: [0.27, 0, 0], con: [0.34, 0.22, 0.1], shk: [0.2, -0.28, 0], snp: [0.5, -0.08, 0.2], air: [0.1, 0.1, 0.3], dng: [0.34, -0.05, 0.12], ped: [0.3, 0.05, 0.2] };
  const gain = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const glideTo = (p, v, tc) => { try { p.setTargetAtTime(v, C.currentTime, tc); } catch (e) { /* closed context */ } };
  const panner = (p, to) => { if (!p || !C.createStereoPanner) return to; const s = C.createStereoPanner(); s.pan.value = p; s.connect(to); return s; };
  const LEVEL = { music: 0.45, sfx: 0.92 }, WET = 1;
  function build(dest) {
    const g = {};
    g.out = gain(isMuted ? 0 : 1, dest);
    const clip = C.createWaveShaper(), n = 1025, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / 512 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.27 * Math.tanh((a - 0.6) / 0.27)); } clip.curve = cv; clip.connect(g.out);   // rounds off anything above -4 dBFS; can never pass -1.2 dBFS
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.16; lim.connect(clip);
    g.mix = gain(1, lim);
    const rev = C.createConvolver(), len = C.sampleRate * 1.1 | 0, ir = C.createBuffer(2, len, C.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let z = 0; for (let i = 0; i < len; i++) { const k = i / len; z += (rnd() - z) * (0.55 - 0.42 * k); d[i] = z * Math.pow(1 - k, 3); } } rev.buffer = ir; rev.connect(gain(0.5, g.mix));
    const hp = C.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280; hp.connect(rev);
    g.pauseLP = C.createBiquadFilter(); g.pauseLP.type = 'lowpass'; g.pauseLP.frequency.value = 15000; g.pauseLP.Q.value = 0.3; g.pauseG = gain(1, g.mix); g.pauseLP.connect(g.pauseG);
    g.duck = gain(1, g.pauseLP); g.music = gain(LEVEL.music, g.duck); g.musRev = gain(LEVEL.music * WET, hp);
    g.deck = [0, 1, 2].map(() => { const d = { g: gain(0, g.music), s: {} }; d.rev = gain(1, g.musRev); for (const k in STRIPS) { const [v, p, r] = STRIPS[k]; d.s[k] = gain(v); d.s[k].connect(panner(p, d.g)); if (r) d.s[k].connect(gain(r, d.rev)); } return d; });
    g.sfx = gain(LEVEL.sfx, g.mix); g.sfxRev = gain(0.16, hp); const strip = (p, to) => { const s = gain(1, panner(p, to)); s.connect(g.sfxRev); return s; };
    const soft = C.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1300; soft.Q.value = 0.4; soft.connect(g.sfx);
    g.near = strip(-0.08, g.sfx); g.far = strip(0.4, g.sfx); g.nearS = strip(-0.08, soft); g.farS = strip(0.4, soft);
    g.amb = gain(0, g.pauseLP); g.leaves = gain(0.012, g.amb); return g;
  }
  let voices = [];                                             // everything that sounds now: { s, g, end, aud (audible until), own }
  const CAP = { music: 30, sfx: 12 };
  function prune() { const t = C.currentTime; if (voices.length) voices = voices.filter(v => v.end > t); }
  function kill(v, tc) { try { const t = C.currentTime; v.g.gain.setTargetAtTime(0, t, tc); v.s.stop(t + tc * 7); v.end = v.aud = Math.min(v.end, t + tc * 7); } catch (e) { /* already stopped */ } }
  // one note. o: { m: midi, rate, len (seconds, else rings out), loop, own: deck or 'sfx', pri: 1 = drop first }
  function play(n, t, v, to, o) {
    o = o || {}; const name = TUNED[n] ? zone(n, o.m) : n, b = buffer(name), own = o.own || 'sfx', fx = own === 'sfx'; let c = 0, old = null;
    for (const x of voices) if ((x.own === 'sfx') === fx && x.aud > t) { c++; if (!old || x.aud < old.aud) old = x; }
    if (c >= (fx ? CAP.sfx : CAP.music - (o.pri ? 6 : 0))) { if (!fx) return; kill(old, 0.012); }
    const s = C.createBufferSource(), g = C.createGain(), rate = (o.rate || 1) * (o.m === undefined ? 1 : Math.pow(2, (o.m - b.m) / 12)); s.buffer = b.b; s.playbackRate.value = rate; let end = t + b.b.duration / rate, cut = false;
    if (o.loop) { s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + o.loop); } else if (o.len) g.gain.setValueAtTime(v, t); else g.gain.value = v;
    if (o.len) { const r = o.rel || 0.05; g.gain.setTargetAtTime(0, t + o.len, r); if (o.loop || t + o.len + r * 7 < end) { end = t + o.len + r * 7; cut = true; } }
    s.connect(g); g.connect(to); s.start(t); if (cut) s.stop(end); voices.push({ s, g, end, own, aud: t + (o.len ? Math.min(o.len + 0.05, o.loop ? 99 : b.a / rate) : b.a / rate) });
  }
  function duckMusic(t, db, hold) { const p = G.duck.gain; p.setTargetAtTime(Math.pow(10, -db / 20), t, 0.02); p.setTargetAtTime(1, t + hold, 0.18); }

  // ===================== 3. the song =====================
  const KEY = 67;                                              // G4 is 0 in every number below
  const CH = { I: [0, 4, 7], ii: [2, 5, 9], iii: [4, 7, 11], IV: [5, 9, 12], V: [7, 11, 14], vi: [9, 12, 16], piv: [9, 13, 16] };
  // the hook: bars of [16th, note, length]. "Tongue-tie, tongue-tie, TWIST!" then the tongue-twister run
  const HOOK = [
    [[0, 7, 3], [3, 9, 3], [6, 7, 2], [8, 4, 2], [10, 7, 2], [12, 12, 6]],
    [[4, 9, 2], [6, 12, 2], [8, 9, 2], [10, 7, 2], [12, 5, 4]],
    [[0, 7, 3], [3, 9, 3], [6, 7, 2], [8, 4, 2], [10, 7, 2], [12, 14, 4]],
    [[0, 14, 3], [4, 14, 1], [5, 12, 1], [6, 11, 1], [7, 12, 1], [8, 11, 1], [9, 9, 1], [10, 7, 1], [11, 9, 1], [12, 7, 3]],
    [[0, 9, 3], [3, 12, 3], [6, 9, 2], [8, 7, 2], [10, 9, 2], [12, 16, 6]],
    [[4, 14, 2], [6, 12, 2], [8, 9, 2], [10, 12, 2], [12, 9, 4]],
    [[0, 11, 3], [3, 14, 3], [6, 11, 2], [8, 14, 1], [9, 12, 1], [10, 11, 1], [11, 9, 1], [12, 11, 2], [14, 9, 2]],
    [[0, 12, 5], [8, 7, 1], [9, 9, 1], [10, 7, 2], [12, 12, 3]]];
  const CHORUS = [
    [[0, 12, 3], [3, 12, 3], [6, 14, 2], [8, 16, 4], [12, 14, 4]], [[0, 11, 3], [3, 11, 3], [6, 12, 2], [8, 14, 6], [14, 12, 2]],
    [[0, 14, 3], [3, 14, 3], [6, 16, 2], [8, 19, 4], [12, 16, 4]], [[0, 16, 6], [6, 14, 2], [8, 12, 2], [10, 9, 2], [12, 7, 4]],
    [[0, 9, 3], [3, 12, 3], [6, 14, 2], [8, 17, 4], [12, 16, 4]], [[0, 14, 3], [3, 11, 3], [6, 14, 2], [8, 17, 4], [12, 14, 4]],
    [[0, 16, 3], [3, 12, 3], [6, 16, 2], [8, 19, 8]], [[0, 17, 1], [1, 16, 1], [2, 14, 1], [3, 16, 1], [4, 14, 1], [5, 12, 1], [6, 11, 1], [7, 12, 1], [8, 14, 4], [12, 11, 2], [14, 9, 2]]];
  const CLIMB = [[5, 9, 14], [7, 11, 16], [9, 12, 17], [11, 14, 19]].map(([a, b, c]) => [[0, a, 3], [3, b, 3], [6, c, 2], [8, a, 3], [11, b, 3], [14, c, 2]]);
  const HCH = ['I', 'IV', 'I', 'V', 'vi', 'IV', 'V', 'I'], CCH = ['IV', 'V', 'iii', 'vi', 'ii', 'V', 'I', 'V'];
  const SEC = { intro: { ch: ['I', 'V'] }, hook: { ch: HCH, mel: HOOK }, chorus: { ch: CCH, mel: CHORUS }, climb: { ch: ['ii', 'iii', 'IV', 'V'], mel: CLIMB } };
  // stage by intensity: [from, sections in turn]
  const STAGE = [[0, ['hook']], [0.2, ['hook', 'chorus']], [0.42, ['chorus', 'hook']], [0.64, ['climb', 'chorus']], [0.77, ['hook', 'chorus']]], LAST = STAGE.length - 1;
  const MARIMBA = ['0..2..1.0..2.1.2', '0.2..1.20..1.2.1', '2..1..0.2..1.01.'], CONGA = ['..s.h.ll..s.h.hl', 'm.s.h..lm.s.hh.l', '..s.hhl...s.h.l.'], BASS = ['R.....5...R.5...', 'R..R..5.R..5..a.', 'R..R..5.R.R.5.a.', 'R.R.R.R.R.R.R.R.', 'R..R..5.R.R.5.O.'];
  const fold = (n, lo) => lo + (((n + KEY - lo) % 12) + 12) % 12; // the same note moved into the octave above lo
  let lastErr = null, lastKey = 0, lastEnd = -9, S = null, spd = 0, dngT = 0, dng = 0, timer = null, want = null, wantSeed = 1, deckI = 0, amb = null, birdT = 0;
  const wantStage = () => { let k = 0; for (let i = 0; i <= LAST; i++) if (spd >= STAGE[i][0] - (S.stage >= i ? 0.12 : 0)) k = i; return k; };
  const bpm = () => S.menu ? 104 : 116 + 16 * spd, hum = v => v * (0.88 + 0.24 * R());

  function closeDeck(d, tc) { if (!d) return; glideTo(d.g.gain, 0, tc); glideTo(d.rev.gain, 0, tc * 2); for (const v of voices) if (v.own === d) { try { v.s.stop(Math.max(C.currentTime + tc * 7, 0)); v.end = Math.min(v.end, C.currentTime + tc * 7); } catch (e) { /* ended */ } } }
  function openDeck(i, v) { const d = G.deck[i]; for (const x of voices) if (x.own === d) kill(x, 0.004); d.g.gain.cancelScheduledValues(C.currentTime); d.g.gain.setValueAtTime(0, C.currentTime); glideTo(d.g.gain, v, 0.015); d.rev.gain.cancelScheduledValues(C.currentTime); d.rev.gain.setValueAtTime(1, C.currentTime); return d; }
  function begin(menu, seed) {
    if (S) closeDeck(S.d, menu ? 0.25 : 0.08); closeDeck(G.deck[2], 0.06); deckI = 1 - deckI; const r = (Math.imul(seed | 0, 2654435761) >>> 0) % 9;
    S = { d: openDeck(deckI, menu ? 0.85 : 0.7), menu, stage: 0, turn: 0, sec: menu ? 'hook' : 'intro', bar: 0, st: 0, key: 0, next: C.currentTime + 0.06, mar: MARIMBA[r % 3], con: CONGA[r / 3 | 0], ch: CH.I, pivot: false, fill: false, first: true };
    spd = 0; dng = dngT = 0; run.i = 0; glideTo(G.sfx.gain, LEVEL.sfx * FXUP[0], 0.1); ambience(true); if (!timer && !manual) timer = setInterval(() => { try { pump(); } catch (e) { lastErr = e; } }, 80); pump();
  }
  function end(tc) { want = null; if (S) { lastKey = S.key; lastEnd = C.currentTime; closeDeck(S.d, tc); S = null; } ambience(false); }
  function pump() {
    if (!C) return; const h = !manual && typeof document !== 'undefined' && document.hidden; if (h !== hidden) { hidden = h; setOut(); }
    if (C.state !== 'running' && !manual) return; prune(); const now = C.currentTime;
    if (!S) { if (!voices.length && timer) { clearInterval(timer); timer = null; } return; }
    dng += (dngT - dng) * 0.12; if (S.next < now - 0.1) S.next = now + 0.05;
    while (S.next < now + 0.24) { const sd = 60 / bpm() / 4; if (!isMuted && !hidden) step(S.next, sd); else S.ch = chord(); S.next += sd; advance(); }
    if (now > birdT && !isMuted && !hidden) { birdT = now + 2.5 + R() * 4; if (S.menu || S.stage < 2) play('bird' + (R() * 2 | 0), now + 0.1, 0.022 + 0.014 * R(), G.amb, { rate: 0.9 + R() * 0.2, own: 'amb', pri: 1 }); }
  }
  const chord = () => S.pivot && S.st >= 8 ? CH.piv : CH[SEC[S.sec].ch[S.bar]];
  const SWELL = [0.7, 0.78, 0.86, 0.92, 1], FXUP = [0.8, 0.86, 0.92, 0.96, 1];                                    // music and effects grow together as you climb
  function go(sec) { S.sec = sec; S.bar = 0; S.first = true; if (!S.menu) { glideTo(S.d.g.gain, SWELL[S.stage], 0.15); glideTo(G.sfx.gain, LEVEL.sfx * FXUP[S.stage], 0.3); } }
  function advance() {
    if (++S.st === 8 && !S.menu && S.bar % 2 === 1) { const w = wantStage(); S.fill = w !== S.stage || S.bar === SEC[S.sec].ch.length - 1; S.pivot = w === LAST && S.key === 0; }                             // half a bar early: the fill leads into the change
    if (S.st < 16) return; S.st = 0; S.first = false; S.fill = false; const n = SEC[S.sec].ch.length, last = ++S.bar >= n;
    if (S.menu) { if (last) go(S.sec === 'hook' ? 'chorus' : 'hook'); return; }
    if (S.bar % 2) return;
    const w = S.pivot ? LAST : wantStage(); if (S.pivot) { S.pivot = false; S.key = 2; }
    if (w !== S.stage || S.sec === 'intro') { S.stage = w; S.turn = 0; go(STAGE[w][1][0]); } else if (last) go(STAGE[w][1][++S.turn % STAGE[w][1].length]);
  }
  function step(t0, sd) {
    const { d, st, bar, sec, menu } = S, s = d.s, Q = SEC[sec], L = menu ? -1 : sec === 'intro' ? 0 : S.stage + 1, ch = S.ch = chord(), K = S.key, big = L === 5, build = sec === 'climb', own = { own: d }, low = { own: d, pri: 1 };
    const t = t0 + (st % 2 ? sd * 0.14 : 0) + 0.006 * R(), nt = (n, m, v, to, len, rel) => play(n, t + 0.004 * R(), hum(v), to, { m, own: d, len, rel }), tones = ch.map(n => fold(n + K, 60)).sort((a, b) => a - b), beat = st % 4 === 0;
    // tune (or, in the half bar that lifts the key, a run up the new chord)
    if (S.pivot && st >= 8) { if (st % 2 === 0) { nt('pan', KEY + [9, 13, 16, 21][(st - 8) / 2], 0.75 + st * 0.015, s.lead, sd * 2.2, 0.08); nt('mar', KEY + [9, 13, 16, 21][(st - 8) / 2], 0.7, s.dbl); } } else if (Q.mel) for (const [at16, n, len] of Q.mel[bar % Q.mel.length]) if (at16 === st) {
      const m = KEY + K + n, v = (beat ? 1 : 0.86) * (len === 1 ? 0.85 : 1), l = len * sd * 1.05;
      if (L <= 1) nt('kal', m, v * 0.8, s.lead); else if (sec === 'chorus' || big) nt('pan', m, v * (big ? 0.88 : 0.8), s.lead, l, 0.12); else { nt('mar', m, v, s.lead); nt('uke', m, v * 0.4, s.lead, l, 0.08); }
      if (L >= 3 || (L === 2 && sec === 'chorus')) nt('mar', m + (big ? 12 : 0), v * (big ? 0.7 : 0.8), s.dbl);
      if (big && len > 1) { const h = [4, 3, 5].map(x => n - x).find(x => ch.some(c => (c - x) % 12 === 0)); if (h !== undefined) nt('pan', KEY + K + h, v * 0.75, s.dbl, l, 0.1); }     // harmony on the chord note below
    }
    if (sec === 'intro' && st % 2 === 0) nt('kal', tones[[0, 1, 2, 1][(st / 2) % 4]] + (st >= 8 ? 12 : 0), 0.7 + st * 0.02, s.lead);
    // answers between the phrases
    if (L >= 2 && !build && st % 4 === 2 && bar % 2 === 1) nt('kal', tones[(st / 4 + bar) % 3 | 0] + 12, 0.55, s.kal);
    if (menu && st % 4 === 2) nt('kal', tones[(st >> 2) % 3] + 12, 0.32, s.kal);
    // marimba engine
    if (L >= 1 && !build) { const c = S.mar[st]; if (c !== '.' && (L > 1 || !(st % 2))) nt('mar', tones[+c], beat ? 1 : 0.75, s.mar, 0.24, 0.06); }
    if (build && st % 2 === 0) nt('mar', tones[(st / 2) % 3], 0.75 + 0.1 * bar, s.mar, 0.24, 0.06);
    // offbeat strum
    if (L >= 2 && st % 4 === 2) tones.forEach((m, i) => play('uke', t + i * 0.007, hum(big ? 1 : 0.8), s.uke, { m: m + (big ? 12 : 0), own: d, pri: 1, len: sd * 1.2, rel: 0.04 }));
    // pad: one soft chord a bar
    if (st === 0 && (menu || sec === 'intro' || L >= 3) || (st === 8 && S.pivot)) for (const m of tones) play('pad', t0, 1 + 0.25 * (L === 5), s.pad, { m, own: d, loop: 0.12, len: (st || (bar % 2 && wantStage() === LAST && !K) ? 7.4 : 15.2) * sd, rel: 0.09 });
    // bass
    { const p = menu ? 'R.......5.......' : sec === 'intro' ? (bar ? 'R.......R.R.R.a.' : '................') : build ? BASS[3] : BASS[L - 1 > 3 ? 4 : L - 1 > 2 ? 2 : Math.max(0, L - 1)], c = p[st];
      if (c !== '.') { let m = fold(ch[0] + K, 43); if (c === '5') m += m > 47 ? -5 : 7; else if (c === 'O') m += 12; else if (c === 'a') m += 2 * (R() < 0.5 ? 1 : -1); nt('bas', m, (beat ? 1 : 0.85) * (build ? 0.65 + 0.12 * bar : menu ? 0.6 : 1), s.bas, (menu ? 6 : build ? 1.5 : 2.4) * sd, 0.05); } }
    // drums
    if (menu) { if (st % 4 === 2) play('shk' + (R() * 3 | 0), t, hum(0.5), s.shk, low); if (st === 0) play('cl', t, 0.3, s.con, low); return; }
    const kick = sec === 'intro' ? (bar ? 'x.......x...x...' : '................') : build ? 'x...x...x...x...' : L >= 4 ? 'x...x...x...x...' : L >= 2 ? 'x.....x.x...x...' : 'x.......x.......';
    if (kick[st] === 'x' && !(S.fill && st > 8 && build)) play('kick', t0, hum(L >= 2 ? 0.95 : 0.7), s.kick, own);
    if (L >= 2 || st % 2 === 0) play('shk' + (R() * 3 | 0), t, hum(st % 4 === 2 ? 1 : st % 2 ? 0.45 : 0.65) * (L <= 1 ? 0.7 : 1 + 0.1 * L), s.shk, low);
    if (L >= 3 && !build && (st === 4 || st === 12)) play('clap', t, hum(big ? 1 : 0.8), s.snp, own);
    if (L >= 2 && !build && 'x..x..x...x.x...'[st] === 'x') play('wood', t, hum(0.42), s.snp, low);
    if (S.fill) play(['ch', 'ch', 'cl', 'ch', 'cl', 'cl', 'ch', 'cs'][st - 8] || 'ch', t, hum(0.6 + (st - 8) * 0.06), s.con, own);
    else if (build) play(st % 4 === 0 ? 'cl' : 'ch', t, hum(0.25 + 0.1 * bar + st * 0.012), s.con, low);
    else if (L >= 1) { const c = S.con[st]; if (c !== '.' && (L > 1 || c !== 'm')) play('c' + c, t, hum(L > 1 ? 0.85 : 0.6), s.con, low); }
    if (st === 0 && S.first && L >= 2) play('air', t0, big ? 1 : 0.7, s.air, own);
    if (st === 0 && build && bar === 2) play('rise', t0, 0.8, s.air, { own: d, rate: 1.9 / (sd * 32) });
    // water close: low toms and a pulse that climbs a step at a time
    if (dng > 0.06) {
      const v = Math.min(1, dng * 1.15); if ((dng > 0.6 ? 'x..x..x.x..x..xx' : 'x..x....x..x....')[st] === 'x') play('tom', t, hum((beat ? 1 : 0.7) * v), s.dng, { own: d, rate: st >= 8 ? 1.19 : 1 });
      if (st % 2 === 0) { const m = 50 + K + [0, 2, 4, 5, 7][clamp(dng * 5 | 0, 0, 4)]; nt('mar', m, (st % 4 ? 0.6 : 0.9) * v, s.ped, 0.2, 0.05); if (dng > 0.35) nt('mar', m + 12, 0.45 * v, s.ped, 0.2, 0.05); }
    }
  }
  function ambience(on) { if (on && !amb) { const s = C.createBufferSource(); s.buffer = buffer('leaves').b; s.loop = true; s.connect(G.leaves); s.start(); amb = s; birdT = C.currentTime + 1.5; glideTo(G.amb.gain, 1, 0.6); } else if (!on && amb) { const s = amb; amb = null; glideTo(G.amb.gain, 0, 0.35); try { s.stop(C.currentTime + 2.5); } catch (e) { /* ended */ } } }

  // the two endings: played on their own deck so stop() cannot cut them
  function ending(win, t) {
    want = null; const K = S ? S.key : t - lastEnd < 1 ? lastKey : 0, sd = S ? 60 / bpm() / 4 : 0.118; let T0 = t; if (S) { T0 = S.next; while (T0 - sd > t + 0.01) T0 -= sd; closeDeck(S.d, win ? 0.05 : 0.16); S = null; ambience(false); }
    const d = openDeck(2, 0.9), s = d.s, n = (i, a, m, v, to, len, rel) => play(i, T0 + a, v, to, { m, own: d, len, rel });
    if (!win) {                                                // wah, wah, wah, waaah... plink
      [[0, 7], [0.34, 6], [0.68, 5]].forEach(([a, m]) => { play('wah', T0 + a, 0.85, s.lead, { m: KEY - 12 + K + m, own: d }); n('bas', a, 43 + K + m, 0.6, s.bas, 0.2); }); play('waah', T0 + 1.02, 0.9, s.lead, { m: KEY - 8 + K, own: d }); n('bas', 1.02, 43 + K, 0.8, s.bas);
      n('mar', 2.05, KEY + K - 5, 0.6, s.lead); n('mar', 2.2, KEY + K, 0.7, s.lead); n('bas', 2.2, 43 + K, 0.7, s.bas); return;
    }
    play('air', t, 0.7, s.air, { own: d });
    const stab = (a, c, v, len) => { c.forEach((x, i) => { const m = fold(x + K, 60); n('pan', a + i * 0.004, m, v * 0.7, s.dbl, len, 0.08); n('uke', a + i * 0.008, m + 12, v, s.uke, len, 0.08); }); n('bas', a, fold(c[0] + K, 43), v, s.bas, len, 0.08); play('kick', T0 + a, v, s.kick, { own: d }); play('ch', T0 + a, v, s.con, { own: d }); };
    const tune = (a, m, v, len) => { n('pan', a, KEY + K + m, v, s.lead, len, 0.15); n('mar', a, KEY + 12 + K + m, v * 0.7, s.dbl); };
    stab(0, CH.IV, 0.8, sd * 2.4); tune(0, 9, 0.9, sd * 3); stab(sd * 3, CH.V, 0.9, sd * 2.4); tune(sd * 3, 11, 0.95, sd * 3); tune(sd * 6, 14, 1, sd * 2);
    const H = sd * 8; stab(H, CH.I, 1); tune(H, 12, 1); n('pan', H, KEY + K + 7, 0.8, s.dbl); n('pan', H, KEY + K + 16, 0.7, s.dbl); play('clap', T0 + H, 1, s.snp, { own: d }); play('air', T0 + H, 1, s.air, { own: d }); CH.I.forEach(x => play('pad', T0 + H, 1.3, s.pad, { m: fold(x + K, 60), own: d, loop: 0.05, len: sd * 9, rel: 0.25 }));
    [12, 14, 16, 19, 24].forEach((m, i) => n('kal', H + sd * (2 + i), KEY + K + m, 0.8 - i * 0.05, s.kal)); [0, 2].forEach((a, i) => { n('mar', H + sd * (10 + a), KEY + K + [7, 12][i], 0.9, s.lead); n('bas', H + sd * (10 + a), 43 + K + [7, 0][i], 0.9, s.bas); play(i ? 'cl' : 'ch', T0 + H + sd * (10 + a), 0.8, s.con, { own: d }); });   // "pom-pom!"
  }

  // ===================== 4. effects =====================
  // A good run plays a tune: every landing takes the next step of this line, in the key of the song. A knock or a long rest starts it again.
  const PENTA = [0, 2, 4, 7, 9], LINE = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 5, 6, 4, 5, 3, 4], run = { i: 0, t: -9, land: -9, twist: -9 };
  const deg = i => KEY + (S ? S.key : 0) + PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5), here = () => deg(LINE[run.i < LINE.length ? run.i : 4 + (run.i - 4) % (LINE.length - 4)] - 2);
  const climbed = t => { if (theirs) return; run.i = t - run.t > 3 ? 0 : run.i + 1; run.t = t; }, slipped = () => { if (!theirs) run.i = 0; };
  let theirs = false;                                      // the buddy's sounds never touch my tune or duck the music
  const last = {}, rr = {}, pick = (n, k) => { let i; do i = R() * k | 0; while (k > 1 && i === rr[n]); rr[n] = i; return n + i; };                     // never the same take twice in a row
  // name: [least gap in seconds, voices at once, how fast it softens when repeated, player(t, volume, output, arg)]
  const near = 0.05, wob = () => 1 + (R() - 0.5) * near;
  const FX = {
    thwip: [0.09, 2, 0.16, (t, v, o) => play(pick('thwip', 3), t, 0.38 * v, o, { rate: Math.pow(2, (here() - 71) / 36) * wob() })],
    grab: [0.09, 2, 0.16, (t, v, o) => { play(pick('grab', 3), t, 0.3 * v, o, { rate: Math.pow(2, (here() - 71) / 36) * wob() }); if (t - run.land > 1.5) { climbed(t); play('mar', t + 0.004, 0.2 * v, o, { m: here() }); } }],
    land: [0.09, 2, 0.13, (t, v, o, a) => { if (!(a && a.far)) { climbed(t); run.land = t; } play(pick('land', 3), t, 0.2 * v, o, { rate: wob() }); play('kal', t + 0.004, 0.19 * v, o, { m: here() }); play('mar', t + 0.004, 0.1 * v, o, { m: here() }); }],
    fling: [0.11, 2, 0.16, (t, v, o) => play(pick('fling', 3), t, 0.34 * v * (t - run.twist < 0.7 ? 0.4 : 1), o, { rate: Math.pow(2, (here() - 71) / 40) * wob() })],
    twist: [0.4, 1, 0.05, (t, v, o) => { if (!theirs) run.twist = t; climbed(t); duckMusic(t, 3.5, 0.7); const k = S ? S.key : 0; play(pick('twist', 3), t, 0.74 * v, o, { rate: Math.pow(2, k / 12) }); [0, 2, 4, 5, 7].forEach((i, j) => play('kal', t + 0.52 + j * 0.055, (0.13 + j * 0.015) * v, o, { m: deg(i + 2) })); }],
    gap: [0.3, 1, 0.2, (t, v, o) => play('gap', t, 0.32 * v, o, { rate: wob() })],
    bonk: [0.25, 2, 0.15, (t, v, o) => { slipped(); duckMusic(t, 2.5, 0.25); play('bonk', t, 0.62 * v, o, { rate: wob() }); [7, 9, 8].forEach((i, j) => play('kal', t + 0.2 + j * 0.09, 0.07 * v, o, { m: deg(i) })); }],
    squawk: [0.4, 1, 0.15, (t, v, o) => { slipped(); duckMusic(t, 2.5, 0.4); play(pick('squawk', 3), t, 0.36 * v, o, { rate: wob() }); play('bonk', t + 0.06, 0.24 * v, o); }],
    chomp: [0.3, 1, 0.15, (t, v, o) => { slipped(); duckMusic(t, 2.5, 0.35); play('chomp', t, 0.72 * v, o, { rate: wob() }); }],
    snapwarn: [0.35, 1, 0.12, (t, v, o) => play('snapwarn', t, 0.46 * v, o, { rate: wob() })],
    splash: [0.5, 1, 0.1, (t, v, o) => { slipped(); duckMusic(t, 3.5, 0.7); play('splash', t, 0.42 * v, o, { rate: wob() }); }],
    ui: [0.06, 2, 0.12, (t, v, o) => { play('mar', t, 0.24 * v, o, { m: 74 }); play('mar', t + 0.06, 0.2 * v, o, { m: 79 }); }],
    countdown: [0.12, 2, 0, (t, v, o, a) => { if (a === 0) { FX.go[3](t, v, o); return; } play('mar', t, 0.28 * v, o, { m: 74 }); play('kal', t, 0.13 * v, o, { m: 74 }); play('ch', t, 0.2 * v, o); }],
    go: [0.3, 1, 0, (t, v, o) => { [67, 74, 79, 83].forEach((m, i) => { play('mar', t + i * 0.012, 0.115 * v, o, { m }); play('kal', t + i * 0.012, 0.065 * v, o, { m }); }); play('cl', t, 0.22 * v, o); play('fling1', t, 0.2 * v, o); }],
    win: [1, 1, 0, t => ending(true, t)], lose: [1, 1, 0, t => ending(false, t)],
  };
  function fire(name, a) {
    try {
      const f = Object.prototype.hasOwnProperty.call(FX, name) && FX[name]; if (!f || !C || !G || isMuted || hidden) return;
      if (C.state !== 'running' && !manual) { wake(() => { if (C && C.state === 'running') sound1(name, f, a); }); return; }     // a blocked context must not save sounds up and burst
      sound1(name, f, a);
    } catch (e) { lastErr = e; }
  }
  function sound1(name, f, a) {
    const t = C.currentTime + 0.004, far = !!(a && a.far), key = far ? name + '~' : name, l = last[key] || (last[key] = { t: -9, heat: 0 }), dt = t - l.t; if (dt < f[0]) return;
    prune(); l.heat = l.heat * Math.exp(-dt / 1.6) + 1; l.t = t; const soft = f[2] * Math.min(4, l.heat - 1), tame = 1 / (1 + soft);                                                                    // repeats get quieter and rounder, a rest brings the full sound back
    const mine = voices.filter(v => v.fx === key); if (mine.length >= f[1] * 3) for (const v of mine.slice(0, mine.length - f[1] * 3 + 1)) kill(v, 0.015);
    const n = voices.length; theirs = far; f[3](t, tame * (far ? 0.5 : 1), soft > 0.25 ? (far ? G.farS : G.nearS) : (far ? G.far : G.near), a); for (let i = n; i < voices.length; i++) voices[i].fx = voices[i].fx || key; theirs = false;
  }

  // ===================== 5. page life =====================
  function wake(then) { try { const t0 = Date.now(); if (!C || !C.resume || C.state === 'closed') return; const p = C.resume(); if (p && p.then) p.then(() => { try { if (then && Date.now() - t0 < 180) then(); } catch (e) { /* fine */ } }, () => {}); } catch (e) { /* fine */ } }
  function setOut() { if (G) glideTo(G.out.gain, isMuted || hidden ? 0 : 1, 0.025); }
  function setPause(on, force) { if (paused === !!on && !force) return; paused = !!on; if (!G) return; glideTo(G.pauseLP.frequency, paused ? 650 : 15000, 0.09); glideTo(G.pauseG.gain, paused ? 0.32 : 1, 0.12); glideTo(G.musRev.gain, LEVEL.music * WET * (paused ? 0.15 : 1), 0.12); }
  let listening = false;
  function listen() {                                          // iOS stops the context on calls and tab changes: the next touch brings it back
    if (listening || typeof window === 'undefined' || typeof document === 'undefined') return; listening = true;
    const touch = () => { if (C && S && C.state !== 'running') wake(); }; for (const e of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(e, touch, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => { try { if (S || timer) pump(); if (!document.hidden && S && C.state !== 'running') wake(); } catch (e) { /* fine */ } });
  }
  function init(ctx, dest, o) {
    if (o && 'muted' in o) isMuted = !!o.muted; if (!ctx || (C === ctx && G)) { setOut(); return; }
    if (timer) { clearInterval(timer); timer = null; } C = ctx; G = null; S = null; amb = null; voices = []; manual = !!(o && o.manual); for (const k in last) delete last[k];
    try { G = build(dest || ctx.destination); } catch (e) { lastErr = e; C = null; G = null; return; }
    if (!manual) listen(); setPause(paused, true); if (want) begin(want === 'menu', wantSeed);
  }
  const safe = f => function () { try { return f.apply(null, arguments); } catch (e) { lastErr = e; } };
  const num = (v, old) => { v = +v; return v === v ? clamp(v, 0, 1) : old; };
  const sfx = function (name, a) { fire(name, a); }; for (const k of Object.keys(FX)) Object.defineProperty(sfx, k, { value: a => fire(k, a), enumerable: true });
  window.MUSIC = {
    init: safe(init),
    start: safe(seed => { want = 'play'; wantSeed = (seed | 0) || 1; if (C && G && C.state !== 'closed') { setPause(false); begin(false, wantSeed); } }),
    menu: safe(() => { if (want === 'menu' && S) return; want = 'menu'; if (C && G && C.state !== 'closed') { setPause(false); begin(true, 1); } }),            // the light home-screen version; only ever plays when called
    stop: safe(() => { if (C && G) end(0.12); else want = null; }),
    intensity: safe(v => { spd = num(v, spd); }), danger: safe(v => { dngT = num(v, dngT); }),
    mute: safe(m => { isMuted = !!m; setOut(); }), duck: safe(on => setPause(on)), sfx,
    _tick: safe(pump), _where: () => S ? S.sec + (S.stage + 1) + ':' + S.bar : '', _stats: () => ({ voices: C ? (prune(), voices.length) : 0, timer: !!timer, error: lastErr && String(lastErr.stack || lastErr) }), _raw: n => MK[n]()[0], _names: Object.keys(MK),
  };
  // compute the sounds in small idle steps after the page has loaded, so the first tap finds them ready
  try {
    const todo = Object.keys(MK), later = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(f, 60);
    const work = dl => { try { do { const n = todo.shift(); if (!n) return; sound(n); } while (dl && dl.timeRemaining && dl.timeRemaining() > 12); } catch (e) { /* made on demand instead */ } if (todo.length) later(work); };
    if (document.readyState === 'complete') later(work); else window.addEventListener('load', () => later(work), { once: true });
  } catch (e) { /* made on demand instead */ }
})();
