// Renders a simulated 60 s round of js/music.js offline in headless Chrome (nothing is ever audible) and prints loudness, peaks, bands and per-effect numbers.
//   node scripts/render-audio.mjs OUT_DIR [--file path/to/music.js] [--stress] [--json]
// OUT_DIR gets music.wav, effects.wav, mix.wav, solo.wav (every effect alone, 3 s apart) and menu.wav.
// --stress: no rendering; runs a real (muted) AudioContext through 20 start/stop cycles, no context, suspended, garbage input, and counts nodes and timers.
// Exit code 1 when a target is missed. "Relative" loudness of an effect = its loudest 100 ms (K-weighted) minus the integrated loudness of the music alone.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { launch } from './browser.mjs';
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; }, has = k => argv.includes(k);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = argv[0] && !argv[0].startsWith('--') ? argv[0] : path.join(root, '.claude/audio');
const code = readFileSync(arg('--file', path.join(root, 'js/music.js')), 'utf8'), SR = 44100, LEN = 62, REPEATED = ['thwip', 'grab', 'land', 'fling'];
const NAMES = ['thwip', 'grab', 'land', 'fling', 'twist', 'gap', 'bonk', 'squawk', 'chomp', 'snapwarn', 'splash', 'countdown', 'go', 'ui', 'win', 'lose', 'bug', 'chain', 'fall'];

// ---------- the simulated round ----------
function round() {
  const ev = [], add = (t, n, a) => ev.push([+t.toFixed(3), n, a]); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const busy = t => [8, 17, 26, 35, 44, 52].some(x => t > x - 0.3 && t < x + 1.2) || [13, 31, 47].some(x => t > x - 0.2 && t < x + 1);
  for (let t = 1.5; t < 57; t += 0.46 + r() * 0.14) if (!busy(t)) { add(t, 'thwip'); if (r() < 0.75) add(t + 0.08, 'fling'); else add(t + 0.1, 'grab'); add(t + 0.4, 'land'); }   // you
  for (let t = 2.1; t < 57; t += 1.2 + r() * 0.6) { add(t, 'thwip', { far: true }); add(t + 0.36, 'land', { far: true }); }                                                        // your buddy
  for (const t of [8, 17, 26, 35, 44, 52]) { add(t - 0.25, 'gap'); add(t, 'twist'); add(t + 0.25, 'fling'); add(t + 0.75, 'land'); }
  for (const t of [13, 47]) add(t, 'bonk'); add(31, 'squawk'); add(39.4, 'chomp'); for (let t = 6; t < 56; t += 4.7) add(t, 'snapwarn');
  add(0.1, 'go'); add(58, 'win'); return ev.sort((a, b) => a[0] - b[0]);
}
const intensity = t => Math.min(1, t / 58), danger = t => t < 24 ? 0 : t < 40 ? (t - 24) / 16 * 0.9 : Math.max(0.2, 0.9 - (t - 40) / 14);

// ---------- runs in the page ----------
async function renderInPage({ kind, len, sr, ev, inten, dang, noWin }) {
  let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;             // same humanising every run
  const C = new OfflineAudioContext(2, len * sr, sr), resume = C.resume.bind(C); C.resume = () => Promise.resolve();
  let nodes = 0; for (const k of ['createBufferSource', 'createOscillator', 'createGain', 'createBiquadFilter', 'createStereoPanner']) { const f = C[k].bind(C); C[k] = (...a) => { nodes++; return f(...a); }; }
  const M = window.MUSIC; M.init(C, C.destination, { muted: false, manual: true }); const base = nodes;
  const call = (f, ...a) => { if (M[f]) M[f](...a); };
  if (kind === 'music' || kind === 'mix') M.start(5); if (kind === 'menu') call('menu');
  let i = 0, most = 0; const where = [], step = 0.05;
  const tick = t => { if (inten) { const k = Math.min(inten.length - 1, Math.round(t / step)); call('intensity', inten[k]); call('danger', dang[k]); }
    while (i < ev.length && ev[i][0] <= t + 1e-6) { const [, n, a] = ev[i++]; if (kind === 'music' && n !== 'win') continue; if (n === 'win' && noWin) continue; M.sfx(n, a); if (n === 'win' && kind !== 'solo') M.stop(); }
    M._tick(); if (M._stats && t < 57.5) most = Math.max(most, M._stats().voices); const w = M._where && M._where(); if (w && w !== where.at(-1)?.[1]) where.push([+t.toFixed(2), w]); };
  tick(0); for (let t = step; t < len - 0.01; t += step) { const tt = t; C.suspend(tt).then(() => { try { tick(tt); } finally { resume(); } }); }
  const t0 = performance.now(), b = await C.startRendering(), ms = performance.now() - t0, a = b.getChannelData(0), c = b.getChannelData(1), o = new Int16Array(a.length * 2);
  let peak = 0; for (let k = 0; k < a.length; k++) { peak = Math.max(peak, Math.abs(a[k]), Math.abs(c[k])); o[k * 2] = Math.max(-1, Math.min(1, a[k])) * 32767; o[k * 2 + 1] = Math.max(-1, Math.min(1, c[k])) * 32767; }
  const u = new Uint8Array(o.buffer); let str = ''; for (let k = 0; k < u.length; k += 32768) str += String.fromCharCode.apply(null, u.subarray(k, k + 32768));
  return { pcm: btoa(str), peak, ms, nodes: nodes - base, where, most, err: M._stats && M._stats().error };
}

// ---------- measuring ----------
const db = x => 10 * Math.log10(Math.max(x, 1e-12)), f1 = x => (x >= 0 ? ' ' : '') + x.toFixed(1);
function biquad(x, b0, b1, b2, a1, a2) { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
function kWeight(x) {                                         // ITU-R BS.1770 filters for any sample rate
  let K = Math.tan(Math.PI * 1681.974450955533 / SR), Q = 0.7071752369554196; const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416; let d = 1 + K / Q + K * K;
  x = biquad(x, (Vh + Vb * K / Q + K * K) / d, 2 * (K * K - Vh) / d, (Vh - Vb * K / Q + K * K) / d, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d);
  K = Math.tan(Math.PI * 38.13547087602444 / SR); Q = 0.5003270373238773; d = 1 + K / Q + K * K; return biquad(x, 1, -2, 1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d);
}
const split = pcm => { const i = new Int16Array(Uint8Array.from(Buffer.from(pcm, 'base64')).buffer), n = i.length / 2, L = new Float64Array(n), R = new Float64Array(n); for (let k = 0; k < n; k++) { L[k] = i[k * 2] / 32767; R[k] = i[k * 2 + 1] / 32767; } return [L, R]; };
const power = (ch, a, b) => ch.reduce((s, c) => { let e = 0; for (let i = a; i < b; i++) e += c[i] * c[i]; return s + e / (b - a); }, 0);
function lufs(kch, a = 0, b = kch[0].length) { const w = SR * 0.4 | 0, h = w / 4 | 0, z = []; for (let i = a; i + w <= b; i += h) z.push(power(kch, i, i + w)); const g1 = z.filter(p => -0.691 + db(p) > -70); if (!g1.length) return -99;
  const m = g1.reduce((s, x) => s + x, 0) / g1.length, g2 = g1.filter(p => db(p) > db(m) - 10); return -0.691 + db(g2.reduce((s, x) => s + x, 0) / g2.length); }
function spectrum(x, a, b) {                                  // average power spectrum, 2048-point Hann
  const N = 2048, P = new Float64Array(N / 2), re = new Float64Array(N), im = new Float64Array(N); let n = 0;
  for (let s = a; s + N <= Math.max(b, a + N) && s + N <= x.length; s += N / 2) { for (let i = 0; i < N; i++) { re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } fft(re, im); for (let i = 0; i < N / 2; i++) P[i] += re[i] ** 2 + im[i] ** 2; n++; }
  return P.map(p => p / (n || 1)); }
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
const BANDS = [[20, 120, 'sub'], [120, 400, 'low'], [400, 1200, 'mid'], [1200, 3500, 'high-mid'], [3500, 8000, 'presence'], [8000, 20000, 'air']];
const hz = i => i * SR / 2048, bands = P => { const tot = P.reduce((s, p, i) => s + (hz(i) >= 20 ? p : 0), 0); return Object.fromEntries(BANDS.map(([a, b, n]) => [n, db(P.reduce((s, p, i) => s + (hz(i) >= a && hz(i) < b ? p : 0), 0) / tot)])); };
const centroid = P => { let a = 0, b = 0; P.forEach((p, i) => { if (hz(i) > 40) { a += hz(i) * p; b += p; } }); return b ? a / b : 0; };
const wav = (pcm, f) => { const d = Buffer.from(pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); writeFileSync(f, Buffer.concat([h, d])); };
function track(name, r) { const ch = split(r.pcm), k = ch.map(kWeight), n = ch[0].length, mono = ch[0].map((x, i) => (x + ch[1][i]) / 2), rms = db(power(ch, 0, n) / 2), P = spectrum(mono, 0, n), pk = 2 * db(r.peak) ;
  const thirds = [[4, 20], [20, 40], [40, 57]].map(([a, b]) => b * SR < n ? lufs(k, a * SR, b * SR) : NaN);
  return { name, peak: pk, lufs: lufs(k), crest: pk - rms, thirds, bands: bands(P), centroid: centroid(P), nodes: r.nodes, ms: r.ms, where: r.where, most: r.most }; }
function effect(name, ch, kch, at, bed) {
  const a = Math.max(0, at * SR - 200 | 0), b = Math.min(ch[0].length, a + SR * 2.95 | 0), h = SR * 0.002 | 0, env = []; for (let i = a; i + h < b; i += h) env.push(Math.sqrt(power(ch, i, i + h) / 2));
  let peak = 0; for (const c of ch) for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(c[i])); const top = Math.max(...env); if (top < 1e-4) return null;
  const pi = env.indexOf(top), i90 = env.findIndex(e => e >= top * 0.9), i10 = env.findIndex(e => e >= top * 0.1); let end = pi; env.forEach((e, i) => { if (e > top * 0.0316) end = i; });
  const w = SR * 0.1 | 0; let best = 0; for (let i = a; i + w < b; i += w / 8 | 0) best = Math.max(best, power(kch, i, i + w));
  const mono = ch[0].slice(a, b).map((x, i) => (x + ch[1][a + i]) / 2), P = spectrum(mono, 0, Math.max(2048, (end + 1) * h));
  return { name, peak: 2 * db(peak), dur: (end - i10 + 1) * 2, attack: Math.max(2, (i90 - i10) * 2), centroid: centroid(P), rel: -0.691 + db(best) - bed };
}

// ---------- stress: a real context, still muted by the launch flag ----------
async function stressInPage(src) {
  const res = {}, errs = []; window.addEventListener('error', e => errs.push(e.message)); window.addEventListener('unhandledrejection', e => errs.push('promise ' + (e.reason && e.reason.message)));
  let timers = 0; const si = setInterval, ci = clearInterval; window.setInterval = (...a) => { timers++; return si(...a); }; window.clearInterval = i => { if (i != null) timers--; return ci(i); };
  const go = () => (0, eval)(src), wait = ms => new Promise(r => setTimeout(r, ms)), N = ['thwip', 'grab', 'land', 'fling', 'twist', 'gap', 'bonk', 'squawk', 'chomp', 'snapwarn', 'splash', 'win', 'lose', 'countdown', 'go', 'ui', 'bug', 'chain', 'fall', 'nope', undefined];
  const all = () => { const M = window.MUSIC; for (const n of N) M.sfx(n); M.start(3); M.intensity(NaN); M.intensity(2); M.danger('x'); M.danger(1); M.duck(true); M.duck(false); M.mute(true); M.mute(false); M.menu(); M.stop(); };
  go(); await wait(50); const M = window.MUSIC; all(); M.init(null); all(); M.init({}, {}); all(); res.noContext = 'ok';           // before init, null and broken contexts
  const C = new AudioContext(); let live = 0, made = 0; const cb = C.createBufferSource.bind(C); C.createBufferSource = () => { const s = cb(); made++; live++; s.addEventListener('ended', () => live--); return s; };
  M.init(C, C.destination, { muted: false }); await C.suspend(); all(); M.start(1); await wait(200); await C.resume(); await wait(100); res.suspended = C.state;
  const an = C.createAnalyser(); let maxLive = 0, worst = 0;
  for (let c = 0; c < 20; c++) { M.start(c); M.intensity(c / 19); M.danger(c / 19); for (const x of N) { M.sfx(x); } await wait(180); const t0 = performance.now(); M._tick(); const d = performance.now() - t0; worst = Math.max(worst, d); maxLive = Math.max(maxLive, live); if (c % 3) M.sfx(c % 2 ? 'win' : 'lose'); M.stop(); if (c % 4 === 0) M.menu(); await wait(60); }
  M.stop(); res.maxLive = maxLive; res.sourcesMade = made; res.timersRunning = timers; await wait(4500); res.liveAfter = live; res.timersAfter = timers; res.stats = M._stats && M._stats(); an.disconnect();
  M.start(2); M.intensity(1); M.danger(1); await wait(300); let tot = 0; made = 0; const t1 = performance.now(); while (performance.now() - t1 < 4000) { const t0 = performance.now(); M._tick(); if (Math.random() < 0.3) M.sfx(N[Math.random() * 4 | 0]); tot += performance.now() - t0; await wait(50); }
  res.schedulingMsPerSecond = +(tot / 4).toFixed(2); res.sourcesPerSecond = +(made / 4).toFixed(1); M.stop(); await C.close(); all(); await wait(300); res.closed = 'ok'; res.errors = errs; return res;
}

mkdirSync(out, { recursive: true }); const br = await launch(); let bad = false;
const fresh = async () => { const p = await br.browser.newPage(); await p.goto('about:blank'); p.on('pageerror', e => { console.log('pageerror ' + e); bad = true; }); return p; };
try {
  if (has('--stress')) { const p = await fresh(), r = await p.evaluate(stressInPage, code); console.log(JSON.stringify(r, null, 1)); if (r.errors.length || r.liveAfter > 0 || r.timersAfter > 0) bad = true; }
  else {
    const ev = round(), n = LEN / 0.05 + 1 | 0, inten = Array.from({ length: n }, (_, i) => intensity(i * 0.05)), dang = Array.from({ length: n }, (_, i) => danger(i * 0.05)), R = {};
    const jobs = { music: { len: LEN, ev, inten, dang }, effects: { len: LEN, ev, noWin: true }, mix: { len: LEN, ev, inten, dang }, solo: { len: NAMES.length * 3 + 1, ev: NAMES.map((x, i) => [i * 3 + 0.2, x]) }, menu: { len: 24, ev: [] } };
    for (const [kind, j] of Object.entries(jobs)) { console.error('rendering ' + kind); const p = await fresh(); await p.evaluate(src => { (0, eval)(src); }, code); R[kind] = await p.evaluate(renderInPage, { kind, sr: SR, ...j }); await p.close(); if (R[kind].err) { console.log(kind, R[kind].err); bad = true; } wav(R[kind].pcm, path.join(out, kind + '.wav')); }
    const T = ['music', 'effects', 'mix', 'menu'].map(k => track(k, R[k])), bed = T[0].lufs, ch = split(R.solo.pcm), kch = ch.map(kWeight), E = NAMES.map((x, i) => effect(x, ch, kch, i * 3 + 0.2, bed)).map((e, i) => e || { name: NAMES[i], silent: true });
    if (has('--json')) writeFileSync(path.join(out, 'report.json'), JSON.stringify({ T, E }, null, 1));
    console.log('track     peak dBFS  LUFS   crest  centroid  | 4-20s 20-40s 40-57s | ' + BANDS.map(b => b[2].padStart(8)).join(' ') + ' | nodes  render ms  most voices');
    for (const t of T) console.log(t.name.padEnd(9), f1(t.peak).padStart(7), f1(t.lufs).padStart(8), f1(t.crest).padStart(6), String(Math.round(t.centroid)).padStart(8), '  |', t.thirds.map(f1).join('  '), '|', BANDS.map(b => f1(t.bands[b[2]]).padStart(8)).join(' '), '|', t.nodes, Math.round(t.ms), t.most || '');
    console.log('\nsections', T[0].where.filter(([, w], i, a) => !i || w.split(':')[0] !== a[i - 1][1].split(':')[0]).map(([t, w]) => `${t}s ${w}`).join(', '));
    console.log('\neffect     peak dBFS  duration ms  attack ms  centroid Hz  vs music dB');
    for (const e of E) console.log(e.silent ? e.name.padEnd(10) + '  (silent)' : `${e.name.padEnd(10)} ${f1(e.peak).padStart(7)} ${String(e.dur).padStart(12)} ${String(e.attack).padStart(9)} ${String(Math.round(e.centroid)).padStart(11)} ${f1(e.rel).padStart(12)}`);
    const mix = T[2], fail = []; if (mix.lufs < -16 || mix.lufs > -14) fail.push('mix loudness ' + mix.lufs.toFixed(1)); for (const t of T) if (t.peak > -1) fail.push(`${t.name} peak ${t.peak.toFixed(2)}`);
    for (const e of E) { if (e.silent) fail.push(e.name + ' silent'); else if (REPEATED.includes(e.name)) { if (e.rel < 0 || e.rel > 4) fail.push(`${e.name} ${e.rel.toFixed(1)} dB vs music`); if (e.centroid > 2000) fail.push(`${e.name} centroid ${Math.round(e.centroid)}`); } else if (e.centroid > 2500) fail.push(`${e.name} centroid ${Math.round(e.centroid)}`); }
    console.log('\n' + (fail.length ? 'MISSED: ' + fail.join('; ') : 'all targets met')); if (fail.length) bad = true;
  }
} finally { await br.close(); }
process.exit(bad ? 1 : 0);
