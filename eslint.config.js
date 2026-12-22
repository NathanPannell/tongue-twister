import js from '@eslint/js';
import globals from 'globals';
// The game is plain scripts sharing one global scope (see docs/CONTRACT.md), so cross-file names are declared here.
const shared = Object.fromEntries('W3 CHAM WORLD MUSIC UI GAME NET THEME MODES T Peer qrcode'.split(' ').map(n => [n, 'writable']));
export default [
  { ignores: ['vendor/', 'node_modules/', 'test-results/', '.claude/'] },
  js.configs.recommended,
  { files: ['js/**/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...shared } },
    rules: { 'no-undef': 'off', 'no-redeclare': 'off', 'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }], 'no-empty': ['error', { allowEmptyCatch: true }] } },
  { files: ['api/**/*.js'], languageOptions: { sourceType: 'commonjs', globals: globals.node } },
  { files: ['scripts/**/*.mjs', 'test/**/*.mjs', '*.js'], languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.browser, GAME: 'readonly', NET: 'readonly', W3: 'readonly' } }, rules: { 'no-empty': ['error', { allowEmptyCatch: true }], 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] } },
];
