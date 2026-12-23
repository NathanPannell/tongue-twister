// Vercel build step: index.html as committed works at any address, so the tags that need a full address are added here, per site.
// SITE_URL (or the project's own production address on Vercel) → canonical, link previews, structured data, robots.txt, sitemap.xml.
// WEB_ANALYTICS=1 → Vercel Web Analytics; leave it unset unless it is turned on for the project. Rewrites index.html in place, so don't run it in a checkout you commit from.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const plain = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function siteFiles(html, { url, analytics = false, day }) {
  const out = {}, site = new URL(url.replace(/\/*$/, '/')).href;
  if (!site.startsWith('https://')) throw new Error(`the site address must start with https:// (got ${site})`);
  const read = re => { const m = html.match(re); if (!m) throw new Error(`index.html: ${re} not found`); return m[1]; };
  const title = read(/<meta property="og:title" content="([^"]*)">/), text = read(/<meta property="og:description" content="([^"]*)">/), alt = read(/<meta property="og:image:alt" content="([^"]*)">/), about = read(/<meta name="description" content="([^"]*)">/), img = new URL(plain(read(/<meta property="og:image" content="([^"]*)">/)), site).href;          // a full address someone already put there is kept
  const game = { '@context': 'https://schema.org', '@type': 'VideoGame', name: plain(title), url: site, image: img, description: plain(about), genre: ['Platform game', 'Co-op'], playMode: ['SinglePlayer', 'CoOp'], gamePlatform: 'Web browser',
    applicationCategory: 'Game', operatingSystem: 'Any', inLanguage: 'en', author: { '@type': 'Person', name: 'Nathan Pannell', url: 'https://github.com/NathanPannell' }, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' } };
  const tags = [
    `<link rel="canonical" href="${esc(site)}">`, '<meta name="robots" content="index, follow, max-image-preview:large">',
    `<meta property="og:url" content="${esc(site)}">`, `<meta property="og:site_name" content="${title}">`, '<meta property="og:locale" content="en_CA">', '<meta property="og:image:type" content="image/png">',
    `<meta name="twitter:title" content="${title}">`, `<meta name="twitter:description" content="${text}">`, `<meta name="twitter:image" content="${esc(img)}">`, `<meta name="twitter:image:alt" content="${alt}">`,
    `<script type="application/ld+json">${JSON.stringify(game).replace(/</g, '\\u003c')}</script>`,
    ...(analytics ? ['<script defer src="/_vercel/insights/script.js"></script>'] : []),
  ];
  read(/(<\/head>)/);
  out['index.html'] = html.replace(/<meta property="og:image" content="[^"]*">/, () => `<meta property="og:image" content="${esc(img)}">`).replace('</head>', () => tags.join('\n') + '\n</head>');
  out['robots.txt'] = `User-agent: *\nAllow: /\nSitemap: ${site}sitemap.xml\n`;
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(site)}</loc><lastmod>${day}</lastmod></url></urlset>\n`;
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), host = process.env.VERCEL_PROJECT_PRODUCTION_URL, url = process.env.SITE_URL || (host && 'https://' + host);
  if (!url) console.log('No SITE_URL: serving index.html as committed.');
  else {
    const files = siteFiles(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url, analytics: process.env.WEB_ANALYTICS === '1', day: new Date().toISOString().slice(0, 10) });
    for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(root, f), body);
    console.log(`Stamped ${Object.keys(files).join(', ')} for ${url}`);
  }
}
