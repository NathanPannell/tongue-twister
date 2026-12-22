// Proves the climb is fair and paced, by playing the real rules headlessly. Run: node --test test/game.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { load, pct } from './game-harness.mjs';
const run = load(), SEEDS = 500, seedOf = 'i*7919 + 13';
const rounds = (n, bot, o = {}) => run(`Array.from({ length: ${n} }, (_, i) => round(${seedOf}, '${bot}', ${JSON.stringify(o)}))`);
const share = (list, f) => list.filter(f).length/list.length;
const line = (name, rs) => { const w = rs.filter(r => r.win).map(r => r.time); return `${name}: ${rs.length} rounds, ${(w.length/rs.length*100).toFixed(1)}% won, ${[0, 0.05, 0.5, 0.95].map(q => pct(w, q).toFixed(1)).join(' / ')} s (fastest / 5% / median / 95%)`; };

test('every level has the right shape, on 2000 seeds', () => {
  const bad = run(`(() => { const bad = []; for(let i = 0; i < 2000; i++){ begin(${seedOf}); const L = GAME.lad[-1], R = GAME.lad[1], N = Math.max(L.at(-1).rung, R.at(-1).rung) + 1, say = m => bad.push([i, m]);
    const has = lad => Array.from({ length: N }, (_, k) => lad.some(l => l.rung === k)), a = has(L), b = has(R), trap = (lad, k) => lad.some(l => l.rung === k && l.trap);
    for(let k = 0; k < N; k++){ if(!a[k] && !b[k]) say('both sides missing rung ' + k); }
    const firstGap = a.indexOf(false); if(firstGap < 5 || firstGap > 8) say('first gap at ' + firstGap); if(b.indexOf(false) < firstGap) say('buddy gap first');
    for(const [mine, his, lad, other] of [[a, b, L, R], [b, a, R, L]]) for(let k = 1; k < N; k++) if(!mine[k] && mine[k - 1]){
      let e = k; while(!mine[e]) e++; if(e - k > 2) say('gap too long'); if(!his[k] || !his[k - 1]) say('nobody can stand above the gap'); if(trap(lad, k - 1) || trap(lad, e) || trap(other, k)) say('trap beside a gap'); }
    for(const lad of [L, R]) for(const l of lad) if(l.trap && (l.rung < N*0.45 || trap(lad, l.rung + 1))) say('trap placement');
    if(GAME.birds.length < 3 || L.filter(l => l.trap).length < 2) say('too few hazards'); } return bad; })()`);
  assert.deepEqual([...bad].slice(0, 5), []);
});
test('no trap or bird is ever unavoidable: every hazard opens a clear window at least every 3 s', () => {
  const worst = run(`(() => { let worst = 0; for(let i = 0; i < 150; i++){ begin(${seedOf});
    for(const lad of [GAME.lad[-1], GAME.lad[1]]) for(let j = 1; j < lad.length; j++){ const from = lad[j - 1], l = lad[j]; if(l.rung - from.rung > 1) continue;
      const birds = GAME.birds.filter(b => b.y > from.y && b.y < l.y); if(!l.trap && !birds.length) continue;
      const clear = at => { if(l.trap && (GAME.trapBites(l, at) || GAME.trapBites(l, at + 0.86))) return false; for(let s = 0; s < 0.45; s += 0.05) if(birds.some(b => [from.x, l.x].some(x => Math.abs(GAME.birdX(b, at + s) - x) < T.BIRD_DX))) return false; return true; };
      let shut = 0; for(let at = 5; at < 25; at += 0.05){ shut = clear(at) ? 0 : shut + 0.05; worst = Math.max(worst, shut); } } } return worst; })()`);
  console.log(`  longest wait for any hazard: ${worst.toFixed(2)} s`); assert.ok(worst < 3, String(worst));
});
test(`a careful pair and a lone survivor both finish on all ${SEEDS} seeds`, () => {
  const pair = rounds(SEEDS, 'expert'), solo = rounds(SEEDS, 'expert', { soloAt: 0 }), late = rounds(100, 'expert', { soloAt: 17 });
  for (const [n, rs] of [['careful pair', pair], ['alone from the start', solo], ['buddy lost at 17 s', late]]) { console.log('  ' + line(n, rs)); assert.equal(share(rs, r => r.win), 1, n); }
  const med = pct(pair.map(r => r.time), 0.5); assert.ok(med > 30 && med < 38, 'expert median ' + med);
});
test('a trivial bot needs 30 s or more', () => {
  const rs = rounds(SEEDS, 'trivial'); console.log('  ' + line('trivial bot', rs)); assert.ok(Math.min(...rs.filter(r => r.win).map(r => r.time)) >= 30);
});
test('an average person usually wins, in 40 to 65 s, and is never left waiting', () => {
  const rs = rounds(SEEDS, 'average'), won = rs.filter(r => r.win); console.log('  ' + line('average player', rs));
  console.log(`  first gap at ${pct(rs.map(r => r.firstGap), 0.5).toFixed(1)} s, longest wait at a gap ${Math.max(...rs.map(r => r.idle)).toFixed(2)} s, twists ${pct(rs.map(r => r.twists), 0.5)}, knocks ${pct(rs.map(r => r.knocks), 0.5)}, water ${pct(rs.map(r => r.lead), 0.5).toFixed(0)} units behind on average`);
  assert.ok(share(rs, r => r.win && r.time >= 40 && r.time <= 65) > 0.75); assert.ok(share(rs, r => r.win) < 0.97, 'the water must be able to win'); const med = pct(won.map(r => r.time), 0.5); assert.ok(med > 45 && med < 60);
  assert.ok(Math.max(...rs.map(r => r.idle)) < 2); assert.ok(pct(rs.map(r => r.firstGap), 0.5) < 13);
});
test('the water covers the top at 75 s at the latest and results fire exactly once', () => {
  const rs = run(`Array.from({ length: 40 }, (_, i) => { begin(${seedOf}); let top = 0; GAME.sit(GAME.me(), GAME.lad[-1].at(-1)); if(i % 2) loseBuddy(); for(let k = 0; k < 60*80 && state === 'play'; k++){ tick(1/60); if(!top && GAME.water >= T.FINISH) top = GAME.el; } for(let k = 0; k < 60; k++) tick(1/60); return { top, overs, why: window.__game.result.why, win: window.__game.result.win, el: GAME.el }; })`);
  for (const r of rs) { assert.equal(r.overs, 1); assert.equal(r.win, false); assert.ok(r.el <= 75.1, 'ended ' + r.el); }
  for (const r of [...rounds(40, 'average'), ...rounds(40, 'masher')]) { assert.equal(r.overs, 1); assert.ok(r.el <= 75.1); assert.ok(!r.water || r.water <= 75.1); }
});
test('both phones build the same tree, mirrored, and the CPU never uses the level dice', () => {
  const r = run(`(() => { const shape = () => GAME.leaves.map(l => [Math.abs(l.x), l.y, l.rung, l.trap, l.ph].join()).join('|') + GAME.birds.map(b => [b.y, b.sp, b.ph].join()).join('|');
    begin(77, 'friend'); const host = shape(), hx = GAME.lad[-1][4].x, hb = GAME.birdX(GAME.birds[0], 9), role1 = GAME.lad[1].length; NET.guest = true; begin(77, 'friend'); const guest = shape(), gx = GAME.lad[1][4].x, gb = GAME.birdX(GAME.birds[0], 9), mine = GAME.lad[-1].length, sides = players.map(p => p.side).join(); NET.guest = false;
    begin(77); rngCalls = 0; const play = BOTS.average(1); for(let i = 0; i < 1500; i++){ play(GAME.clock); tick(1/60); } return { same: host === guest, hx, gx, hb, gb, role1, mine, sides, rngCalls }; })()`);
  assert.ok(r.same); assert.equal(r.gx, -r.hx); assert.equal(r.gb, -r.hb); assert.equal(r.mine, r.role1); assert.equal(r.sides, '-1,1'); assert.equal(r.rngCalls, 0);
});
const scene = body => run(`(() => { const real = { updateWater: GAME.updateWater, brain: GAME.brain }; try { store = {}; begin(4242); GAME.buddy(GAME.me()).cpu = false; const me = GAME.me(), L = GAME.lad[-1], go = s => { for(let i = 0; i < s*60; i++) tick(1/60); }; GAME.birds = []; ${body} } finally { Object.assign(GAME, real); } })()`);
test('input: tap slings with an arc, hold reels in without one, swipe down drops a branch, early taps are kept', () => {
  const r = scene(`const out = {}, peak = () => { let top = 0; for(let i = 0; i < 90; i++){ tick(1/60); top = Math.max(top, me.y); if(!me.ph) break; } return top; };
    GAME.press(me); GAME.release(me); out.slingOver = peak() - L[0].y; out.slung = me.on === L[0];
    GAME.press(me); out.reelOver = peak() - L[1].y; GAME.release(me); out.reeled = me.on === L[1];
    GAME.press(me); GAME.release(me); go(0.3); GAME.press(me); GAME.release(me); go(1.7); out.buffered = me.on === L[3];
    GAME.press(me); go(0.1); GAME.drag(me, 3, 40); GAME.release(me, 3, 80); go(0.6); out.dropped = me.on === L[2];
    GAME.press(me); GAME.release(me, 4, 60); go(0.6); out.flicked = me.on === L[1]; return out; `);
  assert.ok(r.slung && r.reeled && r.buffered && r.dropped && r.flicked, JSON.stringify(r)); assert.ok(r.slingOver > 5 && r.reelOver < 1.5, JSON.stringify(r));
});
test('hazards: a shut trap knocks, holding hangs under it until it opens, falls are caught, the hazard clock ignores hit-pause', () => {
  const r = scene(`const out = {}, i = L.findIndex((l, k) => l.trap && k), trap = L[i], base = L[i - 1]; const until = (c, f) => { while(((GAME.clock + trap.ph) % 2.9) < c || ((GAME.clock + trap.ph) % 2.9) > c + 0.05){ GAME.water = -50; GAME.clock += 0.01; } };
    GAME.updateWater = () => {}; GAME.sit(me, base); until(2.2); tick(1/60); GAME.press(me); GAME.release(me); tick(1/60); out.bitten = me.ph === 'fall' && window.__game.death.cause === 'trap'; go(2.2); out.saved = me.ph === '' && me.on.rung >= base.rung - 2 && me.on.rung <= base.rung;
    GAME.sit(me, base); until(1.4); tick(1/60); GAME.press(me); go(0.9); out.hanging = me.ph === 'reel' && me.y < trap.y; go(1); GAME.release(me); out.inTrap = me.on === trap; go(3); out.safeInside = me.on === trap && !trap.danger;
    const c = GAME.clock, y = me.y; GAME.freezeT = 0.1; GAME.press(me); GAME.release(me); tick(0.05); out.clock = Math.abs(GAME.clock - c - 0.05) < 1e-9; out.froze = me.y === y; return out; `);
  for (const [k, v] of Object.entries(r)) assert.ok(v, k);
});
test('TONGUE TWIST lands me above my buddy, from any gap, and birds cannot stop it', () => {
  const r = scene(`let n = 0, bad = 0; for(let i = 0; i < 200; i++){ begin(i*31 + 7); const m = GAME.me(), b = GAME.buddy(m); b.cpu = false; GAME.updateWater = () => {};
    const lad = GAME.lad[-1]; for(let k = 1; k < lad.length; k++) if(lad[k].rung - lad[k - 1].rung > 1){ n++; GAME.sit(m, lad[k - 1]); GAME.sit(b, GAME.lad[1].find(l => l.rung === lad[k - 1].rung + 1)); GAME.twist(m, true); for(let j = 0; j < 180 && m.ph; j++) tick(1/60); if(m.ph || m.y < b.y + 5) bad++; } } return { n, bad };`);
  assert.ok(r.n > 400); assert.equal(r.bad, 0);
});
test('sounds: every arrival lands, water splashes, traps warn first, the buddy is marked far, danger follows the water', () => {
  const r = scene(`const out = {}, b = GAME.buddy(me), took = f => { sounds.length = 0; f(); return sounds.join(); }; GAME.updateWater = () => {}; GAME.water = -50; GAME.birds = []; b.cpu = true; GAME.brain = () => {};
    GAME.sit(me, L[0]); GAME.sit(b, GAME.lad[1][0]); out.sling = took(() => { GAME.press(me); GAME.release(me); go(1.2); }); out.reel = took(() => { GAME.press(me); go(1.2); GAME.release(me); }); out.far = took(() => { GAME.climb(b); go(1.2); });
    const i = L.findIndex((l, k) => k && l.rung - L[k - 1].rung > 1); GAME.sit(me, L[i - 1]); out.gap = took(() => { GAME.press(me); GAME.release(me); }); GAME.sit(b, GAME.lad[1].find(l => l.rung === L[i - 1].rung + 1)); out.twist = took(() => { GAME.twist(me, true); go(2.5); });
    const k = L.findIndex((l, n) => n && l.trap); GAME.sit(me, L[k - 1]); out.warn = took(() => go(2.95)); GAME.water = me.y - 500; go(0.05); out.calm = danger; GAME.water = me.y - 20; go(0.05); out.close = danger; out.wet = took(() => GAME.drown(me)); out.wetFar = took(() => GAME.drown(b)); return out; `);
  assert.deepEqual({ ...r, close: r.close > 0.7 }, { sling: 'thwip,fling,land', reel: 'thwip,land', far: 'thwip~,fling~,land~', gap: 'gap', twist: 'twist,fling,land', warn: 'snapwarn', calm: 0, close: true, wet: 'splash', wetFar: 'splash~' });
});
test('the same hands get the same result at 30, 60 and 120 frames a second', () => {
  const at = fps => run(`(() => { begin(99); GAME.buddy(GAME.me()).cpu = false; GAME.birds = []; const me = GAME.me(); let next = 0; for(let i = 0; i < ${fps}*4.5; i++){ if(GAME.clock >= next - 1e-6){ next += 1; GAME.press(me); GAME.release(me); } tick(1/${fps}); } return [me.on && me.on.rung, me.y]; })()`);
  const [a, b, c] = [30, 60, 120].map(at); assert.equal(a[0], b[0]); assert.equal(b[0], c[0]);
});
test('HUD, tips, best time, colours and blocked storage follow the contract', () => {
  const r = scene(`const out = { hud: Object.keys(window.__game.hud).sort().join() }, tips = []; const play = trivialBot(); GAME.buddy(me).cpu = true; begin(4242); store = {}; GAME.tips.learned.clear();
    const slow = BOTS.average(3); for(let i = 0; i < 6000 && !GAME.over; i++){ slow(GAME.clock); tick(1/60); const x = window.__game.hud.tip; if(x && tips.at(-1) !== x) tips.push(x); } out.tips = [...new Set(tips)]; out.saved = store['tt-tips']; out.first = store['tt-best']; out.win = GAME.over.win;
    begin(4242); out.again = window.__game.hud.tip; window.__game.look = { me: 4, buddy: 4 }; out.ks = GAME.pickKs(); window.__game.look = { me: 3, buddy: 5 }; begin(1); out.hudK = [window.__game.hud.meK, window.__game.hud.buddyK]; delete window.__game.look; out.def = GAME.pickKs();
    storageBroken = true; const x = round(5, 'expert'); storageBroken = false; out.blocked = x.win && x.newBest; return out;`);
  assert.equal(r.hud, 'aim,atGap,buddy,buddyK,buddyName,canTwist,danger,meK,misses,progress,time,tip,toTop,water'); assert.equal(r.tips[0], 'climb'); for (const x of ['twist', 'trap', 'bird', 'swipe']) assert.ok(r.tips.includes(x), x + ' in ' + r.tips);
  assert.ok(r.win); assert.match(r.first, /^\d+(\.\d)?$/); assert.notEqual(r.again, 'climb'); assert.notEqual(r.ks[0], r.ks[1]); assert.deepEqual([...r.hudK], [3, 5]); assert.deepEqual([...r.def], [0, 1]); assert.ok(r.blocked);
});
test('stuck at a gap: a tap that reaches nothing is counted and shown, the button appears, and drowning there says why', () => {
  const r = scene(`const out = {}, b = GAME.buddy(me); GAME.updateWater = () => {}; GAME.birds = []; GAME.brain = () => {}; GAME.tips.learned = new Set(['climb', 'wait']);
    const i = L.findIndex((l, k) => k && l.rung - L[k - 1].rung > 1); GAME.sit(b, GAME.lad[1].find(l => l.rung === L[i - 1].rung + 1)); GAME.sit(me, L[0]); go(0.05); out.early = window.__game.hud.canTwist;
    GAME.sit(me, L[i - 1]); go(0.05); out.button = window.__game.hud.canTwist; for (let n = 0; n < 2; n++) { GAME.press(me); GAME.release(me); } go(0.05); out.misses = window.__game.hud.misses; out.tip = window.__game.hud.tip; out.stay = me.on === L[i - 1];
    GAME.drown(me); out.gap = window.__game.death.gap; return out;`);
  assert.deepEqual({ ...r }, { early: false, button: true, misses: 2, tip: 'twist', stay: true, gap: true });
});
