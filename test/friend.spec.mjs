// Play with a Friend for real: two pages of one browser, over a pretend network (test/net-sim.mjs), then over the relay function.
/* global on, players, inputLock, simNet, TT_NET, emit */
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { serve, launch, bot } from '../scripts/browser.mjs'; import { fakeNeon, callRoom } from './relay-stub.mjs';
const Room = createRequire(import.meta.url)('../api/room.js'), SIM = fileURLToPath(new URL('./net-sim.mjs', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
test('friend', { timeout: 400000 }, async t => {
  const srv = await serve({ BASE: '/games/tongue-twister/' }), br = await launch(), errs = [], net = [];
  const context = async () => { const c = await br.browser.newContext({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true }); await c.addInitScript(() => { try { localStorage.setItem('tt-howto', '1'); } catch {} }); return c; };
  const page = async (c, url) => { const p = await c.newPage(); p.on('pageerror', e => errs.push(String(e.stack || e))); p.on('request', r => net.push(r.url())); await p.goto(url); await p.waitForFunction(() => window.__game && GAME.built, null, { timeout: 20000 });
    await p.evaluate(() => { window.overs = 0; on('over', () => window.overs++); }); return p; };
  const is = (p, sel, ms = 6000) => p.waitForSelector(sel, { timeout: ms }), state = (p, s, ms = 8000) => p.waitForFunction(s => window.__game.state === s, s, { timeout: ms }), both = f => Promise.all([f(a), f(b)]);
  const says = (p, sel, re, ms = 8000) => p.waitForFunction(([sel, re]) => { const e = document.querySelector(sel); return e && new RegExp(re).test(e.textContent); }, [sel, re], { timeout: ms }), result = p => p.evaluate(() => ({ win: GAME.over.win, overs: window.overs }));
  const who = p => p.evaluate(() => { const b = players.find(q => q !== GAME.me()); return { remote: !!b.remote, cpu: !!b.cpu, n: players.length }; });
  const again = async () => { await a.evaluate(() => NET.open(NET.room, true)); await is(a, '.tl-again'); await b.evaluate(() => NET.open(NET.room, true)); await both(p => state(p, 'play')); };
  let a, b, c = await context(); await c.addInitScript({ path: SIM });
  try {
    await t.test('an idle page sends nothing; the lobby shows a code and a link that works under a sub-path', async () => {
      a = await page(c, srv.url + '?mute=1#x'); await wait(300); net.length = 0; await wait(1200); assert.deepEqual(net, []);
      await a.evaluate(() => NET.open()); await says(a, '.tl-st', 'Waiting for your buddy'); await is(a, '#tlQr svg');
      const code = await a.evaluate(() => NET.room); assert.match(code, /^[B-Z]{4}$/); assert.equal((await a.textContent('.tl-code')).trim(), code); assert.ok(net.every(u => u.startsWith(srv.url)), 'only our own files: ' + net);
      await a.keyboard.press('Escape'); assert.equal(await a.isHidden('#ttLobby'), true); assert.equal(await a.evaluate(() => inputLock), false); await a.evaluate(() => NET.open());
    });
    await t.test('typing a wrong code says so; your own code is caught', async () => {
      await a.evaluate(() => { simNet.wait = 300; }); await a.tap('#tlEnter'); assert.equal(await a.isDisabled('#tlJoin'), true); await a.keyboard.type('m1 zz'); await a.keyboard.type('zz'); assert.equal(await a.inputValue('#tlIn'), 'MZZZ'); await a.tap('#tlJoin'); await says(a, '.tl-problem', 'No room called MZZZ'); await a.tap('#tlNew'); await is(a, '.tl-host');
      await a.tap('#tlEnter'); await a.fill('#tlIn', await a.evaluate(() => NET.room)); await a.keyboard.press('Enter'); await says(a, '#tlSt', 'your own code'); await a.tap('#tlBack'); await is(a, '.tl-host');
    });
    await t.test('a guest with the link joins without seeing a host screen, and the guest can start', async () => {
      const code = await a.evaluate(() => NET.room); await c.addInitScript(() => { window.views = []; new MutationObserver(() => { const v = document.querySelector('.tl-card'); if (v && window.views.at(-1) !== v.className) window.views.push(v.className); }).observe(document, { childList: true, subtree: true }); });
      b = await page(c, `${srv.url}?mute=1&join=${code}`); await both(p => is(p, '.tl-ready')); assert.deepEqual(await b.evaluate(() => window.views), ['tl-card tl-join', 'tl-card tl-ready']); assert.ok(!(await b.evaluate(() => location.search)).includes('join'));
      const third = await b.evaluate(k => new Promise(ok => TT_NET.join(k, { fail: ok, link: l => { l.onmsg = m => ok(m.t + ' ' + m.why); l.send({ t: 'hi', v: NET.x.V, id: 'stranger0000' }); } })), code); assert.equal(third, 'no full'); await is(a, '.tl-ready');
      await b.tap('#tlGo'); await both(p => state(p, 'play'));
    });
    await t.test('same tree on both phones, and each sees the other move', async () => {
      const rungs = p => p.evaluate(() => GAME.leaves.map(l => Math.round(l.y * 10)).join()); assert.equal(await rungs(a), await rungs(b)); assert.deepEqual([(await who(a)).remote, (await who(b)).remote], [true, true]);
      await bot(a); await bot(b); await wait(1500); const gaps = [];
      for (let i = 0; i < 12; i++) { const [mine, seen] = await Promise.all([a.evaluate(() => GAME.me().y), b.evaluate(() => players.find(q => q.remote).y)]); gaps.push(Math.abs(mine - seen)); await wait(120); }
      const y = await a.evaluate(() => GAME.me().y); assert.ok(y > 15, 'host climbed ' + y); gaps.sort((p, q) => p - q); const usual = gaps[6], worst = gaps.at(-1); assert.ok(usual < 14 && worst < 48, `buddy is off by ${usual}, at worst ${worst}`);   // the buddy is shown about 0.1 s late on purpose, and a sling covers a branch in 0.3 s
      const st = await b.evaluate(() => NET.stats()); console.log('sim line', JSON.stringify(st), 'worst gap', worst.toFixed(1)); assert.ok(st.delay <= 250);
    });
    await t.test('TONGUE TWIST works off the buddy on the other phone, and the buddy sees it', async () => {
      await b.evaluate(() => { const me = GAME.me(), up = GAME.leaves.filter(l => l.side === me.side && l.y > GAME.buddy(me).y + 45)[0]; GAME.sit(me, up); window.seen = new Set(); setInterval(() => { const r = players.find(q => q.remote); if (r && r.ph) window.seen.add(r.ph + (r.att === GAME.me() ? '@me' : '')); }, 5); });
      await a.evaluate(() => { window.twists = 0; const f = GAME.twist; GAME.twist = function (p, ui) { const was = p.ph; f.call(this, p, ui); if (p === this.me() && p.ph && p.ph !== was && p.att === this.buddy(p)) window.twists++; }; });
      await a.waitForFunction(() => { const G = GAME, me = G.me(), r = G.buddy(me); if (r.y > me.y + 12 && G.canTwist(me)) G.twist(me, true); return window.twists > 0; }, null, { timeout: 15000, polling: 16 }).catch(() => {});
      const n = await a.evaluate(() => window.twists); if (n) await b.waitForFunction(() => [...window.seen].some(s => s.endsWith('@me')), null, { timeout: 3000 }); else assert.fail('no twist happened');
    });
    await t.test('a win by one is one win for both; Climb again waits for both and keeps the pair', async () => {
      await b.evaluate(() => { GAME.finish(true, 'sky'); GAME.finish(false, 'time'); }); await both(p => state(p, 'over')); await wait(300); assert.deepEqual(await both(result), [{ win: true, overs: 1 }, { win: true, overs: 1 }]);
      await b.evaluate(() => NET.open(NET.room, true)); await says(b, '.tl-again', 'Ready.*Not yet'); await says(a, '#ttToast', 'climb again'); assert.equal(await a.evaluate(() => window.__game.state), 'over'); await a.evaluate(() => NET.open(NET.room, true)); await both(p => state(p, 'play')); assert.equal((await who(b)).remote, true);
    });
    await t.test('a loss is one loss for both, and a win beats a loss called at the same moment', async () => {
      await both(p => p.evaluate(() => { const me = GAME.me(); if (GAME.drown) GAME.drown(me); else me.out = true; })); await both(p => state(p, 'over')); assert.deepEqual((await both(result)).map(r => r.win), [false, false]); await again();
      await Promise.all([a.evaluate(() => GAME.finish(false, 'time')), b.evaluate(() => GAME.finish(true, 'sky'))]); await both(p => state(p, 'over')); assert.deepEqual((await both(result)).map(r => r.win), [true, true]); assert.deepEqual((await both(result)).map(r => r.overs), [3, 3]); await again();
    });
    await t.test('a short drop only shows "waiting"; a long one hands over to the CPU, and the pair can climb again', async () => {
      const down = v => both(p => p.evaluate(v => { simNet.down = v; }, v)); await down(true); await both(p => says(p, '#ttWait.on', 'Waiting for your buddy')); await wait(900); await down(false); await both(p => p.waitForSelector('#ttWait.on', { state: 'detached', timeout: 5000 })); assert.deepEqual((await both(who)).map(w => w.remote), [true, true]);
      await down(true); await both(p => says(p, '#ttToast', 'CPU buddy jumped in', 9000)); await down(false); assert.deepEqual(await both(who), [{ remote: false, cpu: true, n: 2 }, { remote: false, cpu: true, n: 2 }]); assert.equal(await a.evaluate(() => window.__game.state), 'play');
      await both(p => p.evaluate(() => GAME.finish(true, 'sky'))); await both(p => state(p, 'over')); await again(); assert.deepEqual((await both(who)).map(w => w.remote), [true, true]);
    });
    await t.test('leaving on purpose says so at once and the round goes on, even when the last thing they sent makes no sense', async () => {
      await b.evaluate(() => { const me = GAME.me(), l = GAME.leaves[4]; window.realUpdate = GAME.update; GAME.update = dt => { Object.assign(me, { ph: 'air', att: l, on: null, ground: false, catchL: null }); NET.tick(dt); }; }); await wait(500);
      await b.evaluate(() => { NET.close(); emit('home'); GAME.update = window.realUpdate; GAME.letFall(GAME.me()); }); await says(a, '#ttToast', 'Your buddy left', 1500); assert.deepEqual(await who(a), { remote: false, cpu: true, n: 2 }); assert.equal(await a.evaluate(() => window.__game.state), 'play'); net.length = 0; await wait(800); assert.deepEqual(net, []);
      const t0 = await a.evaluate(() => window.__game.t); await a.waitForFunction(t0 => window.__game.t > t0 + 0.3, t0, { timeout: 5000 }).catch(() => assert.fail('the game still runs'));
      assert.equal(await a.evaluate(() => { window.__game.actions.pause(); return window.__game.paused; }), true, 'alone with a CPU, pause freezes the climb'); await a.evaluate(() => window.__game.actions.resume());
    });
    await t.test('no impossible pose in the last message can freeze or blank the other phone', async () => {
      for (const last of [{ p: 'air', a: 0 }, { p: 'wind', a: 0 }, { p: 'haul', a: 0 }, { p: 'haul', a: [3, 60] }, { p: 'reel', a: '@' }]) for (const f of [2, 0]) {
        await a.evaluate(({ last, f }) => { window.__game.start('friend', 7); const me = GAME.me(), b = GAME.buddy(me), q = NET.x.clean({ n: 1, c: 1, x: 9, y: 50, f, ...last }); b.x = q.x; b.y = q.y; NET.x.arrive(b, me, q); NET.x.toCpu(); }, { last, f });
        await a.waitForFunction(() => window.__game.t > 0.3, null, { timeout: 5000 }).catch(() => {});          // a slow frame only delays the clock; a freeze never gets there
        const s = await a.evaluate(() => ({ t: window.__game.t, ok: players.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)) && Number.isFinite(GAME.view.y.v) })); assert.ok(s.t > 0.3 && s.ok, JSON.stringify([last, f, s])); assert.deepEqual(errs, []);
      }
      await a.evaluate(() => { window.__game.actions.pause(); window.__game.actions.again(); }); assert.deepEqual(await a.evaluate(() => [window.__game.state, window.__game.mode, document.querySelector('#ttLobby').hidden]), ['play', 'cpu', true], 'Restart after a friend left is a new climb with the CPU');
    });
    await t.test('a forgotten lobby closes itself', async () => {
      await a.evaluate(() => { window.__game.actions.home(); NET.x.LIMITS.idle = 700; NET.open(); }); await says(a, '.tl-problem', 'Still there', 4000); net.length = 0; await wait(700); assert.deepEqual(net, []);
      await a.evaluate(() => { NET.x.LIMITS.idle = 480000; document.querySelector('#tlX').click(); });
    });
    await t.test('the relay carries a round when phones cannot connect directly, and a site without one is asked once', async () => {
      const db = fakeNeon(); let calls = 0; process.env.DATABASE_URL = 'postgres://u:p@db.example/x';
      try {
        await c.route('**/api/room', async r => { calls++; const q = r.request(), o = await callRoom(Room, q.postData(), { method: q.method(), type: q.headers()['content-type'] }); await wait(40); await r.fulfill({ status: o.status, contentType: 'application/json', body: JSON.stringify(o.body) }).catch(() => {}); });
        await a.evaluate(() => NET.close()); await both(p => p.evaluate("state = 'title'; window.TT_NET = NET.x.Relay; 0")); assert.equal(calls, 0); await a.evaluate(() => NET.open()); await says(a, '.tl-st', 'Waiting for your buddy');
        await b.evaluate(k => NET.open(k), await a.evaluate(() => NET.room)); await both(p => is(p, '.tl-ready')); await a.tap('#tlGo'); await both(p => state(p, 'play')); await wait(2500);
        const [mine, seen] = await Promise.all([b.evaluate(() => GAME.me().y), a.evaluate(() => players.find(q => q.remote).y)]); console.log('relay', JSON.stringify(await a.evaluate(() => NET.stats())), 'gap', Math.abs(mine - seen).toFixed(1)); assert.ok(seen > 6 && Math.abs(mine - seen) < 45, `${mine} ${seen}`);
        await b.evaluate(() => GAME.finish(true, 'sky')); await both(p => state(p, 'over')); assert.deepEqual((await both(result)).map(r => r.win), [true, true]); await both(p => p.evaluate(() => NET.close())); await wait(900); const n = calls; await wait(700); assert.equal(calls, n, 'polling stopped'); assert.equal(db.rows.size, 0, 'seats given back');
        delete process.env.DATABASE_URL; for (let i = 0; i < 2; i++) { await a.evaluate(() => NET.open()); await wait(400); await a.evaluate(() => NET.close()); } assert.equal(calls, n + 1, 'asked once');
      } finally { db.stop(); delete process.env.DATABASE_URL; }
    });
    assert.deepEqual(errs, []);
  } finally { await br.close(); srv.stop(); }
});
