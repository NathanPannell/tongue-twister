// Shared helper for scripts and tests: a static server plus headless Chrome (always muted), limited to SLOTS browsers per machine.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, rmdirSync, statSync, utimesSync, existsSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const SLOTS = +(process.env.BROWSER_SLOTS || 2), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function slot() {                                    // a lock folder per slot; a stale one (no heartbeat for 20 s) is taken over
  for (;;) { for (let i = 0; i < SLOTS; i++) { const d = path.join(os.tmpdir(), 'tongue-twister-browser-' + i);
      try { if (existsSync(d) && Date.now() - statSync(d).mtimeMs > 20000) rmdirSync(d); mkdirSync(d);
        const beat = setInterval(() => { try { utimesSync(d, new Date(), new Date()); } catch {} }, 4000);
        return () => { clearInterval(beat); try { rmdirSync(d); } catch {} }; } catch {} }
    await wait(300); }
}
export async function serve(env = {}) {
  const port = 20000 + (Math.random() * 20000 | 0), p = spawn(process.execPath, [path.join(root, 'scripts/serve.mjs')], { env: { ...process.env, PORT: port, ...env }, stdio: 'ignore' });
  const url = `http://localhost:${port}${env.BASE || '/'}`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(url)).ok) break; } catch {} await wait(60); }
  return { url, stop: () => p.kill() };
}
export async function launch() {
  const free = await slot(), gpu = process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  let b; try { b = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', ...gpu] }); } catch (e) { free(); throw e; }
  if (process.env.NO_DRAW) {                                 // for machines without a GPU: WebGL is there and the whole game runs, but nothing is rasterised
    const make = b.newContext.bind(b); b.newContext = async o => { const c = await make(o); await c.addInitScript(() => { for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[k] = () => {}; }); return c; };
  }
  return { browser: b, close: async () => { try { await b.close(); } finally { free(); } } };
}
export async function open(browser, url, { w = 390, h = 844, query = '', howto = false, dpr } = {}) {
  const phone = Math.min(w, h) < 600, ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr || (phone ? 2 : 1), hasTouch: phone && !dpr, isMobile: phone && !dpr });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + String(e.stack || e).slice(0, 500)));
  page.on('console', m => { const s = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/X4122|favicon|GPU stall/.test(s)) errs.push(m.type() + ' ' + s.slice(0, 300)); });
  if (!howto) await page.addInitScript(() => { try { localStorage.setItem('tt-howto', '1'); } catch {} });
  await page.goto(`${url}?mute=1${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game && (typeof GAME === 'undefined' || GAME.built), null, { timeout: 20000 });
  return { page, errs, ctx };
}
// a simple bot for the local chameleon: climbs its own branches, waits for hazards, twists at gaps
export const bot = page => page.evaluate(() => { setInterval(() => { try { if (window.__game.state !== 'play') return; const G = GAME, me = G.me(); if (!me) return; const l = G.next(me, me.y - 1.2);
  if (!l && G.canTwist(me)) G.twist(me); else if (l && !l.danger) { G.press(me); setTimeout(() => G.release(me), 60); } } catch (e) { console.error('bot ' + e); } }, 260); });
