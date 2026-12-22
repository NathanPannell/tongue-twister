// Copies the pinned third-party files into vendor/ so the game needs no CDN and no build step to run.
// Run `npm run vendor` after changing a version in package.json, and commit the result.
import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const min = (entry, outfile, opts = {}) => build({ entryPoints: [entry], outfile, bundle: true, minify: true, legalComments: 'inline', logLevel: 'warning', ...opts });
await mkdir('vendor/fonts', { recursive: true });
await min('node_modules/three/build/three.module.js', 'vendor/three.min.js', { format: 'iife', globalName: 'THREE' });   // a classic script also loads from file:// and in sandboxed iframes, where module imports are blocked
await writeFile('vendor/peerjs.min.js', (await readFile('node_modules/peerjs/dist/peerjs.min.js', 'utf8')).replace(/\n\/\/# sourceMappingURL=.*/, '\n'));
await min('node_modules/qrcode-generator/dist/qrcode.js', 'vendor/qrcode.min.js', { bundle: false });
// The title font is inlined: a sandboxed iframe may not fetch font files unless the host sends CORS headers.
await writeFile('vendor/fonts/lilita-one.css', `@font-face{font-family:'Lilita One';font-display:block;src:url(data:font/woff2;base64,${(await readFile('node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2')).toString('base64')}) format('woff2')}\n`);
await cp('node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2', 'vendor/fonts/nunito.woff2');
await cp('node_modules/three/LICENSE', 'vendor/LICENSE-three.txt');
await cp('node_modules/peerjs/LICENSE', 'vendor/LICENSE-peerjs.txt');
await cp('node_modules/@fontsource/lilita-one/LICENSE', 'vendor/fonts/LICENSE-lilita-one.txt');
await cp('node_modules/@fontsource-variable/nunito/LICENSE', 'vendor/fonts/LICENSE-nunito.txt');
