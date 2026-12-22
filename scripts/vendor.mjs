// Copies the pinned third-party files into vendor/ so the game needs no CDN and no build step to run.
// Run `npm run vendor` after changing a version in package.json, and commit the result.
import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';
const min = (entry, outfile, opts = {}) => build({ entryPoints: [entry], outfile, bundle: true, minify: true, legalComments: 'inline', logLevel: 'warning', ...opts });
await mkdir('vendor/fonts', { recursive: true });
await min('node_modules/three/build/three.module.js', 'vendor/three.module.min.js', { format: 'esm' });
await cp('node_modules/peerjs/dist/peerjs.min.js', 'vendor/peerjs.min.js');
await min('node_modules/qrcode-generator/dist/qrcode.js', 'vendor/qrcode.min.js', { bundle: false });
await cp('node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2', 'vendor/fonts/lilita-one.woff2');
await cp('node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2', 'vendor/fonts/nunito.woff2');
await cp('node_modules/three/LICENSE', 'vendor/LICENSE-three.txt');
await cp('node_modules/peerjs/LICENSE', 'vendor/LICENSE-peerjs.txt');
await cp('node_modules/@fontsource/lilita-one/LICENSE', 'vendor/fonts/LICENSE-lilita-one.txt');
await cp('node_modules/@fontsource-variable/nunito/LICENSE', 'vendor/fonts/LICENSE-nunito.txt');
