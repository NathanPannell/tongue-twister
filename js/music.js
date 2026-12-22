// MUSIC asset for Tongue Twister: playful jungle chase. G major, bouncy calypso groove:
// pluck + marimba hook, marimba ostinato, kalimba, warm round bass, bongos/shaker/woodblock/clap, soft pad.
// Arranged song (intro, A, A2, B, B2, breakdown, bridge C, A3, B3, turnaround -> loops to A), ~2.6 min,
// layers and tempo build with intensity(0..1) (height climbed). Jungle ambience bed. Cartoon sfx.
// Plain script. Global MUSIC: init(ctx, dest, {muted}) start(seed) stop() intensity(0..1) mute(bool) sfx.<name>()
(function(){
  let C = null, out = null, master = null, mus = null, sfxG = null, amb = null, revIn = null, dlyIn = null, duckG = null, lvlG = null;
  let isMuted = false, playing = false, timer = null, sess = null, spd = 0, seed = 1, nextT = 0, manual = false, gMute = null;
  let ambOn = false, ambNext = 0, ambNodes = [], lastPlay = {}, cdEnd = -9;
  let cur = { fi: 0, bar: 0, st: 0 }, song = null;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const now = () => C ? C.currentTime : 0;
  const R = Math.random;
  const vary = () => 1; // per-play pitch variation now comes from sfxPV (detune on every sfx oscillator and noise filter)
  let sfxPV = 0, sfxA = 0; // while an sfx is being built: pitch factor (0 = off) and minimum attack

  // ---------- bus ----------
  function impulse(sec, decay){
    const n = Math.floor(C.sampleRate * sec), b = C.createBuffer(2, n, C.sampleRate);
    for(let ch = 0; ch < 2; ch++){ const d = b.getChannelData(ch); let lp = 0; for(let i = 0; i < n; i++){ const k = i / n; lp += ((R() * 2 - 1) - lp) * (0.9 - 0.75 * k); d[i] = lp * Math.pow(1 - k, decay); } }
    return b;
  }
  let noiseBuf = null;
  function noise(){ if(!noiseBuf){ const n = C.sampleRate * 2; noiseBuf = C.createBuffer(1, n, C.sampleRate); const d = noiseBuf.getChannelData(0); for(let i = 0; i < n; i++) d[i] = R() * 2 - 1; } return noiseBuf; }
  function build(dest){
    master = C.createGain(); master.gain.value = isMuted ? 0 : 0.85;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 2.5; comp.knee.value = 8; comp.attack.value = 0.005; comp.release.value = 0.2;
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    const tone = C.createBiquadFilter(); tone.type = 'highshelf'; tone.frequency.value = 6000; tone.gain.value = -3; // keep it soft, never harsh
    comp.connect(tone); tone.connect(lim); lim.connect(master); master.connect(dest);
    out = comp;
    mus = C.createGain(); mus.gain.value = 0.34; lvlG = C.createGain(); lvlG.gain.value = 0.72; duckG = C.createGain(); mus.connect(lvlG); lvlG.connect(duckG); duckG.connect(out);
    sfxG = C.createGain(); sfxG.gain.value = 0.34; const sfxLP = C.createBiquadFilter(); sfxLP.type = 'lowpass'; sfxLP.frequency.value = 4200; sfxLP.Q.value = 0.5; sfxG.connect(sfxLP); sfxLP.connect(out); // sfx sit ~8 dB under, no harsh top
    amb = C.createGain(); amb.gain.value = 0; amb.connect(out);
    const rev = C.createConvolver(); rev.buffer = impulse(2.0, 2.6); revIn = C.createBiquadFilter(); revIn.type = 'highpass'; revIn.frequency.value = 260;
    const revOut = C.createGain(); revOut.gain.value = 0.45; revIn.connect(rev); rev.connect(revOut); revOut.connect(out);
    const dly = C.createDelay(1); dly.delayTime.value = 0.42; dlyIn = C.createGain();
    const fb = C.createGain(); fb.gain.value = 0.3; const dlp = C.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    dlyIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); const dOut = C.createGain(); dOut.gain.value = 0.3; dlp.connect(dOut); dOut.connect(out);
  }
  function send(node, r, d){ if(r){ const g = C.createGain(); g.gain.value = r; node.connect(g); g.connect(revIn); } if(d){ const g = C.createGain(); g.gain.value = d; node.connect(g); g.connect(dlyIn); } }
  function env(g, t, a, peak, dec, sus){ if(sfxA && a < sfxA) a = sfxA; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + dec); }
  function stopAt(nodes, t){ for(const n of nodes) try { n.stop(t); } catch(e){} }
  function pan(dst, p){ if(!p || !C.createStereoPanner) return dst; const s = C.createStereoPanner(); s.pan.value = p; s.connect(dst); return s; }

  // ---------- voices ----------
  function osc(type, f, t){ const o = C.createOscillator(); if(sfxPV && type === 'sawtooth') type = 'triangle'; o.type = type; o.frequency.setValueAtTime(f, t); if(sfxPV && f > 30) o.detune.value = 1200 * Math.log2(sfxPV); o.start(t); return o; }
  function blip(dst, t, f0, f1, dur, vol, type, r, d){
    const o = osc(type || 'sine', f0, t), g = C.createGain();
    if(f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, 0.004, vol, dur); o.connect(g); g.connect(dst); send(g, r, d); stopAt([o], t + dur + 0.05); return g;
  }
  function nz(dst, t, dur, ft, f0, vol, f1, q, r, a){
    if(sfxPV){ f0 *= sfxPV; if(f1) f1 *= sfxPV; }
    const s = C.createBufferSource(); s.buffer = noise(); const fl = C.createBiquadFilter(); fl.type = ft; fl.frequency.setValueAtTime(f0, t); fl.Q.value = q || 1;
    if(f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = C.createGain(); env(g, t, a || 0.003, vol, dur); s.connect(fl); fl.connect(g); g.connect(dst); send(g, r); s.start(t, R() * 1.5); s.stop(t + dur + 0.05); return g;
  }
  // FM mallet: marimba (ratio 4) / kalimba (ratio ~6.8, longer) / bell (ratio 3.5)
  function mallet(dst, t, m, vol, dec, ratio, r, d, idx){
    const f = mtof(m), c = osc('sine', f, t), mo = osc('sine', f * (ratio || 4), t), mg = C.createGain(), g = C.createGain();
    mg.gain.setValueAtTime(f * (idx || 1.6), t); mg.gain.exponentialRampToValueAtTime(f * 0.02, t + 0.09); mo.connect(mg); mg.connect(c.frequency);
    env(g, t, 0.002, vol, dec); c.connect(g); g.connect(dst); send(g, r, d); stopAt([c, mo], t + dec + 0.05);
  }
  function kalimba(dst, t, m, vol, r, d){ mallet(dst, t, m, vol, 0.9, 6.8, r, d, 0.9); blip(dst, t, mtof(m) * 2, 0, 0.12, vol * 0.18, 'sine'); }
  // plucked string (nylon / harp-ish): saw + triangle through a fast closing lowpass
  function pluck(dst, t, m, dur, vol, bright){
    const f = mtof(m), a = osc('sawtooth', f, t), b = osc('triangle', f * 1.003, t), lp = C.createBiquadFilter(), g = C.createGain(), ag = C.createGain();
    ag.gain.value = 0.4; a.connect(ag); ag.connect(lp); b.connect(lp);
    lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(Math.min(9000, f * (bright || 6)), t); lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.2), t + 0.25);
    const dec = Math.max(0.25, Math.min(0.9, dur + 0.15));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    lp.connect(g); g.connect(dst); send(g, 0.3, 0.22); stopAt([a, b], t + dec + 0.05);
  }
  function pad(dst, t, notes, dur, vol, cut){
    vol *= 0.5; const g = C.createGain(), lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(cut * 0.6, t); lp.frequency.linearRampToValueAtTime(cut, t + dur * 0.5); lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.4); g.gain.setValueAtTime(vol, t + Math.max(0.45, dur - 0.25)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.35);
    const os = [];
    for(const m of notes) for(const dt of [-6, 6]){ const o = osc('sawtooth', mtof(m), t); o.detune.value = dt; o.connect(lp); os.push(o); }
    lp.connect(g); g.connect(dst); send(g, 0.6); stopAt(os, t + dur + 0.45);
  }
  // warm round bass: triangle + sine sub, short filtered pluck (phones hear the triangle's harmonics)
  function bass(dst, t, m, dur, vol){
    const f = mtof(m), o = osc('triangle', f, t), s = osc('sine', f, t), h = osc('sawtooth', f, t), lp = C.createBiquadFilter(), g = C.createGain(), hg = C.createGain();
    lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(280, t + 0.15);
    hg.gain.value = 0.35; h.connect(hg); hg.connect(lp); o.connect(lp); lp.connect(g); s.connect(g);
    vol *= 0.4; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.setTargetAtTime(vol * 0.55, t + 0.04, 0.12); g.gain.setTargetAtTime(0.0001, t + dur, 0.05);
    g.connect(dst); stopAt([o, s, h], t + dur + 0.35);
  }
  // soft brass-ish horn for the win fanfare and the sad trombone
  function horn(dst, t, m, dur, vol, wah){
    const f = mtof(m), a = osc('sawtooth', f, t), b = osc('sawtooth', f, t), v = osc('sine', 5.5, t), vg = C.createGain(), lp = C.createBiquadFilter(), g = C.createGain();
    b.detune.value = 8; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.8); v.connect(vg); vg.connect(a.frequency); vg.connect(b.frequency);
    lp.type = 'lowpass'; lp.Q.value = wah ? 6 : 1.5;
    if(wah){ lp.frequency.setValueAtTime(350, t); lp.frequency.linearRampToValueAtTime(1500, t + dur * 0.35); lp.frequency.linearRampToValueAtTime(400, t + dur); }
    else { lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(2600, t + 0.06); lp.frequency.exponentialRampToValueAtTime(1300, t + dur); }
    a.connect(lp); b.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.05, dur - 0.06)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    g.connect(dst); send(g, 0.35); stopAt([a, b, v], t + dur + 0.1);
  }
  // ---------- hand percussion ----------
  function kick(dst, t, v){ const o = osc('sine', 125, t), g = C.createGain(); o.frequency.exponentialRampToValueAtTime(48, t + 0.1); env(g, t, 0.003, v, 0.26); o.connect(g); g.connect(dst); stopAt([o], t + 0.32); }
  function clap(dst, t, v){ for(let i = 0; i < 3; i++) nz(dst, t + i * 0.011, i === 2 ? 0.13 : 0.02, 'bandpass', 1300, v * (i === 2 ? 1 : 0.7), 0, 1.1, i === 2 ? 0.3 : 0); }
  function shaker(dst, t, v){ nz(pan(dst, 0.25), t, 0.055, 'bandpass', 6200, v, 0, 1.2, 0, 0.018); }
  function tamb(dst, t, v){ nz(pan(dst, -0.3), t, 0.09, 'bandpass', 7800, v, 0, 2, 0.1, 0.002); }
  function wood(dst, t, v, hi){ const f = hi ? 1180 : 880; blip(pan(dst, -0.2), t, f, f * 0.96, 0.05, v, 'sine', 0.2); blip(dst, t, f * 2.7, 0, 0.012, v * 0.3, 'sine'); }
  function bongo(dst, t, v, kind){ // l low open, h high open, s slap, m muted
    const p = pan(dst, kind === 'l' ? 0.35 : -0.2);
    if(kind === 's'){ blip(p, t, 620, 480, 0.05, v * 0.7, 'sine', 0.15); nz(p, t, 0.04, 'bandpass', 2400, v * 0.5, 0, 1.4, 0.15); return; }
    const f = kind === 'l' ? 330 : kind === 'm' ? 520 : 470, o = osc('sine', f * 1.4, t), g = C.createGain();
    o.frequency.exponentialRampToValueAtTime(f, t + 0.018); env(g, t, 0.002, v, kind === 'm' ? 0.05 : kind === 'l' ? 0.18 : 0.13); o.connect(g); g.connect(p); send(g, 0.12); stopAt([o], t + 0.25);
    nz(p, t, 0.012, 'bandpass', 2200, v * 0.25, 0, 1);
  }
  function swell(dst, t, dur, v){ nz(dst, t, dur, 'bandpass', 600, v, 5000, 0.9, 0.5, dur * 0.95); }
  function duck(t, amt, hold){ if(!duckG) return; const g = duckG.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1 - amt, t + 0.012); g.setTargetAtTime(1, t + (hold || 0.05), 0.15); }

  // ---------- the song (G major) ----------
  const KEY = 55; // G3
  const CH = { I: [0, 4, 7], ii: [2, 5, 9], iii: [4, 7, 11], IV: [5, 9, 12], V: [7, 11, 14], vi: [9, 12, 16], V7: [7, 11, 14, 17] };
  const _ = 'h', o = null; // hold, rest. Melody: 8 eighths per bar, semitones above G4
  const HA = [ // the hook (A)
    [7, _, 4, 7, 9, _, 7, _], [4, _, 2, 4, 5, 4, 2, _], [5, _, 2, 5, 7, _, 5, _], [4, 2, _, 0, 2, _, _, o],
    [7, _, 4, 7, 9, _, 12, _], [11, _, 9, 7, 4, _, 7, _], [9, _, 7, 5, 7, _, 9, _], [7, _, _, _, o, o, o, o]];
  const HA2 = HA.slice(0, 7).concat([[4, _, 2, _, 0, _, _, o]]);
  const HB = [ // chorus: higher, longer notes
    [12, _, 14, 12, 9, _, 12, _], [11, _, 12, _, 14, _, _, o], [16, _, 14, 12, 11, _, 9, _], [9, _, _, _, o, 7, 9, 12],
    [12, _, 14, 12, 9, _, 12, _], [11, _, 12, 14, 16, _, 19, _], [16, _, _, 14, 12, _, _, _], [o, o, o, o, 7, _, 9, _]];
  const HC = [ // bridge: climbing sequence
    [14, _, o, 14, 17, _, 14, _], [19, _, 16, _, 14, _, _, o], [16, _, o, 16, 19, _, 16, _], [16, _, 14, _, 12, _, _, o],
    [14, _, o, 14, 17, _, 14, _], [19, _, 16, _, 21, _, _, o], [17, _, 16, _, 14, _, 12, _], [14, _, _, _, _, _, o, o]];
  const SECT = {
    intro: { k: 'intro', ch: ['I', 'V'] },
    A:  { k: 'A', ch: ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V'], mel: HA },
    A2: { k: 'A', ch: ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V7'], mel: HA2, kal: 1 },
    B:  { k: 'B', ch: ['IV', 'V', 'iii', 'vi', 'IV', 'V', 'I', 'I'], mel: HB },
    B2: { k: 'B', ch: ['IV', 'V', 'iii', 'vi', 'IV', 'V', 'I', 'V'], mel: HB, kal: 1 },
    brk: { k: 'brk', ch: ['vi', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'], kmel: HA },
    C:  { k: 'C', ch: ['ii', 'V', 'iii', 'vi', 'ii', 'V', 'IV', 'V'], mel: HC },
    A3: { k: 'A', ch: ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V7'], mel: HA2, kal: 1, ride: 1 },
    B3: { k: 'B', ch: ['IV', 'V', 'iii', 'vi', 'IV', 'V', 'I', 'I'], mel: HB, big: 1, kal: 1 },
    turn: { k: 'turn', ch: ['IV', 'V', 'IV', 'V7'] },
  };
  const FORM = ['intro', 'A', 'A2', 'B', 'B2', 'brk', 'C', 'A3', 'B3', 'turn'], LOOP = 1;
  const MAR = ['0..2..1.3..2.1.2', '0.2..1.23..1.2.1', '3..1..2.0..2.31.'];   // marimba ostinato (chord-tone index per 16th)
  const BON = ['..s.h.hl..s.h.ll', 'm.s.h..lm.s.hh.l', '..s.hhl...s.h.l.'];   // bongos
  const BAS = { A: 'R..R..5.R..O.5.a', B: 'R..R..5.R.O..5Ra', C: 'R..5..O.R..5.O.a', turn: 'R.R.R.R.R.R.R.RR', brk: 'R.....R.5...3.5a' };
  function makeSong(){ const r = ((seed * 2654435761) >>> 0) % 9; return { mar: MAR[r % 3], mar2: MAR[(r + 1) % 3], con: BON[(r / 3 | 0) % 3] }; }
  // intensity bands: <0.35 light, <0.6 groove, <0.85 busy, >=0.85 full band (near the top / last seconds)
  function level(){ return spd < 0.35 ? 0 : spd < 0.6 ? 1 : spd < 0.85 ? 2 : 3; }
  function bpm(){ return 106 + spd * 18; }
  function melNote(mel, bar, i){ // -> [semitone, length in eighths] or null
    const b = mel[bar % mel.length], n = b[i]; if(n === null || n === _) return null;
    let len = 1; while(i + len < 8 && b[i + len] === _) len++; return [n, len];
  }

  function followGameMute(){ // the game keeps a global `muted`; follow it so the mute button always works
    try { if(typeof muted === 'boolean' && muted !== gMute){ gMute = muted; setMuted(muted); } } catch(e){} // eslint-disable-line no-undef
  }
  function setMuted(m){ isMuted = !!m; if(master && C){ master.gain.cancelScheduledValues(now()); master.gain.setTargetAtTime(isMuted ? 0 : 0.85, now(), 0.03); } }
  function pump(){
    if(!C) return;
    if(!manual) followGameMute();
    if(lvlG){ lvlG.gain.setTargetAtTime(0.72 + 0.28 * spd, C.currentTime, 0.4); }
    if(playing && sess){ const ahead = C.currentTime + 0.25; if(nextT < C.currentTime - 0.5) nextT = C.currentTime + 0.05; while(nextT < ahead){ const sd = 60 / bpm() / 4; schedStep(nextT, sd); nextT += sd; advance(); } }
    if(ambOn && C.currentTime >= ambNext){ ambNext = C.currentTime + 0.25; ambTick(); }
  }
  function secLen(S){ return S.k === 'brk' && level() >= 2 ? 4 : S.ch.length; } // short breakdown when it's busy
  function advance(){ cur.st++; if(cur.st >= 16){ cur.st = 0; cur.bar++; if(cur.bar >= secLen(SECT[FORM[cur.fi]])){ cur.bar = 0; cur.fi++; if(cur.fi >= FORM.length) cur.fi = LOOP; } } }
  function schedStep(t0, sd){
    const d = sess, S = SECT[FORM[cur.fi]], k = S.k, bi = cur.bar, st = cur.st, nb = secLen(S);
    const ch = CH[S.ch[bi]], L = level(), big = S.big || L >= 3, last = bi === nb - 1;
    const t = t0 + (st % 2 ? sd * 0.16 : 0); // bouncy 16th swing
    const beat = sd * 4;
    const nextS = SECT[FORM[cur.fi + 1 < FORM.length ? cur.fi + 1 : LOOP]], nextCh = CH[last ? nextS.ch[0] : S.ch[bi + 1]];
    const tones = ch.slice(0, 3).map(n => KEY + 12 + n).concat([KEY + 24 + ch[0]]);
    // pad
    if(st === 0 && (k === 'intro' || k === 'brk' || k === 'C' || L >= 2)) pad(d, t, ch.slice(0, 3).map(n => KEY + 12 + n), beat * 4, k === 'brk' ? 0.05 : 0.03, k === 'brk' ? 1100 : 1400 + spd * 700);
    // bass
    if(k !== 'intro' || last){
      const pat = k === 'intro' ? '........R..R.R.a' : L === 0 && k === 'A' ? 'R.....5.R.....5.' : BAS[k] || BAS.A, c = pat[st];
      if(c !== '.'){
        let m = KEY - 12 + ch[0];
        if(c === '5') m += 7; else if(c === 'O') m += 12; else if(c === '3') m += ch[1] - ch[0]; else if(c === 'a') m = KEY - 12 + nextCh[0] + (R() < 0.5 ? -1 : 2);
        bass(d, t, m, c === 'a' ? sd * 0.8 : k === 'brk' ? sd * 3.5 : sd * 1.6, k === 'B' ? 0.42 : 0.38);
      }
    }
    // marimba ostinato
    if(k !== 'intro' && k !== 'brk'){
      const c = (k === 'B' || k === 'C' ? song.mar2 : song.mar)[st];
      if(c !== '.' && (L > 0 || st % 2 === 0)) mallet(pan(d, -0.25), t, tones[+c], (st % 4 === 0 ? 0.085 : 0.062) * (L ? 1 : 0.8), 0.32, 4, 0.18, 0.1);
    }
    // kalimba: intro arps, countermelody in A2/A3/B, the hook softly in the breakdown
    if(k === 'intro' || k === 'turn' || S.kal){
      if(st % 4 === 2 || (k === 'intro' && st % 2 === 0)) kalimba(pan(d, 0.35), t, tones[(st / 2 + bi) % 4] + 12, k === 'intro' ? 0.1 : 0.045, 0.3, 0.2);
    }
    if(S.kmel && st % 2 === 0){ const n = melNote(S.kmel, bi, st / 2); if(n) kalimba(pan(d, 0.2), t, KEY + 24 + n[0], 0.085, 0.4, 0.3); }
    // lead: plucked hook, doubled by marimba an octave up as it builds
    if(S.mel && st % 2 === 0){
      const n = melNote(S.mel, bi, st / 2);
      if(n){
        const m = KEY + 12 + n[0], dur = n[1] * sd * 2 * 0.92;
        pluck(pan(d, 0.1), t, m, dur, (big ? 0.17 : 0.15) * (L ? 1 : 0.85), 5 + spd * 3);
        if(L >= 2 || S.big) mallet(pan(d, -0.1), t, m + 12, big ? 0.06 : 0.045, 0.35, 4, 0.2);
        if(k === 'B' && big) pluck(pan(d, -0.3), t + 0.006, m - 5 + (n[0] % 12 === 4 || n[0] % 12 === 11 ? 1 : 0), dur, 0.06, 4);
      }
    }
    // ---- drums ----
    const intro = k === 'intro', brk = k === 'brk', fill = last && st >= 8 && !intro;
    let kp = '................';
    if(intro) kp = last ? 'x.......x.......' : '................';
    else if(brk) kp = bi >= nb - 2 ? 'x.......x.x.x.x.' : bi % 2 ? '........x.......' : 'x...............';
    else if(k === 'turn') kp = 'x...x...x...x...';
    else if(L >= 3 || (k === 'B' && L >= 2)) kp = 'x...x...x...x...';
    else kp = L >= 1 || k === 'B' ? 'x.....x.x.......' : 'x.......x.......';
    if(kp[st] === 'x') kick(d, t, L ? 0.45 : 0.36);
    if(!intro && !brk && (k === 'B' || k === 'turn' || L >= 2) && L >= 1 && (st === 4 || st === 12)) clap(d, t, 0.2);
    if(!(brk && bi < 1)) shaker(d, t, (st % 4 === 2 ? 0.07 : st % 2 ? 0.035 : 0.05) * (intro ? 0.8 : 1) * (0.7 + spd * 0.6));
    if(!intro && !brk && (L >= 1 || S.ride) && 'x..x..x...x.x...'[st] === 'x') wood(d, t, 0.09, st === 0);
    if(!intro && (L >= 2 || (S.ride && L >= 1)) && !brk && st % 4 === 2) tamb(d, t, 0.045);
    if(L >= 3 && !brk && !intro && st % 2 === 1) tamb(d, t, 0.02);
    if(fill && (L >= 1 || st >= 12)){ const f = 'hhlhlsll'[st - 8]; bongo(d, t, 0.2, f); if(st % 2 === 0 && k !== 'brk' && L >= 2) bongo(d, t + sd * 0.5, 0.12, 'h'); }
    else { const c = (brk ? 'l..h..l.s....hl.' : song.con)[st]; if(c !== '.' && (L > 0 || brk || c !== 'm')) bongo(d, t, L ? 0.17 : 0.13, c); }
    if(L >= 2 && !intro && !brk && st % 8 === 7) bongo(d, t, 0.1, 'm');
    // risers into choruses / section downbeat sparkle
    if(st === 0 && last && (nextS.k === 'B') && S.k !== 'B') swell(d, t, beat * 4 * 0.98, 0.05);
    if(st === 0 && bi === 0 && (k === 'B' || k === 'C')) nz(d, t, 1.4, 'highpass', 5000, 0.03, 0, 0.5, 0.5);
  }

  // ---------- jungle ambience ----------
  function startAmb(){
    if(ambOn || !C) return; ambOn = true; ambNext = 0;
    const t = now();
    const s = C.createBufferSource(); s.buffer = noise(); s.loop = true;   // soft insect hum
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4800; bp.Q.value = 5;
    const g = C.createGain(); g.gain.value = 0.014; const lfo = osc('sine', 0.09, t), lg = C.createGain(); lg.gain.value = 0.011; lfo.connect(lg); lg.connect(g.gain);
    const am = osc('sine', 38, t), ag = C.createGain(), ga = C.createGain(); ga.gain.value = 0.6; ag.gain.value = 0.4; am.connect(ag); ag.connect(ga.gain);
    s.connect(bp); bp.connect(ga); ga.connect(g); g.connect(amb); s.start(t);
    const s2 = C.createBufferSource(); s2.buffer = noise(); s2.loop = true; const lp2 = C.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 700; const g2 = C.createGain(); g2.gain.value = 0.018;
    s2.connect(lp2); lp2.connect(g2); g2.connect(amb); s2.start(t, 0.7);
    ambNodes = [s, s2, lfo, am];
    amb.gain.cancelScheduledValues(t); amb.gain.setTargetAtTime(1, t, 0.5);
  }
  function ambTick(){
    const t = C.currentTime + 0.05;
    if(R() < 0.05){ // songbird trill
      const f = 2600 + R() * 1400, n = 4 + (R() * 6 | 0), p = pan(amb, R() * 1.6 - 0.8);
      for(let i = 0; i < n; i++) blip(p, t + i * 0.06, f * (1 + 0.08 * Math.sin(i)), f * 0.8, 0.045, 0.011, 'sine', 0.5);
    }
    if(R() < 0.03){ // two-note whistle call
      const f = mtof(86 + [0, 2, 4, 7][R() * 4 | 0]), p = pan(amb, R() * 1.6 - 0.8);
      blip(p, t, f, f * 1.02, 0.18, 0.012, 'sine', 0.7); blip(p, t + 0.24, f * 1.26, f * 1.18, 0.22, 0.01, 'sine', 0.7);
    }
    if(R() < 0.012){ const p = pan(amb, R() * 1.4 - 0.7); for(let i = 0; i < 3; i++) blip(p, t + i * 0.32, 520, 460, 0.22, 0.011, 'sine', 0.8); } // distant hoo
    if(R() < 0.02) nz(pan(amb, R() * 1.6 - 0.8), t, 0.6, 'bandpass', 2500, 0.011, 1200, 0.7, 0.2, 0.2); // leaf rustle
  }
  function stopAmb(){ ambOn = false; const n = ambNodes; ambNodes = []; if(amb){ amb.gain.cancelScheduledValues(now()); amb.gain.setTargetAtTime(0, now(), 0.3); } setTimeout(() => stopAt(n, 0), 1500); }

  // ---------- sfx ----------
  // comic death sting: three descending marimba notes "da-da-dum" (in key)
  function sting(t, v){ [79, 74, 67].forEach((m, i) => mallet(sfxG, t + i * 0.12, m, (i === 2 ? 0.2 : 0.15) * (v || 1), i === 2 ? 0.6 : 0.25, 4, 0.3, 0, 1.4)); blip(sfxG, t + 0.24, mtof(43), mtof(41), 0.35, 0.12, 'triangle'); }
  function beep(t, m, vol, len){ mallet(sfxG, t, m, vol, len || 0.35, 3.5, 0.25, 0, 2); blip(sfxG, t, mtof(m) * 2, 0, 0.08, vol * 0.2, 'sine'); }
  const SFX = {
    thwip(t){ const p = vary(0.07); duck(t, 0.12, 0.04); // springy rubber-band tongue shot
      blip(sfxG, t, 190 * p, 1250 * p, 0.085, 0.3, 'triangle', 0.08);
      const o2 = osc('sine', 620 * p, t + 0.06), w = osc('sine', 34, t + 0.06), wg = C.createGain(), g = C.createGain(); wg.gain.setValueAtTime(110 * p, t + 0.06); wg.gain.exponentialRampToValueAtTime(4, t + 0.24); w.connect(wg); wg.connect(o2.frequency);
      env(g, t + 0.06, 0.004, 0.12, 0.17); o2.connect(g); g.connect(sfxG); stopAt([o2, w], t + 0.28);
      nz(sfxG, t, 0.07, 'bandpass', 1300 * p, 0.14, 4200, 2.5); },
    grab(t){ const p = vary(0.08); duck(t, 0.12, 0.04); // wet sticky squish
      nz(sfxG, t, 0.09, 'lowpass', 2400 * p, 0.3, 380, 1.5);
      blip(sfxG, t, 340 * p, 150 * p, 0.075, 0.32, 'sine');
      blip(sfxG, t + 0.035, 480 * p, 900 * p, 0.04, 0.09, 'sine'); // little bubble pop
      nz(sfxG, t + 0.02, 0.05, 'bandpass', 900 * p, 0.12, 2000, 4); },
    fling(t){ const p = vary(0.06), v = 0.85 + spd * 0.25; duck(t, 0.35, 0.25); // SIGNATURE slingshot: rubber-band "thwang" + wind that trails off
      // stretch creak (short rising tension), then the release: low twang that drops in pitch and snaps
      blip(sfxG, t, 140 * p, 260 * p, 0.05, 0.12 * v, 'triangle');
      const tt = t + 0.04, a = osc('sawtooth', 210 * p, tt), b = osc('triangle', 105 * p, tt), w = osc('sine', 22, tt), wg = C.createGain(), lp = C.createBiquadFilter(), g = C.createGain();
      a.frequency.exponentialRampToValueAtTime(95 * p, tt + 0.22); b.frequency.exponentialRampToValueAtTime(48 * p, tt + 0.22);
      wg.gain.setValueAtTime(40 * p, tt); wg.gain.exponentialRampToValueAtTime(2, tt + 0.3); w.connect(wg); wg.connect(a.frequency); // the wobble of the band
      lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(2600, tt); lp.frequency.exponentialRampToValueAtTime(320, tt + 0.28);
      a.connect(lp); b.connect(lp); lp.connect(g); env(g, tt, 0.003, 0.42 * v, 0.3); g.connect(sfxG); send(g, 0.15); stopAt([a, b, w], tt + 0.36);
      blip(sfxG, tt, 120 * p, 45, 0.16, 0.45 * v, 'sine');                                   // weight: body thump
      nz(sfxG, tt, 0.025, 'highpass', 3200, 0.35 * v);                                        // snap
      // wind whoosh: rises as it launches, then trails off long
      nz(sfxG, tt + 0.02, 0.75, 'bandpass', 500 * p, 0.5 * v, 2200 * p, 1.2, 0.25, 0.12);
      nz(sfxG, tt + 0.08, 0.6, 'bandpass', 1400 * p, 0.18 * v, 600, 2, 0.2, 0.1); },
    chain(t, n){ duck(t, 0.3, 0.3); // rising chime, climbs with the chain count
      const k = Math.max(0, Math.min(6, ((+n || 1) - 1) | 0)), sc = [0, 2, 4, 7, 9, 12, 14, 16, 19], b = 79;
      for(let i = 0; i < 3; i++){ const m = b + sc[k + i]; mallet(sfxG, t + i * 0.07, m, 0.28, 0.5, 3.5, 0.35, 0.15, 2); blip(sfxG, t + i * 0.07, mtof(m) * 2, 0, 0.1, 0.05, 'sine'); }
      nz(sfxG, t + 0.14, 0.4, 'highpass', 6500, 0.04, 0, 0.7, 0.5); },
    bug(t){ const p = vary(0.08); duck(t, 0.25, 0.12); // crunch + cartoon gulp
      nz(sfxG, t, 0.025, 'highpass', 3000, 0.35); nz(sfxG, t + 0.04, 0.03, 'highpass', 2600, 0.28); nz(sfxG, t + 0.075, 0.025, 'bandpass', 2000, 0.2, 0, 2);
      const tt = t + 0.12, o2 = osc('sine', 420 * p, tt), lp = C.createBiquadFilter(), g = C.createGain(); o2.frequency.exponentialRampToValueAtTime(140 * p, tt + 0.13);
      lp.type = 'lowpass'; lp.frequency.value = 900; env(g, tt, 0.01, 0.5, 0.15); o2.connect(lp); lp.connect(g); g.connect(sfxG); stopAt([o2], tt + 0.2);
      blip(sfxG, tt + 0.13, 700 * p, 1300 * p, 0.05, 0.08, 'sine'); },             // tiny satisfied "pip"
    squawk(t){ duck(t, 0.5, 0.6); // bird squawk: "KRAAK-kraak" through a beak formant
      for(let i = 0; i < 2; i++){ const tt = t + i * 0.2, f = i ? 560 : 680, o2 = osc('sawtooth', f, tt), v2 = osc('sine', 38, tt), vg = C.createGain(), bp = C.createBiquadFilter(), lp = C.createBiquadFilter(), g = C.createGain();
        vg.gain.value = 60; v2.connect(vg); vg.connect(o2.frequency);
        o2.frequency.linearRampToValueAtTime(f * 1.45, tt + 0.05); o2.frequency.exponentialRampToValueAtTime(f * 0.8, tt + 0.17);
        bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 2.2; lp.type = 'lowpass'; lp.frequency.value = 3400;
        env(g, tt, 0.01, i ? 0.9 : 1.3, 0.17); o2.connect(bp); bp.connect(lp); lp.connect(g); g.connect(sfxG); send(g, 0.3); stopAt([o2, v2], tt + 0.22); }
      nz(sfxG, t + 0.05, 0.4, 'bandpass', 2400, 0.12, 900, 1, 0.2, 0.05); // feather flurry
      sting(t + 0.45, 0.9); },
    chomp(t){ duck(t, 0.5, 0.6); // flytrap: two jaw snaps + a low "mmf"
      for(let i = 0; i < 2; i++){ const tt = t + i * 0.14; nz(sfxG, tt, 0.03, 'bandpass', 1700, 0.6, 0, 1.4); blip(sfxG, tt, 560, 150, 0.08, 0.5, 'sine'); blip(sfxG, tt, 130, 55, 0.18, 0.45, 'sine'); }
      blip(sfxG, t + 0.3, 180, 120, 0.25, 0.2, 'triangle'); nz(sfxG, t + 0.3, 0.25, 'lowpass', 600, 0.15, 300, 1);
      sting(t + 0.5, 0.9); },
    fall(t){ duck(t, 0.5, 1.1); // falling whistle + thud
      const o2 = osc('sine', 1900, t), v2 = osc('sine', 6, t), vg = C.createGain(), g = C.createGain(); vg.gain.value = 25; v2.connect(vg); vg.connect(o2.frequency);
      o2.frequency.exponentialRampToValueAtTime(320, t + 0.75); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.05); g.gain.setValueAtTime(0.2, t + 0.65); g.gain.linearRampToValueAtTime(0.0001, t + 0.78);
      o2.connect(g); g.connect(sfxG); send(g, 0.25); stopAt([o2, v2], t + 0.8);
      const tt = t + 0.78; blip(sfxG, tt, 150, 42, 0.32, 0.7, 'sine'); nz(sfxG, tt, 0.3, 'lowpass', 1800, 0.4, 200, 1, 0.25); nz(sfxG, tt + 0.02, 0.5, 'bandpass', 2200, 0.1, 900, 0.8, 0.2, 0.05);
      sting(tt + 0.25, 0.8); },
    bonk(t){ const p = vary(0.08); duck(t, 0.2, 0.08); // cartoon head bonk: hollow wood knock + springy boing
      blip(sfxG, t, 720 * p, 260 * p, 0.07, 0.4, 'sine', 0.15); blip(sfxG, t, 1500 * p, 900 * p, 0.03, 0.12, 'triangle'); nz(sfxG, t, 0.03, 'bandpass', 1400 * p, 0.3, 0, 2);
      blip(sfxG, t, 170, 70, 0.12, 0.35, 'sine');
      const tt = t + 0.04, o2 = osc('triangle', 380 * p, tt), v2 = osc('sine', 15, tt), vg = C.createGain(), g = C.createGain(); vg.gain.setValueAtTime(70, tt); vg.gain.exponentialRampToValueAtTime(3, tt + 0.35); v2.connect(vg); vg.connect(o2.frequency);
      o2.frequency.exponentialRampToValueAtTime(230 * p, tt + 0.35); env(g, tt, 0.005, 0.16, 0.35); o2.connect(g); g.connect(sfxG); stopAt([o2, v2], tt + 0.42);
      mallet(sfxG, t + 0.12, 98, 0.05, 0.25, 3.5, 0.4); mallet(sfxG, t + 0.19, 101, 0.045, 0.25, 3.5, 0.4); }, // little stars
    win(t0){ duck(t0, 0.9, 3.2); // bursting out of the canopy: airy rising swell (light flood, fresh air) into the one fanfare
      nz(sfxG, t0, 0.75, 'bandpass', 350, 0.4, 5500, 0.8, 0.45, 0.6);                 // rush of open air
      nz(sfxG, t0 + 0.2, 0.9, 'highpass', 7000, 0.05, 0, 0.7, 0.6, 0.5);               // sparkle of light
      pad(sfxG, t0, [67, 71, 74, 79], 0.75, 0.22, 3200);                                // breath of a chord swelling up
      [79, 83, 86, 91, 95].forEach((m, i) => kalimba(sfxG, t0 + 0.1 + i * 0.11, m, 0.08, 0.5, 0.2)); // rising shimmer
      const t = t0 + 0.7;
      [[67, 0, 0.13], [71, 0.13, 0.13], [74, 0.26, 0.13], [79, 0.39, 0.9]].forEach(([m, dt, dur]) => { horn(sfxG, t + dt, m, dur, 0.17); mallet(sfxG, t + dt, m + 12, 0.16, 0.4, 4, 0.3); });
      horn(sfxG, t + 0.39, 74, 0.9, 0.1); horn(sfxG, t + 0.39, 71, 0.9, 0.09); horn(sfxG, t + 0.39, 55, 0.9, 0.1);
      kick(sfxG, t + 0.39, 0.5); clap(sfxG, t + 0.39, 0.25);
      [91, 95, 98, 103].forEach((m, i) => mallet(sfxG, t + 0.5 + i * 0.06, m, 0.1, 0.6, 3.5, 0.5, 0.3));
      nz(sfxG, t + 0.39, 1.2, 'highpass', 6000, 0.06, 0, 0.7, 0.5); },
    lose(t){ duck(t, 0.9, 2.5); // sad trombone: wah wah wah waaah
      [[62, 0, 0.32], [61, 0.36, 0.32], [60, 0.72, 0.32], [59, 1.08, 0.95]].forEach(([m, dt, dur], i) => horn(sfxG, t + dt, m - 12, dur, 0.22, true));
      blip(sfxG, t + 1.1, mtof(35), mtof(34), 0.9, 0.12, 'triangle'); },
    countdown(t, n){
      if(n === undefined || n === null || n === ''){ // no number: play the whole 3-2-1-go once (ignore repeats while it runs)
        if(t < cdEnd) return; cdEnd = t + 3.2;
        for(let i = 0; i < 3; i++) beep(t + i, 76, 0.3); SFX.countdown(t + 3, 0); return; }
      n = +n;
      if(n > 0){ beep(t, 76, 0.3); return; }
      duck(t, 0.4, 0.4); beep(t, 88, 0.3, 0.6); beep(t, 83, 0.2, 0.6); beep(t, 79, 0.18, 0.6); nz(sfxG, t, 0.4, 'bandpass', 800, 0.18, 4000, 1.2, 0.2, 0.05); },
  };

  function fire(name, args){
    try {
      if(!manual) followGameMute();
      if(!C || !out || isMuted) return;
      if(C.state === 'suspended' && C.resume) { try { C.resume(); } catch(e){} }
      const f = SFX[name]; if(!f) return;
      const t = C.currentTime, l = lastPlay[name] || -1; if(t - l < 0.12) return; lastPlay[name] = t; // at most one per 120 ms per sound (two players at once: one sound)
      sfxPV = 1 + (R() * 2 - 1) * 0.04; sfxA = 0.007;
      try { f(t + 0.005, args && args[0]); } finally { sfxPV = 0; sfxA = 0; }
    } catch(e){}
  }
  // sfx works both ways: MUSIC.sfx.fling() and MUSIC.sfx('fling') (the game calls asset('MUSIC', 'sfx', 'fling'))
  const sfx = function(name){ if(typeof name === 'string') fire(name, Array.prototype.slice.call(arguments, 1)); };
  for(const k of Object.keys(SFX)) sfx[k] = function(){ fire(k, arguments); };

  function doInit(ctx, dest, opts){
    try {
      if(opts && 'muted' in opts) setMuted(opts.muted);
      if(!ctx || (C === ctx && out)) return;
      C = ctx; manual = !!(opts && opts.manual); build(dest || ctx.destination);
      if(opts && 'muted' in opts) gMute = !!opts.muted;
    } catch(e){ C = null; out = null; }
  }
  function doStart(sd){
    try {
      if(!C || !out) return; seed = (sd | 0) || 1; song = makeSong();
      if(sess){ const o2 = sess; o2.gain.setTargetAtTime(0, now(), 0.05); setTimeout(() => { try { o2.disconnect(); } catch(e){} }, 800); }
      sess = C.createGain(); sess.gain.value = 1; sess.connect(mus); duckG.gain.cancelScheduledValues(now()); duckG.gain.setValueAtTime(1, now());
      playing = true; cur = { fi: 0, bar: 0, st: 0 }; spd = 0; nextT = C.currentTime + 0.08;
      startAmb();
      if(!timer && !manual) timer = setInterval(() => { try { pump(); } catch(e){} }, 50);
      pump();
    } catch(e){}
  }
  function doStop(){
    try {
      playing = false;
      if(sess && C){ const o2 = sess; sess = null; o2.gain.cancelScheduledValues(now()); o2.gain.setValueAtTime(o2.gain.value, now()); o2.gain.linearRampToValueAtTime(0, now() + 0.6); setTimeout(() => { try { o2.disconnect(); } catch(e){} }, 1500); }
      if(amb && C){ amb.gain.cancelScheduledValues(now()); amb.gain.setTargetAtTime(0.5, now(), 0.5); } // ambience lingers quietly on game over
    } catch(e){}
  }
  function doInt(v){ v = +v; if(v === v) spd = Math.max(0, Math.min(1, v)); }

  // Autopilot: until the game makes these calls itself, follow its globals (AC, muted, state, players, T.FINISH, GAME.left).
  // Each part switches off for good the moment the game calls that function directly.
  const ext = { init: false, start: false, int: 0 };
  let autoPlaying = false;
  function autopilot(){
    try {
      /* eslint-disable no-undef */
      if(!ext.init && !C && typeof AC !== 'undefined' && AC && AC.createGain) doInit(AC, AC.destination, { muted: typeof muted === 'boolean' ? muted : false });
      if(!C || ext.start) return;
      const st = typeof state === 'string' ? state : null; if(st === null) return;
      if(st === 'play' && !autoPlaying){ autoPlaying = true; doStart((Math.random() * 1e6) | 0); }
      else if(st !== 'play' && autoPlaying){ autoPlaying = false; doStop(); }
      if(autoPlaying && Date.now() - ext.int > 2000){
        let h = 0; const fin = typeof T === 'object' && T && T.FINISH ? T.FINISH : 520;
        if(typeof players !== 'undefined' && players && players.length) for(const p of players) h = Math.max(h, ((p && (p.maxY || p.y)) || 0) / fin);
        let v = Math.min(1, h * 1.05);
        if(typeof GAME === 'object' && GAME && typeof GAME.left === 'number' && GAME.left < 15) v = Math.max(v, 0.88);
        doInt(v);
      }
      /* eslint-enable no-undef */
    } catch(e){}
  }
  try { if(typeof document !== 'undefined') setInterval(autopilot, 150); } catch(e){}

  window.MUSIC = {
    init(ctx, dest, opts){ ext.init = true; doInit(ctx, dest, opts); },
    start(sd){ ext.start = true; autoPlaying = false; doStart(sd); },
    stop(){ ext.start = true; autoPlaying = false; doStop(); },
    intensity(v){ try { ext.int = Date.now(); doInt(v); } catch(e){} },
    mute(m){ try { gMute = !!m; setMuted(m); } catch(e){} },
    sfx,
    _tick(){ try { pump(); } catch(e){} },                       // offline render harness only
    _where(){ return FORM[cur.fi] + ':' + cur.bar; },
    _stopAmb: stopAmb,
  };
})();
