/* global CHAM */
// Makes the share image and app icons from the game itself: npm run art
import { writeFileSync, mkdirSync } from 'node:fs'; import { serve, launch, open } from './browser.mjs';
const s = await serve(), b = await launch(); mkdirSync('icons', { recursive: true });
try {
  const { page, errs, ctx } = await open(b.browser, s.url, { w: 1050, h: 560, dpr: 1200 / 1050 });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: '#home :is(.stack, .icon), .motes { display: none !important } #home .logo { font-size: 112px !important; margin-top: 18px !important }' });
  await page.setViewportSize({ width: 1050, height: 551 });
  await page.waitForTimeout(900); await page.screenshot({ path: 'og.png' });
  // the hero's face on a leafy tile; maskable icons keep it inside the middle 80%
  const icon = (size, zoom, round) => page.evaluate(([size, zoom, round]) => {
    const T = W3.THREE, r = window.artR ||= new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(1024, 1024, false); r.setClearColor(0, 0);
    r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.NoToneMapping;
    if (!window.artS) { const S = window.artS = new T.Scene(), g = window.artG = CHAM.build(W3, 0); S.add(g); S.environment = new T.PMREMGenerator(r).fromScene((() => { const e = new T.Scene(); e.background = new T.Color(1, .92, .75); return e; })(), 0).texture; S.environmentIntensity = .42;
      const sun = new T.DirectionalLight(0xfff0cc, 2.1); sun.position.set(-2, 5, 5); S.add(sun); const rim = new T.DirectionalLight(0xffc070, 1.2); rim.position.set(-3, 2, -4); S.add(rim); }
    const g = window.artG; for (let i = 0; i < 60; i++) CHAM.pose(g, { t: 1 + i / 60, state: 'idle', mood: 'home', speed: 0, dir: 1, ang: 0, vy: 0, tongue: null, look: null, load: 0 });
    const box = new T.Box3().setFromObject(g), w = 1.5 / zoom, cx = box.max.x - .52, cy = box.max.y - .62, c = new T.OrthographicCamera(cx - w, cx + w, cy + w, cy - w, .1, 50); c.position.z = 20;
    r.render(window.artS, c);
    const o = document.createElement('canvas'); o.width = o.height = size; const x = o.getContext('2d'), k = size / 512; x.scale(k, k); x.imageSmoothingQuality = 'high';
    x.beginPath(); x.roundRect(0, 0, 512, 512, round ? 112 : 0); x.clip();
    const bg = x.createRadialGradient(256, 200, 20, 256, 256, 380); bg.addColorStop(0, '#ffe9a0'); bg.addColorStop(.55, '#ffc23d'); bg.addColorStop(1, '#f08a1c'); x.fillStyle = bg; x.fillRect(0, 0, 512, 512);
    x.drawImage(r.domElement, 0, 0, 512, 512); return o.toDataURL('image/png').split(',')[1];
  }, [size, zoom, round]);
  for (const [f, ...a] of [['icon-512', 512, 2.05, true], ['icon-192', 192, 2.05, true], ['favicon', 48, 2.2, true], ['maskable-512', 512, 1.6, false], ['apple-touch-icon', 180, 1.95, false]]) writeFileSync(`icons/${f}.png`, Buffer.from(await icon(...a), 'base64'));
  await ctx.close(); if (errs.length) console.log(errs.join('\n'));
} finally { await b.close(); s.stop(); }
