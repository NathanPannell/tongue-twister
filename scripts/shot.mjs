// Drives the real game in headless Chrome and takes screenshots; several scenes share one browser, so one call is much faster than many.
//   node scripts/shot.mjs OUT_DIR [--scene home,howto,play,win,lose,pause] [--size 390x844,1280x800] [--at 1,4,8]
//        [--query "y=60"] [--auto] [--js "expr"] [--fps] [--sheet name.jpg]
// --at: seconds into each scene · --auto: a bot plays your chameleon · --js: evaluated before the shots, result printed · --sheet: one contact sheet
// Exit code 1 on any page error or console error.
import { mkdirSync, readFileSync } from 'node:fs'; import path from 'node:path'; import { serve, launch, open, bot } from './browser.mjs';
const argv = process.argv.slice(2), out = argv[0] && !argv[0].startsWith('--') ? argv[0] : '.claude/shots';
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; }, has = k => argv.includes(k);
const sizes = arg('--size', '390x844').split(',').map(s => s.split('x').map(Number)), scenes = arg('--scene', 'home').split(','), at = arg('--at', '1.5').split(',').map(Number);
mkdirSync(out, { recursive: true });
const srv = await serve(), br = await launch(), files = []; let bad = false;
try {
  for (const [w, h] of sizes) for (const scene of scenes) {
    const { page, errs, ctx } = await open(br.browser, srv.url, { w, h, query: arg('--query', ''), howto: scene === 'howto' });
    if (scene !== 'home' && scene !== 'howto') {
      await page.evaluate(() => window.__game.start('cpu', 12345)); if (has('--auto')) await bot(page);
      if (scene === 'win') await page.evaluate(() => GAME.finish(true, 'sky')); if (scene === 'lose') await page.evaluate(() => GAME.finish(false, 'flood'));
      if (scene === 'pause') { await page.waitForTimeout(800); await page.keyboard.press('KeyP'); }
      if (scene === 'win' || scene === 'lose') await page.waitForFunction(() => window.__game.state === 'over');
    }
    if (has('--fps')) await page.evaluate(() => { window.__ft = []; let l = performance.now(); (function f(n) { window.__ft.push(n - l); l = n; requestAnimationFrame(f); })(l); });
    if (arg('--js')) console.log('js', JSON.stringify(await page.evaluate(arg('--js'))));
    let el = 0; for (const s of at) { await page.waitForTimeout(Math.max(0, (s - el) * 1000)); el = s; const f = path.join(out, `${scene}-${w}x${h}-${s}s.png`); await page.screenshot({ path: f }); files.push([f, w, h]); console.log('shot', f); }
    if (has('--fps')) console.log('fps', JSON.stringify(await page.evaluate(() => { const a = window.__ft.slice(5).sort((x, y) => x - y); return { frames: a.length, p50: +a[a.length >> 1].toFixed(1), p95: +a[a.length * 0.95 | 0].toFixed(1), max: +a.at(-1).toFixed(1) }; })));
    console.log(scene, `${w}x${h}`, JSON.stringify(await page.evaluate(() => ({ state: window.__game.state, t: +window.__game.t.toFixed(1) }))));
    for (const e of errs.slice(0, 10)) { console.log('  ' + e); if (!e.startsWith('warning')) bad = true; }
    await ctx.close();
  }
  if (arg('--sheet')) { const H = 780, page = await br.browser.newPage(), W = files.reduce((n, [, w, h]) => n + Math.round(w * H / h) + 6, 0); await page.setViewportSize({ width: W, height: H });
    await page.setContent('<body style="margin:0;display:flex;gap:6px;background:#111">' + files.map(([f]) => `<img style="height:${H}px" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')); await page.screenshot({ path: path.join(out, arg('--sheet')), type: 'jpeg', quality: 86 }); console.log('sheet', path.join(out, arg('--sheet'))); }
} finally { await br.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
