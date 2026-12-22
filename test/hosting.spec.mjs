/* global UI */
// The game must run as plain files anywhere: under a sub-path, inside an iframe, with storage blocked, and without calling any other host.
import test from 'node:test'; import assert from 'node:assert/strict'; import { serve, launch, bot } from '../scripts/browser.mjs';
test('hosting', { timeout: 90000 }, async t => {
  const srv = await serve({ BASE: '/games/tongue-twister/' }), br = await launch();
  try {
    await t.test('plays a round under a sub-path and talks to no other host', async () => {
      const c = await br.browser.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), hosts = new Set(), bad = [];
      p.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host); });
      p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); }); p.on('pageerror', e => bad.push(String(e)));
      await p.goto(srv.url + '?mute=1'); await p.waitForFunction(() => window.__game && GAME.built, null, { timeout: 12000 });
      await p.evaluate(() => window.__game.start('cpu', 7)); await bot(p); await p.waitForFunction(() => window.__game.t > 2, null, { timeout: 10000 });
      assert.deepEqual([...hosts], [new URL(srv.url).host]); assert.deepEqual(bad, []); await c.close();
    });
    await t.test('runs in a sandboxed iframe with storage blocked', async () => {
      const c = await br.browser.newContext(), p = await c.newPage(), bad = []; p.on('pageerror', e => bad.push(String(e))); p.on('console', m => { if (m.type() === 'error' || /stage failed/.test(m.text())) bad.push(m.text()); });
      await p.setContent(`<iframe src="${srv.url}?mute=1" sandbox="allow-scripts" style="width:390px;height:700px"></iframe>`);
      const f = await (await p.waitForSelector('iframe')).contentFrame(); await f.waitForFunction(() => window.__game && GAME.built, null, { timeout: 12000 });
      assert.equal(await f.evaluate(() => !!UI.still(0, 60, 50) && document.fonts.check("40px 'Lilita One'")), true, 'the 3D chameleons and the title font are there');
      await f.evaluate(() => window.__game.start('cpu', 7)); await f.waitForFunction(() => window.__game.t > 1, null, { timeout: 10000 });
      assert.deepEqual(bad, []); await c.close();
    });
  } finally { await br.close(); srv.stop(); }
});
