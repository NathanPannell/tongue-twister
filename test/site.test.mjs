// The Vercel build step (scripts/site.mjs) fills in what link previews and search need, and changes nothing the game runs on.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { siteFiles } from '../scripts/site.mjs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), day = '2026-12-22';
test('site: full addresses everywhere, under a sub-path too', () => {
  for (const url of ['https://example.com', 'https://example.com/games/tongue-twister/']) {
    const f = siteFiles(html, { url, day }), base = url.replace(/\/*$/, '/'), page = f['index.html'], head = page.slice(0, page.indexOf('</head>'));
    for (const tag of [`<link rel="canonical" href="${base}">`, `<meta property="og:url" content="${base}">`, `<meta property="og:image" content="${base}og.png">`]) assert.equal(head.split(tag).length, 2, tag);
    assert.equal(JSON.parse(head.match(/ld\+json">(.*?)<\/script>/)[1]).url, base);
    assert.match(f['robots.txt'], new RegExp(`Sitemap: ${base}sitemap.xml`)); assert.ok(f['sitemap.xml'].includes(`<loc>${base}</loc>`));
    assert.equal(page.slice(page.indexOf('</head>')), html.slice(html.indexOf('</head>')), 'the page body is untouched');
  }
});
test('site: analytics only when asked for, own image kept, only https addresses', () => {
  const src = '/_vercel/insights/script.js', url = 'https://example.com';
  assert.ok(!html.includes(src)); assert.ok(!siteFiles(html, { url, day })['index.html'].includes(src)); assert.ok(siteFiles(html, { url, day, analytics: true })['index.html'].includes(src));
  const own = siteFiles(html.replace('content="og.png"', 'content="https://cdn.example.com/a.png"').replace('co-op climb for two', 'co-op climb &amp; race for two'), { url, day })['index.html'];
  assert.equal(own.split('<meta property="og:image" content="https://cdn.example.com/a.png">').length, 2, 'a full address already there is kept'); assert.match(JSON.parse(own.match(/ld\+json">(.*?)<\/script>/)[1]).description, /climb & race/);
  assert.throws(() => siteFiles(html, { url: 'http://example.com', day }), /https/);
});
