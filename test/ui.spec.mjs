/* global on */
// The screens in a real browser: one tap to play, pause, results, layout at six sizes, reduced motion, missing WebGL. Run: node --test test/ui.spec.mjs
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { serve, launch, open } from '../scripts/browser.mjs'; import { stub, force } from './ui-stub.mjs';
const SIZES = [[320, 568], [390, 844], [430, 932], [844, 390], [768, 1024], [1280, 800]];
let srv, br, page, errs;
const screen = (p = page) => p.evaluate(() => window.__game.screen), until = (s, p = page) => p.waitForFunction(s => window.__game.screen === s, s, { timeout: 15000 });
const finish = win => page.evaluate(win => { if (!GAME.over || !window.__game.result) GAME.finish(win, win ? 'sky' : 'flood'); }, win);
const home = async () => { await page.evaluate(() => window.__game.actions.home()); await until('home'); };
before(async () => { srv = await serve(); br = await launch(); ({ page, errs } = await open(br.browser, srv.url, { howto: true })); await stub(page); await until('home'); });
after(async () => { if (br) await br.close(); if (srv) srv.stop(); });

test('home to climbing in one tap, with nothing in the way', async () => {
  const names = await page.evaluate(() => [...document.querySelectorAll('#home button,#home input')].map(b => b.getAttribute('aria-label') || b.textContent.trim()));
  assert.equal(names.length, 10, names.join(' | ')); assert.ok(names.every(Boolean), 'every control has a name'); assert.ok(names.includes('Play') && names.includes('Play with a Friend'));
  const t0 = Date.now(); await page.tap('#play'); assert.ok(['count', 'play'].includes(await screen())); await until('play'); assert.ok(Date.now() - t0 < 4000);
  await page.touchscreen.tap(120, 500); await page.waitForTimeout(100); assert.equal(await screen(), 'play');
  await home(); await page.tap('#play'); assert.equal(await screen(), 'play', 'the countdown only shows the first time');
});

test('colour choice reaches the game and the buddy never matches', async () => {
  await home(); await page.tap('#cols input:nth-of-type(2)'); const l = await page.evaluate(() => ({ ...window.__game.look })); assert.equal(l.me, 1); assert.notEqual(l.buddy, 1); await page.tap('#cols input:nth-of-type(1)');
});

test('pause freezes the climb; resume, keys and leaving the tab work', async () => {
  await page.evaluate(() => window.__game.start('cpu', 7)); await until('play'); await page.tap('#pauseBtn'); await until('pause');
  const t = await page.evaluate(() => window.__game.t); await page.waitForTimeout(250); assert.equal(await page.evaluate(() => window.__game.t), t);
  await page.tap('#resume'); await until('play'); await page.keyboard.press('Escape'); await until('pause'); await page.keyboard.press('KeyP'); await until('play');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await until('pause'); await page.evaluate(() => { delete document.hidden; });
  await page.tap('#pHome'); await until('home');
});

test('a long pause does not lower the picture quality, and M does not end a hold', async () => {
  await page.evaluate(() => window.__game.start('cpu', 7)); await until('play'); await page.waitForTimeout(3000); await page.evaluate(() => window.__game.actions.pause());
  const tier = await page.evaluate(() => W3.stats.tier); await page.waitForTimeout(3500); assert.equal(await page.evaluate(() => W3.stats.tier), tier); await page.evaluate(() => window.__game.actions.resume());
  await page.evaluate(() => { const me = GAME.me(); GAME.sit(me, GAME.leaves.filter(l => l.side === me.side)[0]); }); await page.keyboard.down('Space'); await page.waitForTimeout(60); await page.keyboard.press('KeyM'); assert.equal(await page.evaluate(() => GAME.me().held), true); await page.keyboard.up('Space'); await page.keyboard.press('KeyM'); await home();
});

test('an arrow points to a buddy who is off the screen', async () => {
  await page.evaluate(() => window.__game.start('cpu', 7)); await until('play');
  await page.evaluate(() => { const o = window.__game.players.find(p => p !== GAME.me()); o.out = false; on('update', () => { if (window.__far && window.__game.players.includes(o)) o.y = GAME.me().y + 150; }); window.__far = true; });
  await page.waitForFunction(() => document.getElementById('arrow').classList.contains('on'), null, { timeout: 4000 }); await page.evaluate(() => { window.__far = false; }); await home();
});

test('music follows the screens', async () => {
  const p = (await open(br.browser, srv.url, { howto: true })).page; await until('home', p);
  await p.evaluate(() => { const log = window.__log = [], real = window.MUSIC; window.MUSIC = new Proxy(real, { get: (o, k) => (...a) => { log.push(k + (typeof a[0] === 'object' ? '' : ' ' + a.filter(x => typeof x !== 'object').join(' ')).trimEnd()); return typeof o[k] === 'function' ? o[k](...a) : undefined; } }); });
  const log = () => p.evaluate(() => window.__log.splice(0).filter(x => !/^(intensity|danger)/.test(x))), inOrder = (l, ...w) => { let i = 0; for (const x of l) if (x.startsWith(w[i])) i++; assert.equal(i, w.length, `${w} in ${l}`); };
  assert.deepEqual(await log(), [], 'silent before the first tap'); await p.touchscreen.tap(195, 420); inOrder(await log(), 'init', 'menu');
  await p.tap('#play'); await until('play', p); inOrder(await log(), 'sfx ui', 'start', 'sfx countdown 3', 'sfx countdown 1', 'sfx go');
  await p.keyboard.press('Escape'); inOrder(await log(), 'duck true'); await p.tap('#resume'); inOrder(await log(), 'duck false'); await p.keyboard.press('Escape'); await p.tap('#pHome'); inOrder(await log(), 'stop', 'menu'); await p.context().close();
});

test('the end screen waits for its button', async () => {
  await page.evaluate(() => window.__game.start('cpu', 7)); await until('play'); await finish(true); await until('result'); assert.equal(await page.textContent('#again'), 'Climb again');
  assert.match(await page.textContent('#live'), /You made it!/); await page.waitForTimeout(1100);
  await page.touchscreen.tap(195, 420); await page.touchscreen.tap(30, 200); await page.keyboard.press('Space'); await page.keyboard.press('KeyR'); await page.waitForTimeout(200); assert.equal(await screen(), 'result');
  await page.tap('#again'); assert.equal(await screen(), 'play'); await finish(false); await until('result'); assert.match(await page.textContent('#rTitle'), /^Splash!/); await page.waitForTimeout(1100); await page.tap('#rHome'); await until('home');
});

// every visible control: at least 44 px, inside the window, on top at its centre, not touching another; visible words inside the window
const audit = () => page.evaluate(() => {
  const out = [], vis = e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 0, name = e => e.id || e.value || e.textContent.slice(0, 20), box = e => e.getBoundingClientRect();
  const all = [...document.querySelectorAll('#ui button,#ui input')].filter(vis), W = innerWidth, H = innerHeight;
  for (const e of all) { const r = box(e); if (Math.min(r.width, r.height) < 43.5) out.push(`${name(e)} small ${r.width | 0}x${r.height | 0}`); if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) out.push(`${name(e)} cut off`); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (at !== e && !e.contains(at)) out.push(`${name(e)} covered by ${at && (at.id || at.className)}`); }
  const solid = [...all, ...document.querySelectorAll('#ui .title,#ui .time,#ui .best,#ui .line,#ui .logo,#ui .card small')].filter(vis);
  for (const e of solid) { const r = box(e); if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) out.push(`${name(e)} out of the window`); }
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) { const a = solid[i], b = solid[j], p = box(a), q = box(b); if (a.contains(b) || b.contains(a)) continue; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3) out.push(`${name(a)} overlaps ${name(b)}`); }
  return out;
});
test('nothing overlaps, shrinks or falls off at six sizes', async () => {
  const bad = [], look = async (s, w, h) => { await page.waitForTimeout(150); await page.evaluate(() => document.getAnimations().forEach(a => { try { if (a.effect.getComputedTiming().iterations !== Infinity) a.finish(); } catch { /* endless */ } })); for (const m of await audit()) bad.push(`${w}x${h} ${s}: ${m}`); };
  await force(page, { result: { win: true, time: 754.3, newBest: true, twists: 12, finisher: 'buddy', height: 104 } });
  const each = async (s, f) => { await f(); for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await look(s, w, h); } };
  await each('home', home); await each('help', () => page.click('#help')); await page.click('#gotIt');
  await each('play', async () => { await page.evaluate(() => window.__game.start('cpu', 7)); await force(page, { hud: { canTwist: true, atGap: true, tip: 'twist' } }); });
  await each('pause', () => page.keyboard.press('KeyP')); await page.keyboard.press('KeyP');
  await each('win', async () => { await finish(true); await until('result'); });
  await page.evaluate(() => window.__game.start('cpu', 7)); await force(page, { result: { win: false, newBest: false, height: 30 } }); await each('lose', async () => { await finish(false); await until('result'); });
  await page.setViewportSize({ width: 390, height: 844 }); await force(page, { result: null, hud: null }); assert.deepEqual(bad, []);
});

test('no console errors', () => assert.deepEqual(errs.filter(e => !e.startsWith('warning')), []));

test('without WebGL the page says so', async () => {
  const ctx = await br.browser.newContext(), p = await ctx.newPage();
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
  await p.goto(srv.url + '?mute=1'); await until('broken', p); await p.waitForSelector('#reload', { state: 'visible', timeout: 5000 }); assert.match(await p.textContent('#bLine'), /WebGL/); await ctx.close();
});
