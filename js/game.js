// GAME: the rules, level, physics, CPU buddy, camera and 3D placement of Tongue Twister. See docs/CONTRACT.md for the interface.
// Tap = sling to the next branch, hold = reel in softly, swipe down = drop a branch, TONGUE TWIST = haul to your buddy and get slung past them.
// It draws no text: the UI reads window.__game.hud, .result and .death.
const QUERY = new URLSearchParams(location.search);          // debug: ?y=60 starts 60 units up the tree, ?round=30 shortens the round
const ROUND = +QUERY.get('round') || 75;                     // seconds until the water covers the top
const S3 = 0.2;                                              // physics units -> 3D units
const T = {
  FINISH: 912, FIRST: 22, RUNG: 24, JITTER: 3, REACH: 32,    // the climb: rung height, and how far a tongue reaches upward
  X_MIN: 17, X_VAR: 8, PERCH: 1.2, GROUND: 4,
  WINDUP: 0.12, G: 217, ARC: 6,                              // sling: wind-up, gravity, how far it overshoots the branch
  REEL: 31, DROP: 95, HANG: 6,                               // reel and drop speeds, hang distance below a shut trap
  HAUL: 175, TWIST_MIN: 6, TWIST_FAR: 32, TWIST_PAST: 8,     // buddy must be this far above me (when either is at a gap / elsewhere); land at least PAST above them
  FALL_G: 70, STUN: 0.3, AUTO_GRAB: 32,                      // knocked: fall gravity, stun, and the drop after which the tongue saves you by itself
  BUFFER: 0.9, SWIPE: 30, FREEZE: 0.045,
  TRAP_OPEN: 2.0, TRAP_SHUT: 0.9, TRAP_WARN: 0.5, TRAP_GRACE: 0.12, MIN_TRAPS: 2, MIN_BIRDS: 3,
  BIRD_AMP: 40, BIRD_DX: 6, BIRD_DY: 4,
  WATER_START: -50, WATER_CALM: 4, WATER_MIN: 5, WATER_MAX: 36, WATER_BASE: 9, WATER_PULL: 0.6, WATER_FAR: 66, WATER_NEAR: 42,
  STEP: 1/90,
};
const TRAP_CYCLE = T.TRAP_OPEN + T.TRAP_SHUT;
const CAM = { YAW: 0.18, BACK: 15, HEIGHT: -4.5, FOV: 62, LEAD: 5.5, FAR_BACK: 24, FAR_HEIGHT: -6, WET_HEIGHT: 5, ASIDE: 0.4, WON_BACK: 11, SMOOTH: 0.3, FALL_SMOOTH: 0.2 };
const wide = () => Math.min(26, Math.max(CAM.BACK, 6.9/(Math.tan(CAM.FOV*Math.PI/360)*innerWidth/innerHeight)));   // tall phones: step back until the buddy's side of the tree is in the picture too
const SEAT = { LIFT: 0.46, TAIL: 0.62, HANG: 0.6, FLOAT: 0.4 };           // 3D: raises the model so its feet rest on the branch; where a buddy's tongue takes hold of you
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = v => { const k = clamp01(v); return k*k*(3 - 2*k); };
const lerp = (a, b, k) => a + (b - a)*k;
const flightTime = h => Math.sqrt(2*(h + T.ARC)/T.G) + Math.sqrt(2*T.ARC/T.G);
const calmMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const saved = {                                              // storage can throw inside an iframe
  get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
function spring(s, target, time, dt){                        // critically damped follow: s = { v, vel }
  const w = 2/time, x = w*dt, e = 1/(1 + x + 0.48*x*x + 0.235*x*x*x), d = s.v - target, k = (s.vel + w*d)*dt;
  s.vel = (s.vel - w*k)*e; s.v = target + (d + k)*e; return s.v;
}

const GAME = {
  clock: 0, el: 0, water: T.WATER_START, freezeT: 0,      // clock: seconds since the round began. Everything timed (traps, birds, water) reads it, so the netcode may nudge it to align two phones.
  leaves: [], traps: [], birds: [], lad: { '-1': [], '1': [] }, over: null, built: false, objs3: [], ch: null, cam: 0, mirror: 1,

  // ---------- players ----------
  newPlayer(i){
    const cpu = (modeDef().cpu || []).includes(i);
    return { cpu, side: i ? 1 : -1, x: 0, y: T.GROUND, vx: 0, vy: 0, dir: i ? -1 : 1, maxY: 0, k: i,
      ph: '', phT: 0, on: null, from: null, att: null, catchL: null,   // ph: '' sitting, wind, reel, air, twist, haul, drop, fall
      ground: true, out: false, held: false, swiped: false, buf: 0, stunT: 0, bonkAt: -9, missAt: -9, misses: 0, zo: 0, fallTop: 0, stillT: 0, climbs: 0, twists: 0,
      think: 0.8 };
  },
  me(){ return players.find(q => !q.remote && !q.cpu); },
  buddy(p){ return players.find(q => q !== p); },
  human(p){ return p && p.cpu ? this.me() : p; },                      // every local input drives my chameleon
  alone(p){ return players.every(q => q === p || q.out); },
  isMe(p){ return !p.cpu && !p.remote; },
  colOf(k){ const c = window.CHAM && Array.isArray(CHAM.cols) ? CHAM.cols : null; return (c && c[k]) || THEME.players[k % 2] || '#58c03a'; },
  pickKs(){                                                            // [me, buddy] colour indexes, always different
    const look = (window.__game && window.__game.look) || {}, me = Number.isInteger(look.me) ? look.me : 0;
    const buddy = Number.isInteger(look.buddy) ? look.buddy : 1; return [me, buddy === me ? (me === 1 ? 0 : 1) : buddy];
  },

  // ---------- round set-up ----------
  init(){
    for(const m of this.objs3) W3.remove(m);
    this.objs3 = []; this.clock = this.el = 0; this.water = T.WATER_START; this.freezeT = 0; this.over = null; this.debug = false;
    this.guest = !!(modeDef().remote && NET.guest); this.mirror = this.guest ? -1 : 1;     // the guest climbs ladder 1, mirrored, so "me" is always on the left
    let s = seed ^ 0x5bd1e995; this.cpuRand = () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x6D2B79F5 | 0; return ((s ^ s >>> 14) >>> 0)/4294967296; };   // the buddy's own dice: never touches the level's rng
    asset('MUSIC', 'mute', muted); if(AC && !this.musicReady){ this.musicReady = true; asset('MUSIC', 'init', AC, AC.destination, { muted }); }
    asset('MUSIC', 'start', seed); asset('MUSIC', 'danger', 0);
    this.dressPlayers(); this.buildLevel();
    for(const p of players) p.x = p.side*10;
    this.skipAhead(+QUERY.get('y')*5);
    this.tips = { learned: new Set([].concat(saved.get('tt-tips') || [])), swipeT: 0, trap: null, bird: null };
    this.view = null; this.warned = null; window.__game.result = window.__game.death = window.__game.sticker = null; this.updateTraps(); this.publishHud();
  },
  dressPlayers(){
    const ks = this.pickKs(); players.forEach((p, i) => { p.k = ks[i] ?? i; p.col = this.colOf(p.k); });
    if(this.built && this.chK !== ks.join()) this.buildChameleons(ks);
  },
  skipAhead(y){
    if(!(y > 0)) return;
    this.debug = true; this.clock = this.el = Math.min(1, y/T.FINISH)*45; this.water = y - 90;
    for(const p of players) this.sit(p, this.lad[p.side].find(l => l.y >= y) || this.lad[p.side].at(-1));
  },

  // ---------- level: uses only rng(), in a fixed order, so both phones build the same tree ----------
  buildLevel(){
    const N = Math.floor((T.FINISH - T.FIRST - T.RUNG)/T.RUNG) + 1, missing = this.planGaps(N), birds = this.planBirds(N, missing), traps = this.planTraps(N, missing, birds);
    this.leaves = []; this.lad = { '-1': [], '1': [] };
    for(let i = 0; i < N; i++) for(const role of [0, 1]){
      const x = T.X_MIN + rng()*T.X_VAR, y = T.FIRST + i*T.RUNG + rng()*T.JITTER, ph = rng()*TRAP_CYCLE; if(missing[role].has(i)) continue;
      const side = (role ? 1 : -1)*this.mirror, l = { x: side*x, y, side, rung: i, trap: traps[role].has(i), ph, danger: false, warn: 0, chompAt: -9 };
      this.leaves.push(l); this.lad[side].push(l);
    }
    this.goal = { x: 0, y: T.FINISH + 3, side: 0, goal: true }; this.leaves.push(this.goal);
    this.birds = birds; this.traps = this.leaves.filter(l => l.trap);
  },
  planGaps(N){                                                         // gaps alternate sides and share at least two rungs in between, so the pair can always leapfrog
    const missing = [new Set(), new Set()]; let k = 6 + (rng() < 0.4 ? 1 : 0), role = 0, first = true;
    while(k < N - 4){
      const len = first ? 1 : 1 + (rng() < 0.55 ? 1 : 0), finale = k > N*0.7; first = false;
      for(let j = 0; j < len; j++) missing[role].add(k + j);
      k += len + 2 + (rng() < (finale ? 0.25 : 0.5) ? 1 : 0); role = 1 - role;
    }
    return missing;
  },
  planTraps(N, missing, birds){                                        // never where a gap starts or ends, never on the rung a waiting buddy needs me to reach, never behind a bird, never two in a row
    const traps = [new Set(), new Set()], from = Math.floor(N*0.48);
    const fits = (role, i) => ![i - 1, i, i + 1].some(j => missing[role].has(j)) && !missing[1 - role].has(i) && !birds.some(b => b.rung + 1 === i) && !traps[role].has(i - 1) && !traps[role].has(i + 1);
    for(let i = from; i < N - 1; i++) for(const role of [0, 1]) if(rng() < lerp(0.45, 0.85, i/N) && fits(role, i)) traps[role].add(i);
    for(const role of [0, 1]) for(let i = N - 2; i >= from && traps[role].size < T.MIN_TRAPS; i--) if(fits(role, i)) traps[role].add(i);
    return traps;
  },
  planBirds(N, missing){                                               // each bird patrols the space between two rungs, never across a gap
    const birds = [], from = Math.floor(N*0.26);
    const fits = i => ![0, 1].some(r => missing[r].has(i) || missing[r].has(i + 1)) && !birds.some(b => Math.abs(b.rung - i) < 2);
    const add = i => birds.push({ rung: i, y: T.FIRST + (i + 0.5)*T.RUNG + T.JITTER, sp: 0.8 + rng()*0.5, ph: rng()*6.28, amp: T.BIRD_AMP });
    for(let i = from; i < N - 2; i++) if(rng() < (i < N*0.6 ? 0.8 : 0.35) && fits(i)) add(i);
    for(let i = from; i < N - 2 && birds.length < T.MIN_BIRDS; i++) if(fits(i)) add(i);
    return birds;
  },

  // ---------- hazards: pure functions of the clock ----------
  birdX(b, at = this.clock){ return this.mirror*Math.sin(at*b.sp + b.ph)*b.amp; },
  trapPhase(l, at){ return ((at + l.ph) % TRAP_CYCLE + TRAP_CYCLE) % TRAP_CYCLE; },       // 0..OPEN open, then shut
  trapBites(l, at = this.clock){ return !!l.trap && this.trapPhase(l, at) > T.TRAP_OPEN + T.TRAP_GRACE; },
  updateTraps(){
    for(const l of this.traps){
      const c = this.trapPhase(l, this.clock), held = players.some(p => p.on === l);      // a chameleon sitting in the trap holds it open
      l.danger = !held && c > T.TRAP_OPEN; l.warn = held || l.danger ? 0 : clamp01((c - T.TRAP_OPEN + T.TRAP_WARN)/T.TRAP_WARN);
    }
  },

  // ---------- finding branches ----------
  pool(p){ return this.alone(p) ? this.leaves.filter(l => !l.goal) : this.lad[p.side]; },  // on my own I may climb both sides, so gaps never strand me
  next(p, fromY){
    let best = null;
    for(const l of this.pool(p)) if(l.y > fromY + 3 && l.y < fromY + T.REACH && (!best || l.y < best.y)) best = l;
    return best || (this.goal && this.goal.y - fromY < T.REACH + 14 ? this.goal : null);
  },
  rescueBranch(p){                                                     // falling: the nearest branch the tongue can still save me with, just missed ones included
    let best = null;
    for(const l of this.pool(p)) if(l.y > p.y - 9 && l.y < p.y + T.REACH && !l.danger && (!best || l.y < best.y)) best = l;
    return best;
  },
  sitting(p){ return !p.ph && !p.out; },
  atGap(p){ return this.sitting(p) && p.y > T.FIRST && Math.abs(p.vy) < 6 && !this.next(p, p.y - T.PERCH); },

  // ---------- input (press / release / drag come from js/shell.js) ----------
  press(p){
    p = this.human(p); if(!p || p.out || this.over) return;
    p.held = true; p.swiped = false; this.tap(p);
  },
  tap(p){ if(this.ready(p)) this.climb(p); else p.buf = T.BUFFER; },   // too early: remembered and played on landing
  release(p, dx, dy){
    p = this.human(p); if(!p) return;
    if(dy !== undefined) this.drag(p, dx, dy);
    p.held = false; if(p.ph === 'reel' && !this.over) this.fling(p, p.att);
  },
  drag(p, dx, dy){                                                     // swipe down
    p = this.human(p); if(!p || !p.held || p.swiped || p.out || this.over) return;
    if(dy > T.SWIPE && dy > Math.abs(dx)*1.2){ p.swiped = true; p.held = false; p.buf = 0; this.down(p); }
  },
  ready(p){ return !p.out && !this.over && (!p.ph || (p.ph === 'fall' && p.stunT <= 0)); },

  // ---------- moves ----------
  climb(p, buffered){
    const falling = p.ph === 'fall', l = falling ? this.rescueBranch(p) : this.next(p, p.y - T.PERCH);
    if(!l){ if(!falling && !buffered && !p.ground){ p.missAt = this.clock; p.misses++; this.sfx(p, 'gap', 15); } return; }    // nothing in reach: the tongue flicks out, misses and snaps back
    if(l.danger && this.trapBites(l)){                                  // a remembered tap never walks into a shut trap
      if(!buffered){ l.chompAt = this.clock; this.sfx(p, 'chomp'); this.knock(p, 'trap'); } return; }
    if(!falling) p.climbs++;
    Object.assign(p, { ph: 'wind', phT: 0, from: p.on, on: null, att: l, catchL: null, ground: false, vx: 0, vy: 0, buf: 0, dir: Math.sign(l.x - p.x) || p.dir });
    this.sfx(p, 'thwip');
  },
  fling(p, l, ph = 'air'){                                             // THWANG: a ballistic arc that peaks just over the branch, then drops onto it
    const rise = Math.max(T.ARC, l.y + T.PERCH - p.y + T.ARC), up = Math.sqrt(2*rise/T.G);
    Object.assign(p, { ph, phT: 0, att: null, on: null, catchL: l, vy: up*T.G, vx: (l.x - p.x)/up });
    squash(p, 0.55); this.sfx(p, 'fling'); if(this.isMe(p)){ burst(...this.scr(p.x, p.y), '#fff6c8', 8, 0.5); this.punch(0.3); }
  },
  down(p){
    if(p.ph === 'haul' || p.ph === 'twist' || p.ground) return;
    const ref = p.on || p.from, top = (p.ph === 'wind' || p.ph === 'reel' || !p.ph) && ref ? ref.y : p.y;
    const below = this.pool(p).filter(l => l.y < top - 4 && l.y > this.water + 4).at(-1); if(!below) return;
    Object.assign(p, { ph: 'drop', phT: 0, att: below, on: null, catchL: null, vx: 0, vy: 0 }); this.sfx(p, 'thwip'); if(this.isMe(p)) this.learn('swipe');
  },
  canTwist(p){
    const b = p && this.buddy(p);
    if(!b || b.out || p.out || this.over || p.ph === 'haul' || p.ph === 'twist' || (b.ph === 'haul' && b.att === p)) return false;
    return b.y > p.y + (this.atGap(p) || this.atGap(b) ? T.TWIST_MIN : T.TWIST_FAR);     // otherwise only when well behind, so the button is not always up
  },
  twist(p, ui){
    if(ui) p = this.human(p);
    if(!p || !this.canTwist(p)) return;
    const b = this.buddy(p); p.twists++; p.misses = 0; if(this.isMe(p)) this.learn('twist', 'wait');
    Object.assign(p, { ph: 'haul', phT: 0, from: p.on, on: null, att: b, catchL: null, ground: false, buf: 0, held: false, dir: Math.sign(b.x - p.x) || p.dir });
    this.sfx(p, 'twist', 25);
  },
  twistTarget(p, b){                                                   // my first branch a little past my buddy; never a trap, nobody can aim this one
    return this.pool(p).filter(l => l.y > b.y + T.TWIST_PAST && !l.trap).sort((x, y) => x.y - y.y)[0] || this.goal;
  },
  knock(p, cause){                                                     // knocked into a fall; a tap, or in the end the tongue itself, catches you
    if(p.stunT > 0) return;
    Object.assign(p, { ph: 'fall', phT: 0, on: null, att: null, catchL: null, vx: -Math.sign(p.x || 1)*5, vy: -10, stunT: T.STUN, bonkAt: this.clock, fallTop: p.y, buf: 0 });
    this.sfx(p, cause === 'bird' ? 'squawk' : 'bonk', 40);
    if(!this.isMe(p)) return;
    burst(...this.scr(p.x, p.y), THEME.danger, 12, 0.9); shake = Math.max(shake, 0.8); window.__game.death = { cause, t: this.el };
  },
  sit(p, l){ Object.assign(p, { ph: '', phT: 0, on: l, from: l, att: null, catchL: null, ground: false, x: l.x, y: l.y + T.PERCH, vx: 0, vy: 0, dir: -Math.sign(l.x) || p.dir }); },
  land(p, l, soft){
    if(l.goal){ p.x = l.x; p.y = l.y; this.finish(true, 'sky'); return; }
    if(!soft && l.danger && this.trapBites(l)){ p.y = l.y + T.PERCH; l.chompAt = this.clock; this.sfx(p, 'chomp'); this.knock(p, 'trap'); return; }
    this.sit(p, l); this.updateTraps(); squash(p, soft ? 0.25 : 0.6); this.sfx(p, 'land');
    if(this.isMe(p)){ this.passed(l); if(!soft) this.freezeT = T.FREEZE; }
    if(p.buf > 0){ p.buf = 0; this.climb(p, true); }
  },
  drown(p){
    const gap = this.atGap(p);
    Object.assign(p, { out: true, ph: '', on: null, att: null, catchL: null, buf: 0, vx: 0, vy: 0, bonkAt: -9, outT: 0 });
    this.sfx(p, 'splash', [60, 40, 90]); if(this.isMe(p)){ burst(...this.scr(p.x, p.y), '#2aa6d8', 24, 1.2); window.__game.death = { cause: 'flood', t: this.el, gap }; }
  },

  // ---------- per frame ----------
  update(dt){
    this.clock += dt;
    if(this.over){ this.updateEnding(dt); return; }
    this.el = this.clock;
    this.updateTraps(); if(modeDef().remote) NET.tick(dt);
    let sim = Math.max(0, dt - this.freezeT); this.freezeT = Math.max(0, this.freezeT - dt);   // hit-pause: bodies stop, hazards do not
    while(sim > 1e-6 && !this.over){ const h = Math.min(T.STEP, sim); sim -= h; for(const p of players) if(!p.remote && !this.over) this.step(p, h); }
    this.updateWater(dt);
    if(!this.over) this.checkRound(dt);
    this.updateSound(); this.publishHud();
  },
  step(p, dt){
    p.sq = Math.max(0, (p.sq || 0) - dt*3); p.buf = Math.max(0, p.buf - dt); p.stunT = Math.max(0, p.stunT - dt); p.phT += dt;
    if(p.out) return;
    if(p.cpu) this.brain(p, dt);
    p.stillT = p.ph ? 0 : p.stillT + dt;
    if(p.ph && this.moves[p.ph]) this.moves[p.ph].call(this, p, dt);
    p.maxY = Math.max(p.maxY, p.y);
    if(p.ph === 'wind' || p.ph === 'reel' || p.ph === 'air') this.hitBirds(p);
  },
  moves: {
    wind(p){ if(p.phT < T.WINDUP) return; if(p.held){ p.ph = 'reel'; p.phT = 0; } else this.fling(p, p.att); },
    reel(p, dt){
      const l = p.att, shut = l.danger && this.trapBites(l), stop = shut ? T.HANG : 0;      // hang under a shut trap until it opens
      if(this.moveTo(p, l.x, l.y + T.PERCH - stop, T.REEL*Math.min(1, 0.6 + p.phT*3), dt) && !shut) this.land(p, l, true);
    },
    drop(p, dt){ if(this.moveTo(p, p.att.x, p.att.y + T.PERCH, T.DROP, dt)) this.land(p, p.att, true); },
    haul(p, dt){
      const b = p.att; if(b.out){ this.letFall(p); return; }
      const grip = this.gripOf(b); if(p.phT < T.WINDUP || !this.moveTo(p, grip.x, grip.y, T.HAUL, dt)) return;
      const to = this.twistTarget(p, b); b.sq = 0.5; this.fling(p, to, 'twist'); if(this.isMe(p)){ this.freezeT = T.FREEZE*1.6; window.__game.sticker = { cause: 'twist' }; burst(...this.scr(b.x, b.y), '#ff8fc4', 14, 1); }
    },
    air(p, dt){ this.fly(p, dt); }, twist(p, dt){ this.fly(p, dt); },
    fall(p, dt){
      p.vy -= T.FALL_G*dt; p.vx *= 1 - 3*dt; p.x += p.vx*dt; p.y += p.vy*dt;
      if(p.y <= T.GROUND){ Object.assign(p, { y: T.GROUND, ph: '', ground: true, on: null, from: null, vx: 0, vy: 0 }); return; }
      if(p.stunT <= 0 && (p.buf > 0 || p.fallTop - p.y > T.AUTO_GRAB)) this.climb(p, true);
    },
  },
  gripOf(b){                                                           // a buddy grabs me by the tail: behind me when my body is level, below me when I shoot upwards
    const up = b.ph === 'reel' || b.ph === 'twist' ? 1 : clamp01(b.vy/60); return { x: b.x - b.dir*lerp(SEAT.TAIL, 0.25, up)/S3, y: b.y - SEAT.HANG*up/S3 };
  },
  letFall(p){ Object.assign(p, { ph: 'fall', phT: 0, att: null, vx: 0, vy: 0, fallTop: p.y }); },
  moveTo(p, x, y, v, dt){                                              // straight line; true on arrival
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
    if(d <= v*dt + 0.01){ p.x = x; p.y = y; p.vx = p.vy = 0; return true; }
    p.vx = dx/d*v; p.vy = dy/d*v; p.x += p.vx*dt; p.y += p.vy*dt; if(Math.abs(p.vx) > 2) p.dir = Math.sign(p.vx); return false;
  },
  fly(p, dt){
    const l = p.catchL; p.vy -= T.G*dt; p.x += p.vx*dt; p.y += p.vy*dt;
    if(p.vy <= 0){ p.vx = 0; p.x = l.x; }
    if(l.goal ? p.y >= l.y : p.vy <= 0 && p.y <= l.y + T.PERCH) this.land(p, l, p.ph === 'twist');
  },
  hitBirds(p){
    if(this.birds.some(b => Math.abs(b.y - p.y) < T.BIRD_DY && Math.abs(this.birdX(b) - p.x) < T.BIRD_DX)) this.knock(p, 'bird');
  },
  updateWater(dt){                                                     // a fixed schedule that covers the top at ROUND, plus a rubber band so it is always worth fearing
    const swimmers = players.filter(p => !p.out && !p.cpu), low = Math.min(...(swimmers.length ? swimmers : players).map(p => p.y));
    const due = lerp(T.WATER_START, T.FINISH + 10, clamp01((this.el - T.WATER_CALM)/(ROUND - T.WATER_CALM)));
    if(this.el > T.WATER_CALM){
      const want = lerp(T.WATER_FAR, T.WATER_NEAR, clamp01(low/T.FINISH)), v = T.WATER_BASE + (low - this.water - want)*T.WATER_PULL;
      this.water += Math.max(T.WATER_MIN, Math.min(T.WATER_MAX, v))*dt;
    }
    this.water = Math.max(this.water, due);
    for(const p of players){ if(p.out) p.y = this.water; else if(!p.remote && !this.over && p.y < this.water - 1) this.drown(p); }
  },
  checkRound(dt){
    const me = this.me(), b = this.buddy(me);
    if(this.el >= ROUND){ this.finish(false, 'time'); return; }
    if(me.out && (!b || b.out || b.cpu)){ me.outT += dt; if(me.outT > 0.9) this.finish(false, 'flood'); }   // a living friend can still win it for both
  },
  updateSound(){
    const me = this.me(); asset('MUSIC', 'intensity', clamp01(Math.max(me.maxY/T.FINISH, this.danger()))); asset('MUSIC', 'danger', me.out ? 0 : this.danger());
    const l = this.sitting(me) ? this.next(me, me.y - T.PERCH) : null, near = l && l.warn > 0 ? l : null;
    if(near && this.warned !== near) asset('MUSIC', 'sfx', 'snapwarn'); this.warned = near;
  },
  danger(){ const me = this.me(); return clamp01(1 - (me.y - this.water - 12)/60); },
  sfx(p, name, vibrate){                                               // my buddy's sounds are quieter and to the right; only my own shake the phone
    if(!this.isMe(p)){ asset('MUSIC', 'sfx', name, { far: true }); return; }
    asset('MUSIC', 'sfx', name); if(vibrate) buzz(vibrate);
  },
  punch(k){ if(W3.ok && !calmMotion()) W3.cam.punch(k); },

  // ---------- CPU buddy: keeps you company, never races you; hurries when you need it ----------
  brain(p, dt){
    const me = this.me(), alive = me && !me.out, waiting = alive && this.atGap(me);
    if(waiting && this.canTwist(p)){ this.twist(p); return; }          // you are stuck and I am below you: come straight up, even in mid-air
    if(!this.ready(p)) return;
    const l = p.ph === 'fall' ? null : this.next(p, p.y - T.PERCH), lead = alive ? (p.y - me.y)/T.RUNG : 0, soon = alive && this.gapSoon(me);
    const hurry = waiting || lead < -0.6 || p.y - this.water < 30, brisk = lead < 0 || (soon && lead < 1);
    p.think -= dt*(hurry ? 6 : brisk ? 2.5 : 1); if(p.think > 0) return;
    if(p.ph === 'fall'){ this.climb(p); this.rethink(p); return; }
    if((!l || lead < -2.5) && this.canTwist(p) && !(alive && me.y > T.FINISH - T.RUNG*2.5)){   // the last leap is yours
      this.twist(p); this.rethink(p); return; }
    if(!l || (alive && lead > (soon ? 2.4 : 1)) || (l.goal && alive && p.y - this.water > 25)) return;
    if(this.hazardAhead(p, l)) return;
    p.held = this.cpuRand() < 0.3 && !hurry; this.climb(p); this.rethink(p);
  },
  rethink(p){ p.think = 0.3 + this.cpuRand()*0.35; },
  gapSoon(p){ return !this.lad[p.side].some(l => l.y > p.y + T.RUNG*0.5 && l.y < p.y + T.RUNG*1.5) || !this.lad[p.side].some(l => l.y > p.y + T.RUNG*1.5 && l.y < p.y + T.RUNG*2.5); },
  hazardAhead(p, l){
    const arrive = T.WINDUP + flightTime(l.y - p.y); if(l.trap && (l.danger || [0, 0.12, 0.3].some(s => this.trapBites(l, this.clock + arrive + s)))) return true;
    return this.birds.some(b => b.y > p.y && b.y < l.y && [0.15, 0.3, 0.5].some(s => Math.abs(this.birdX(b, this.clock + s) - p.x) < T.BIRD_DX + 4));
  },

  // ---------- the end ----------
  finish(win, why){                                                    // also called by the netcode when the friend gets there first
    if(this.over) return;
    const me = this.me(), b = this.buddy(me), mine = me.y >= this.goal.y - 1, time = Math.round(this.el*10)/10, old = +saved.get('tt-best') || 0;
    const newBest = !!win && !this.debug && !QUERY.get('round') && (!old || time < old); if(newBest) saved.set('tt-best', time);
    this.over = { win: !!win, why, time, height: Math.round(Math.min(T.FINISH, Math.max(me.maxY, b ? b.maxY : 0))/5), best: newBest ? time : old || null, newBest, twists: me.twists, finisher: !win ? null : mine ? 'me' : 'buddy' };
    window.__game.result = this.over; this.end = { t: 0, done: false, from: players.map(p => [p.x, p.y]), first: mine || !b ? me : b };
    asset('MUSIC', 'danger', 0); asset('MUSIC', 'sfx', win ? 'win' : 'lose'); asset('MUSIC', 'stop');
    if(win){ flash('#fff8c8', calmMotion() ? 0.2 : 0.45); for(const c of ['#ffffff', '#ff5fa6', '#ffe066']) burst(...this.scr(0, this.goal.y + 8), c, 16, 1.7); buzz([30, 40, 60]); }
    this.publishHud();
  },
  updateEnding(dt){
    const e = this.end; e.t += dt;
    if(this.over.win) this.celebrate(e);
    else for(const p of players) if(p.out) p.y = this.water;
    if(!e.done && e.t >= (this.over.win ? 2.3 : 0.9)){ e.done = true; gameOver(); }
  },
  celebrate(e){                                                        // slow motion out of the canopy, then the buddy is pulled up beside the winner
    const s = e.t < 0.6 ? e.t*0.35 : 0.21 + (e.t - 0.6);
    players.forEach((p, i) => {
      const first = p === e.first, k = first ? clamp01(s/1.1) : clamp01((s - 0.2)/0.9), [x0, y0] = e.from[i], up = this.goal.y + 18;
      const ex = 1 - (1 - k)*(1 - k), x = lerp(x0, p.side*9, ex), y = lerp(y0, up, ex) + Math.sin(Math.PI*k)*8;
      const pulled = !first && k > 0 && k < 1;
      Object.assign(p, { vx: (x - p.x)*30, vy: (y - p.y)*30, x, y, out: false, on: null, ground: false, catchL: null, dir: -p.side, ph: k >= 1 ? 'cheer' : pulled ? 'haul' : 'twist', att: pulled ? e.first : null, phT: 1 });
    });
  },

  // ---------- what the UI reads ----------
  publishHud(){
    const g = window.__game, me = this.me(), b = this.buddy(me); if(!g || !me) return;
    const up = y => clamp01(y/T.FINISH);              // canTwist: the button first appears where it is needed, at a gap
    g.hud = { toTop: Math.max(0, Math.ceil((T.FINISH - me.y)/5)), progress: up(me.y), buddy: b ? up(b.y) : 0, water: up(this.water), time: this.el,
      canTwist: !!b && this.canTwist(me) && (this.atGap(me) || this.tips.learned.has('twist')), atGap: this.atGap(me), misses: me.misses, aim: this.aim(me), tip: this.over || me.out ? null : this.tip(me), meK: me.k, buddyK: b ? b.k : 1,
      buddyName: b && b.remote ? 'Friend' : 'Buddy', danger: me.out ? 1 : this.danger() };
  },
  aim(me){ const l = this.sitting(me) && !this.over ? this.next(me, me.y - T.PERCH) : null; return l ? { x: l.x, y: l.y } : null; },
  learn(...names){ const L = this.tips.learned, n = L.size; names.forEach(x => L.add(x)); if(L.size > n) saved.set('tt-tips', [...L]); },
  tip(me){                                                             // the one lesson worth showing right now
    const L = this.tips.learned, fresh = n => !L.has(n);
    if(fresh('climb') && !this.atGap(me)) return 'climb';
    if(this.atGap(me)){ const can = this.canTwist(me); return can ? (fresh('twist') || me.misses > 1 ? 'twist' : null) : (fresh('wait') && me.stillT > 0.3) || me.misses > 1 ? 'wait' : null; }
    if(!this.sitting(me)) return null;
    const l = this.next(me, me.y - T.PERCH); if(!l || l.goal) return null;
    if(l.trap && fresh('trap')){ this.tips.trap = l; return 'trap'; }
    const bird = this.birds.find(b => b.y > me.y && b.y < l.y); if(bird && fresh('bird')){ this.tips.bird = bird; return 'bird'; }
    if(!l.trap && !bird && fresh('swipe') && me.climbs >= 4 && me.y - this.water > 40){
      if(!this.tips.swipeT) this.tips.swipeT = this.el; if(this.el - this.tips.swipeT < 3) return 'swipe'; this.learn('swipe'); }
    return null;
  },
  passed(l){                                                           // landing somewhere new is how lessons are learned
    const me = this.me(), k = this.tips; if(me.climbs >= 2) this.learn('climb');
    if(k.trap && l.y >= k.trap.y){ this.learn('trap'); k.trap = null; } if(k.bird && l.y > k.bird.y){ this.learn('bird'); k.bird = null; }
  },

  // ---------- 3D ----------
  build3d(){
    const T3 = this.T3 = W3.THREE, mat = c => W3.mat.toy(c);
    this.stub = { ball: new T3.SphereGeometry(1, 16, 12), cyl: new T3.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0),
      mat: { anchor: mat('#3fae4f'), trap: mat('#b23a6e'), bird: mat('#e2463b'), goal: mat('#ffe066'), trunk: mat('#8a5a35'), tongue: mat('#ff6fae'), water: mat('#2aa6d8') } };
    W3.cam.follow({ yaw: CAM.YAW, back: CAM.BACK, height: CAM.HEIGHT, fov: CAM.FOV, look: 0 }); W3.cam.target(0, 8, 0, true);
    const world = asset('WORLD', 'build', W3, { top: T.FINISH*S3 });
    if(world) W3.add(world); else W3.mesh(this.stub.cyl, this.stub.mat.trunk, 0, 0, -3.5).scale.set(1.7, T.FINISH*S3, 1.7);
    const water = asset('WORLD', 'water', W3);
    if(water) this.waterMesh = W3.add(water); else { this.waterMesh = W3.mesh(new T3.BoxGeometry(80, 60, 60).translate(0, -30, 0), this.stub.mat.water, 0, -4, 0); }
    this.up = new T3.Vector3(0, 1, 0); this.v3 = new T3.Vector3(); this.animT = 0;
    if(W3.motes) W3.motes(50, { col: '#ffe9a0', size: 0.08 });
    this.buildChameleons(this.pickKs()); this.warmUp(); this.built = true;
  },
  warmUp(){                                                            // compile every hazard's shaders now, not when the first bird flies in
    for(const [side, kind] of [[-1, 'anchor'], [1, 'anchor'], [-1, 'trap'], [1, 'trap'], [1, 'bird'], [0, 'goal']]) this.prop({ side }, kind);
    try { W3.warm(); } catch { /* only a head start */ }
    for(const m of this.objs3) W3.remove(m); this.objs3 = [];
  },
  buildChameleons(ks){
    if(this.ch) for(const g of this.ch) W3.remove(g);
    this.chK = ks.join();
    this.ch = ks.map(k => { let g = asset('CHAM', 'build', W3, k); if(g) g.userData.asset = true;
      else { g = new this.T3.Group(); const b = new this.T3.Mesh(this.stub.ball, W3.mat.toy(this.colOf(k))); b.scale.set(1.1, 0.7, 0.7); g.add(b); } return W3.add(g); });
  },
  prop(o, kind){                                                       // made the first time it comes near, removed in init()
    if(o.m) return o.m;
    const colours = this.pickKs(), g = asset('WORLD', kind, W3, { side: o.side, col: this.colOf(o.side > 0 ? colours[1] : colours[0]) });
    if(g){ g.userData.asset = true; o.m = W3.add(g); } else { o.m = W3.mesh(this.stub.ball, this.stub.mat[kind]); o.m.scale.set(0.8, 0.5, 0.4); }
    this.objs3.push(o.m); return o.m;
  },
  scr(x, y){ if(W3.ok && this.built){ const v = W3.toScreen(x*S3, y*S3, 0); if(v) return v; } return [CX + x*U, H - (y - this.cam)*U]; },
  draw(){
    if(!W3.ok || !this.built) return;
    const dt = paused ? 0 : Math.min(0.05, frameDt); this.animT += dt;
    this.moveCamera(dt); this.drawTree(); this.drawBirds(); this.drawWater(); players.forEach((p, i) => this.drawChameleon(p, i));
  },
  // The camera follows my chameleon only: it aims at where I will land, leads up the tree, and eases out when I stand still so I can find my buddy.
  focusOf(p){ const l = p.ph === 'air' || p.ph === 'twist' ? p.catchL : p.ph === 'haul' || p.ph === 'reel' ? p.att : null; return l ? { x: l.x || p.x, y: l.y } : p; },
  moveCamera(dt){
    const me0 = this.me(), b = this.buddy(me0), me = me0.out && b && b.remote && !b.out ? b : me0, won = this.over && this.over.win;
    const f = won ? { x: 0, y: this.goal.y + 12 } : this.focusOf(me), falling = me.ph === 'fall' || me.ph === 'drop';
    const still = won ? 0 : ease((me.stillT - (this.atGap(me) ? 0.1 : 0.5))/0.9), near = b && !b.out ? Math.max(-4, Math.min(3, (b.y - me.y)*S3*0.25)) : 0;
    const far = wide(), zoom = far/CAM.BACK;
    const x = me.out ? f.x*S3*0.6 : f.x*S3*lerp(zoom > 1.1 ? -0.05 : 0.7, zoom > 1.1 ? -0.05 : 0.35, still) + (zoom > 1.1 && !won ? CAM.ASIDE : 0), y = f.y*S3 + (won ? 2.5 : me.out ? 1.5 : lerp(CAM.LEAD*zoom, 3.5*zoom + near, still));
    if(!this.view) this.view = { x: { v: x, vel: 0 }, y: { v: y, vel: 0 }, still: { v: 0, vel: 0 }, yaw: { v: 0, vel: 0 }, wet: { v: 0, vel: 0 }, won: { v: 0, vel: 0 } };
    const v = this.view, wet = me.out ? 1 : 0; if(dt > 0){ spring(v.wet, wet, 0.22, dt); spring(v.won, won ? 1 : 0, 0.8, dt); spring(v.x, x, 0.45, dt); spring(v.y, y, falling ? CAM.FALL_SMOOTH : CAM.SMOOTH, dt); spring(v.still, still, still ? 0.5 : 0.35, dt); spring(v.yaw, won && !calmMotion() ? -0.75 : 0, 1.1, dt); }
    const my = me.y*S3; if(!won) v.y.v = Math.max(my - 0.5, Math.min(my + 9*zoom, v.y.v));                      // whatever happens I stay in frame
    Object.assign(W3.cam.rig, { yaw: CAM.YAW + v.yaw.v, back: lerp(lerp(far, Math.max(CAM.FAR_BACK, far), v.still.v), CAM.WON_BACK*zoom, Math.max(v.won.v, v.wet.v)), height: lerp(lerp(CAM.HEIGHT, CAM.FAR_HEIGHT, v.still.v), CAM.WET_HEIGHT, v.wet.v) });     // drowned: rise above the water so the splash reads
    W3.cam.target(v.x.v, v.y.v, 0, true); W3.cam.speed(calmMotion() ? 0 : Math.min(3, Math.abs(v.y.vel)*0.12)); this.cam = Math.max(0, me.y - 40);
  },
  inView(o){ const c = this.view.y.v/S3, on = o.y > c - 110 && o.y < c + 190; if(!on && o.m) o.m.visible = false; return on; },
  drawTree(){
    const me = this.me(), s = this.animT, aimed = this.sitting(me) && !this.over ? this.next(me, me.y - T.PERCH) : null;
    for(const l of this.leaves){
      if(!this.inView(l)) continue;
      const kind = l.goal ? 'goal' : l.trap ? 'trap' : 'anchor', g = this.prop(l, kind); g.visible = true; g.position.set(l.x*S3, l.y*S3, 0);
      asset('WORLD', 'pose', g, kind, { t: s, side: l.side, open: !l.danger, warn: l.warn || 0, chomp: this.clock - l.chompAt < 0.3, grabbed: players.some(p => p.on === l || p.att === l), aimed: aimed === l });
    }
    asset('WORLD', 'update', s, this.view.y.v, { water: this.water*S3 });
  },
  drawBirds(){
    for(const b of this.birds){ if(!this.inView(b)) continue;
      const g = this.prop(b, 'bird'), dir = Math.sign(Math.cos(this.clock*b.sp + b.ph))*this.mirror || 1; g.visible = true; g.position.set(this.birdX(b)*S3, b.y*S3, 0.3); asset('WORLD', 'pose', g, 'bird', { t: this.animT, dir }); }
  },
  drawWater(){ this.waterMesh.position.y = this.water*S3; asset('WORLD', 'pose', this.waterMesh, 'water', { t: this.animT }); },
  poseState(p){                                                        // the CHAM state for a player; the netcode sets the friend's ph
    if(p.out) return 'out'; if(this.over && !p.ph) return this.over.win ? 'cheer' : 'sad';
    return { wind: 'reel', reel: 'reel', haul: 'reel', air: 'fly', twist: 'twist', drop: 'drop', fall: 'fall', cheer: 'cheer' }[p.ph] || (p.ground ? 'idle' : 'sit');
  },
  lookAt(p){                                                           // world point for the eyes: whoever is hauling on my tail, the buddy at a gap, else the branch I am heading for
    const b = this.buddy(p); if(p.out || !b) return null; if(this.over) return { x: b.x*S3, y: b.y*S3 + SEAT.LIFT, z: 0.5 };
    const o = b.att === p ? b : p.att || p.catchL || (this.sitting(p) ? (this.atGap(p) ? b : this.next(p, p.y - T.PERCH)) : null);
    return o ? { x: o.x*S3, y: o.y*S3 + (o === b ? SEAT.LIFT : 0), z: o === b ? 0.5 : 0 } : null;
  },
  tongueOf(p, lift){                                                   // mouth-to-target vector in the group's space
    const l = p.att, miss = this.clock - p.missAt; if(!l && miss < 0.16 && !p.ph) return { x: -p.x*S3*0.25, y: 3 - lift, z: 0 }; if(!l || p.out) return null;
    const buddy = l === this.buddy(p), at = buddy ? this.gripOf(l) : l; return { x: (at.x - p.x)*S3, y: (at.y - p.y)*S3 + (buddy ? 0 : -lift), z: buddy ? 0 : -0.5 - p.zo, thick: buddy };
  },
  drawChameleon(p, i){
    const g = this.ch[i]; if(!g) return;
    const lift = p.out ? SEAT.FLOAT : SEAT.LIFT, winding = p.ph === 'wind' || (p.ph === 'haul' && p.phT < T.WINDUP), tongue = this.tongueOf(p, lift), bonk = this.clock - p.bonkAt;
    p.zo += ((p.ph === 'haul' || p.ph === 'twist' ? 0.9 : 0) - p.zo)*Math.min(1, frameDt*12);                                  // swing past in front of my buddy, not through them
    g.visible = true; g.position.set(p.x*S3, p.y*S3 + lift, 0.5 + p.zo);
    asset('CHAM', 'pose', g, { t: this.animT, state: this.poseState(p), dir: p.dir, side: p.side, ang: p.att ? 0 : Math.atan2(p.vx, 40)*0.5,
      speed: clamp01(Math.hypot(p.vx, p.vy)/115), vy: p.vy*0.5,                                   // vy: the model reads 30 as flat out, so half our units shows the turn at the top of the arc
      charge: winding ? clamp01(p.phT/T.WINDUP) : 0, bonk: p.ph === 'fall' && bonk >= 0 ? bonk : 9,   // dizzy only until I catch a branch
      tongue, look: this.lookAt(p) });
  },
};
