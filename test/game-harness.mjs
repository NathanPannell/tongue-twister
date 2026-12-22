// Runs the real js/game.js without a browser: the few globals it needs from js/shell.js are stubbed, and bots play thousands of rounds quickly.
import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const prelude = `
  const { Math, Object, Array, Number, Set, JSON } = globalThis, window = {}, sounds = [];   // '~' marks a buddy's sound. Local names: global lookups inside a vm context are slow
  let store = {}, storageBroken = false;
  const location = { search: '' }; class URLSearchParams { get(){ return null; } }
  const localStorage = { getItem(k){ if(storageBroken) throw new Error('blocked'); return k in store ? store[k] : null; }, setItem(k, v){ if(storageBroken) throw new Error('blocked'); store[k] = String(v); } };
  const addEventListener = () => {}, matchMedia = () => ({ matches: false });
  const THEME = { players: ['#0f0', '#f0f'], danger: '#f00' }, U = 5, W = 390, H = 844, CX = 195, CY = 422, AC = null, muted = true;
  const W3 = { ok: false, remove(){} }, NET = { tick(){}, guest: false, peer: null };
  let seed = 1, state = 'title', mode = 'cpu', players = [], t = 0, shake = 0, paused = false, overs = 0;
  const modeDef = () => mode === 'cpu' ? { cpu: [1] } : { remote: [1] };
  function rng(){ rngCalls++; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0)/4294967296; } let rngCalls = 0;
  let danger = -1; const asset = (n, f, a, b) => { if(n !== 'MUSIC') return; if(f === 'sfx') sounds.push(a + (b && b.far ? '~' : '')); if(f === 'danger') danger = a; }, buzz = () => {}, squash = (o, k) => { o.sq = k; }, flash = () => {}, burst = () => {};
  const gameOver = () => { overs++; state = 'over'; };
  window.__game = {};
  function begin(s, m){ mode = m || 'cpu'; seed = s; state = 'play'; t = 0; overs = 0; sounds.length = 0; players = [0, 1].map(i => ({ remote: mode === 'friend' && i === 1, alive: true, ...GAME.newPlayer(i) })); GAME.init(); }
  function tick(dt){ if(state === 'play' && !paused){ t += dt; GAME.update(dt); } }
`;
const bots = `
  const dice = s => () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0)/4294967296; };
  const birdNear = (me, l, d) => GAME.birds.some(b => b.y > me.y && b.y < l.y && Math.abs(GAME.birdX(b) - me.x) < d);
  // the same bot as scripts/browser.mjs: every 260 ms, no thought beyond 'is it open'
  function trivialBot(){ let next = 0, up = 0; return now => { const me = GAME.me(); if(up && now >= up){ up = 0; GAME.release(me); } if(now < next) return; next = now + 0.26;
    const l = GAME.next(me, me.y - 1.2); if(!l && GAME.canTwist(me)) GAME.twist(me); else if(l && !l.danger){ GAME.press(me); up = now + 0.06; } }; }
  // hammers the screen ten times a second and twists whenever it can
  function masher(){ let next = 0; return now => { if(now < next) return; next = now + 0.1; const me = GAME.me(); if(GAME.canTwist(me)) GAME.twist(me); else { GAME.press(me); GAME.release(me); } }; }
  // a person: looks, thinks, sometimes hesitates, misjudges a trap or a bird, holds instead of tapping now and then
  function person(r, o){ let act = o.first, up = 0, was = ''; return now => { const me = GAME.me(); if(up && now >= up){ up = 0; GAME.release(me); }
    const falling = me.ph === 'fall', key = falling ? 'fall' : GAME.sitting(me) ? 's' + (me.on ? me.on.rung : -1) + (GAME.canTwist(me) && GAME.atGap(me)) : 'busy';
    if(key !== was){ was = key; act = now + o.react(r) + (r() < o.hesitate ? 0.4 + r()*0.7 : 0) + (me.climbs < 2 ? o.first*0.5 : 0); }
    if(key === 'busy' || now < act) return;
    const hold = r() < o.hold ? 0.8 : 0.07 + r()*0.12;
    if(falling){ GAME.press(me); up = now + hold; act = now + 0.4; return; }
    if(GAME.atGap(me)){ if(GAME.canTwist(me)) GAME.twist(me, true); else if(r() < 0.3) GAME.press(me); act = now + 0.4; return; }
    const l = GAME.next(me, me.y - 1.2), risky = l && ((l.danger || l.warn > 0) || birdNear(me, l, 13));
    if(risky && r() > o.mistake){ act = now + (o.expert ? 0.03 : 0.1 + r()*0.25); return; }
    GAME.press(me); up = now + hold; act = now + 0.3; }; }
  const average = s => { const r = dice(s*7 + 3); return person(r, { react: q => 0.3 + q()*0.2, hesitate: 0.22, mistake: 0.2, hold: 0.2, first: 1.6 }); };
  const expert = s => { const r = dice(s*5 + 1); return person(r, { react: q => 0.03 + q()*0.05, hesitate: 0, mistake: 0, hold: 0, first: 0.3, expert: true }); };
  const BOTS = { trivial: trivialBot, masher, average, expert };
  // plays one round to the results screen and measures what the player went through
  function round(s, bot, o){ o = o || {}; begin(s, o.mode); const play = BOTS[bot](s), dt = 1/45; if(o.soloAt === 0) loseBuddy();
    const m = { knocks: 0, idle: 0, firstGap: 0, water: 0, minLead: 1e9, maxLead: 0, leads: 0, n: 0 }; let idle = 0, death = null;
    for(let i = 0; i < 45*90 && state === 'play'; i++){
      if(o.soloAt && i === Math.round(o.soloAt*45)) loseBuddy();
      if(!GAME.over) play(GAME.clock); tick(dt);
      const me = GAME.me(); if(GAME.over) continue;
      idle = GAME.atGap(me) && !GAME.canTwist(me) ? idle + dt : 0; m.idle = Math.max(m.idle, idle);
      if(!m.firstGap && GAME.atGap(me)) m.firstGap = GAME.el;
      if(window.__game.death !== death){ death = window.__game.death; if(death && death.cause !== 'flood') m.knocks++; }
      if(GAME.el > 10 && !me.out){ const lead = me.y - GAME.water; m.minLead = Math.min(m.minLead, lead); m.maxLead = Math.max(m.maxLead, lead); m.leads += lead; m.n++; }
      if(!m.water && GAME.water >= T.FINISH) m.water = GAME.el;
    }
    return { ...m, lead: m.leads/m.n, overs, el: GAME.el, y: GAME.me().y, ...window.__game.result }; }
  function loseBuddy(){ const b = GAME.buddy(GAME.me()); b.out = true; b.ph = ''; b.on = null; }
`;
export function load(){ const ctx = vm.createContext({ console }); return vm.runInContext('(() => {' + prelude + '\n' + source + '\n' + bots + '\nreturn js => eval(js); })()', ctx, { filename: 'game.js' }); }
export const pct = (list, q) => { const a = [...list].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length*q))] : NaN; };
