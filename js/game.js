// ===================================================================
// GAME: the only section that changes per game. Keep the interface:
// newPlayer(i, n) → per-player fields · init() · press(p) · update(dt) · draw()
// Use players[], addScore(p, n, x, y), kill(p), burst(), floatText(), sfx, U, W, H, CX, CY.
// Placeholder: dodge the falling blocks, press to jump lanes. Replace it.
// ===================================================================
// ---- Tongue Chameleons: hold = sticky tongue onto a leaf and swing, release = fling. First to the flower wins.
// ---- Tongue Twister: drag back and let go to shoot your tongue at an anchor; it yanks you in, loads and launches you. Burst through the canopy first.
const ROUND = +new URLSearchParams(location.search).get('round') || 85;    // the flood reaches the canopy at ROUND seconds
const S3 = 0.2;                                              // physics units -> 3D units (x ±40 → ±8, finish 520 → 104)
const T = { G: 62, REACH: 52, CONE: 0.62, YANK: 95, LOAD: 0.3, LAUNCH: 30, LAUNCH_K: 0.85, VMAX: 85, FINISH: 520, Z1: 170, Z2: 350, STEAL: false, FRUIT_HIT: 6, ANCHOR_HIT: 7, SHOT: 0.13, HANG: 0.25, BASK: 0.7, FRUIT_STA: 0.12 };
const tune = new URLSearchParams(location.search);          // dials: ?steal=1 (tongue the rival's anchor to yank it loose)
if(tune.get('steal')) T.STEAL = true;
const GAME = {
  left: ROUND, cam: 0, leaves: [], birds: [], bugs: [], over: null, water: -20,
  newPlayer(i, n){ return { x: n > 1 ? (i ? 6 : -6) : 0, y: 4, vx: 0, vy: 0, att: null, ph: '', phT: 0, ground: true, aim: null, aimOn: false,
    cpu: !!(modeDef().cpu || []).includes(i), waitT: 0, bonkT: 0, stunT: 0, fruit: 0, chain: 0, airT: 0, deadT: 0, cause: '', maxY: 4, dir: i ? -1 : 1, tongueT: 0, k: i, lnch: 0, gulp: null, sta: 1, slipT: 0 }; },
  init(){
    if(this.objs3) for(const m of this.objs3) W3.remove(m); this.objs3 = [];
    const ks = this.pickKs(); if(modeDef().remote && NET.peer && NET.peer.k !== undefined && +NET.peer.k !== ks[0]) ks[1] = +NET.peer.k; players.forEach((p, i) => { p.k = ks[i] ?? i; p.col = this.colOf(p.k); });
    if(this.built && this.chK !== ks.join()) this.mkCh(ks);
    this.left = ROUND; this.cam = 0; this.over = null; this.water = -70; this.skyT = 0; window.__game.result = null; window.__game.death = null;
    if(AC && !this.musInit){ this.musInit = true; asset('MUSIC', 'init', AC, AC.destination, { muted }); }
    asset('MUSIC', 'mute', muted); asset('MUSIC', 'start', seed);
    this.leaves = []; this.birds = []; this.bugs = [];
    let y = 22, px = 0;                                      // fewer, spaced-out anchors: one per tier, sometimes two
    while(y < T.FINISH - 10){
      const two = rng() < 0.3;
      px = Math.max(-30, Math.min(30, px + (rng() < 0.5 ? -1 : 1)*(10 + rng()*16)));
      this.leaves.push({ x: px, y: y + rng()*3, trap: false, sun: rng() < 0.28 });
      if(two) this.leaves.push({ x: Math.max(-30, Math.min(30, -px*0.6 + (rng() - 0.5)*10)), y: y + 3 + rng()*4, trap: y > T.Z2 && rng() < 0.6 });
      if(rng() < 0.55) this.bugs.push({ id: this.bugs.length, gold: y > T.Z1 && rng() < 0.22, x: Math.max(-30, Math.min(30, px + (rng() - 0.5)*22)), y: y + 6 + rng()*6, eaten: false });
      y += 17 + rng()*6;
    }
    const y0 = +tune.get('y'); if(y0 > 0) for(const p of players){ p.y = y0*5; p.maxY = p.y; p.ground = false; p.vy = 30; this.water = Math.min(this.water, p.y - 60); this.left = ROUND*(1 - p.y/T.FINISH*0.8); }
    this.leaves.push({ x: 0, y: T.FINISH + 3, trap: false, goal: true });
    for(let by = T.Z1 + 25; by < T.Z2; by += 45 + rng()*20) this.birds.push({ y: by, sp: 0.8 + rng()*0.6, ph: rng()*6.28, amp: 18 + rng()*12 });
  },
  viewH(){ return W3.ok ? 160 : H / U; },
  toScreen(x, y){ return [CX + x*U, H - (y - this.cam)*U]; },
  me(){ return players.find(q => !q.remote && !q.cpu); },
  colOf(k){ const c = window.CHAM && Array.isArray(CHAM.cols) ? CHAM.cols : null; return (c && c[k]) || THEME.players[k % 2] || '#58c03a'; },
  pickKs(){ return [0, 1]; },                                  // colours match the ladders: you green (left), buddy purple (right)
  busy(p){ return (!!p.ph && p.ph !== 'rest') || p.out || p.stunT > 0 || p.slipT > 0 || this.over; },
  // ---- input: drag back (anywhere) to aim, the line points the opposite way and snaps to an anchor or fruit; let go to fire
  press(p){ if(p.cpu) p = this.me(); if(!p) return; p.aimOn = true; p.aim = this.pick(p, 0, 1); },
  drag(p, dx, dy){ if(p.cpu) p = this.me(); if(!p) return; const d = Math.hypot(dx, dy); if(d < 14) return; p.aim = this.pick(p, -dx/d, dy/d); },
  release(p, dx, dy){ if(p.cpu) p = this.me(); if(!p) return; const d = Math.hypot(dx || 0, dy || 0);
    if(d >= 14) p.aim = this.pick(p, -dx/d, dy/d); else if(d < 14 && dy < -30) p.aim = this.pick(p, dx/d, -dy/d);   // flick up shortcut
    p.aimOn = false; if(p.aim && !this.busy(p)) this.fire(p, p.aim); p.aim = null; },
  letGo(p){ this.release(p, 0, 0); },
  pick(p, ax, ay){                                           // best target along the aim direction (x right, y up)
    let best = null, bs = -1e9;
    const consider = (o, kind) => { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy); if(d < 3 || d > T.REACH) return;
      const c = (dx*ax + dy*ay)/d; if(c < T.CONE) return; const sc = c*2 - d/T.REACH*0.6 + (kind === 'fruit' ? 0.15 : 0); if(sc > bs){ bs = sc; best = { o, kind }; } };
    for(const l of this.leaves) consider(l, l.trap ? 'trap' : 'anchor');
    for(const g of this.bugs) if(!g.eaten) consider(g, 'fruit');
    for(const q of players) if(q !== p && q.deadT <= 0 && !q.ground) consider(q, 'partner');
    return best;
  },
  fire(p, a){
    const o = a.o; p.tongueT = 0; p.dir = Math.sign(o.x - p.x) || p.dir; asset('MUSIC', 'sfx', 'thwip');
    if(a.kind === 'fruit'){ o.eaten = true; o.by = p; this.addFruit(p, o.gold ? 5 : 1); p.gulp = { x: o.x, y: o.y, t: 0.18 }; floatText(o.gold ? '+5' : '+1', ...this.scr(o.x, o.y), '#ffe066', 0.8); burst(...this.scr(o.x, o.y), '#ffb02e', 14, 0.9); sfx.point(2); asset('MUSIC', 'sfx', 'bug'); squash(p, 0.3); return; }
    if(a.kind === 'trap'){ o.chomp = 1; asset('MUSIC', 'sfx', 'chomp'); this.knock(p, 'trap'); return; }
    if(p.sta < T.SHOT*0.5){ this.slip(p); return; }
    p.sta = Math.max(0, p.sta - T.SHOT); if(p.ph === 'rest'){ p.ph = ''; p.att = null; }
    if(a.kind === 'partner' && o.y < p.y - 2 && !o.remote && !o.out){       // partner below or falling: reel them up to you
      o.att = p; o.ph = 'yank'; o.phT = 0; o.ground = false; o.dist = Math.hypot(o.x - p.x, o.y - p.y); o.leap = false; o.rescued = true; o.stunT = 0;
      floatText('RESCUE! ♥', ...this.scr(o.x, o.y + 6), '#ff6fae', 0.9); burst(...this.scr(o.x, o.y), '#ff6fae', 18, 1); asset('MUSIC', 'sfx', 'grab'); return; }
    p.leap = a.kind === 'partner';
    if(p.leap){ o.vy = Math.min(o.vy, 0) - 14; if(o.ph === 'load') o.phT = Math.max(0, o.phT - 0.15); floatText('LEAPFROG!', ...this.scr(o.x, o.y + 6), '#ffe066', 0.8); }
    p.att = o; p.ph = 'yank'; p.phT = 0; p.ground = false; p.dist = Math.hypot(o.x - p.x, o.y - p.y);
    p.chain = p.airT < 1.2 && !p.ground ? p.chain + 1 : 1; asset('MUSIC', 'sfx', 'grab');
    burst(...this.scr(o.x, o.y), '#ff6fae', 8, 0.6); if(W3.ok) W3.cam.punch(0.25);
  },
  die(p, cause){
    if(p.deadT > 0 || this.over) return;
    p.cause = cause; p.deadT = 1.4; p.att = null; p.ph = ''; p.aim = null;
    const [sx, sy] = this.scr(p.x, p.y);
    burst(sx, sy, '#2aa6d8', 24, 1.3); buzz([60, 40, 90]); asset('MUSIC', 'sfx', 'fall');
    p.out = true;
    if(!p.cpu && !p.remote){ this.death = { cause, lives: 0, t }; window.__game.death = this.death; this.popT = 1.4; }
    if(players.every(q => q.out)) setTimeout(() => this.finish(false, 'flood'), 900);    // the water got everyone
  },
  knock(p, cause){                                           // birds and flytraps: knocked down a tier, lose a fruit
    if(p.stunT > 0) return;
    p.att = null; p.ph = ''; p.stunT = 0.6; p.vy = -18; p.vx = (Math.random() - 0.5)*20;
    if(this.team() > 0){ const q = p.fruit > 0 ? p : players.find(x => x.fruit > 0); if(q){ q.fruit--; q.score = q.fruit; } floatText('-1', ...this.scr(p.x, p.y + 4), THEME.danger, 0.8); }
    asset('MUSIC', 'sfx', cause === 'bird' ? 'squawk' : 'chomp'); burst(...this.scr(p.x, p.y), THEME.danger, 14, 1); buzz(40);
    if(!p.cpu && !p.remote){ this.death = { cause, lives: 1, t }; window.__game.death = this.death; this.popT = 1.0; }
  },
  slip(p){ p.att = null; p.ph = ''; p.slipT = 0.9; p.vy = Math.min(p.vy, -6); floatText('SLIP!', ...this.scr(p.x, p.y + 5), THEME.danger, 0.7); asset('MUSIC', 'sfx', 'fall'); buzz(30); },
  team(){ return players.reduce((n, q) => n + (q.fruit || 0), 0); },
  addFruit(p, n){ p.sta = Math.min(1, p.sta + T.FRUIT_STA); p.fruit += n; p.score = p.fruit; sfx.point(2); asset('MUSIC', 'sfx', 'bug'); },
  finish(win, why){
    if(this.over) return;
    const me = this.me(), them = players.find(q => q !== me);
    this.over = { win, why, team: this.team(), me: this.team(), them: null, mine: me.fruit, partner: them ? them.fruit : 0, height: Math.floor(me.maxY/5) }; window.__game.result = this.over;
    asset('MUSIC', 'stop'); asset('MUSIC', 'sfx', win ? 'win' : 'lose'); if(win && typeof confetti === 'function') confetti();
    setTimeout(gameOver, why === 'sky' ? 1400 : 700);
  },
  overTitle(){ const o = this.over; return o && o.win ? 'WE WIN!' : 'WE LOSE'; },
  brain(p, dt){                                              // CPU: fires up the tree at a steady rhythm, rubber-banded to you, sometimes greedy for fruit
    if(this.busy(p) || p.bonkT > 0) return;
    if(p.ph === 'rest' && p.sta < 0.9) return;
    const me = this.me(), lead = me ? p.y - me.y : 0, wait = (lead > 40 ? 0.9 : lead < -40 ? 0.3 : 0.5) + (p.ground ? 0.6 : 0);
    p.waitT += dt; if(p.waitT < wait || (!p.ground && p.vy > 18)) return;
    const me2 = this.me(); let a = null;
    if(me2 && !me2.out && !me2.ground && me2.y > p.y + 8 && Math.hypot(me2.x - p.x, me2.y - p.y) < T.REACH) a = { o: me2, kind: 'partner' };
    if(!a && me2 && !me2.out && !me2.att && (me2.vy < -25 || me2.slipT > 0) && me2.y < p.y - 4 && Math.hypot(me2.x - p.x, me2.y - p.y) < T.REACH) a = { o: me2, kind: 'partner' };
    if(!a) a = this.pick(p, (rng() - 0.5)*0.6, p.sta < 0.35 ? 1 : 1); if(!a) return;
    if(a.kind === 'trap' && rng() < 0.9) return;
    p.waitT = 0; this.fire(p, a);
  },
  update(dt){
    levelT = 0;
    dt = Math.min(dt, 1/30);
    this.left = Math.max(0, this.left - dt);
    this.water = -70 + (T.FINISH + 70)*(1 - this.left/ROUND);
    const me = this.me();
    if(this.left <= 0 && !this.over) this.finish(false, 'time');
    for(const b of this.leaves) if(b.chomp) b.chomp = Math.max(0, b.chomp - dt*2);
    for(const p of players){
      if(p.remote) continue;
      p.sq = Math.max(0, p.sq - dt*3); p.tongueT = Math.min(1, p.tongueT + dt*12);
      if(p.gulp){ p.gulp.t -= dt; if(p.gulp.t <= 0) p.gulp = null; }
      if(p.out){ p.deadT = Math.max(0.01, p.deadT - dt); p.vy = Math.max(-8, p.vy - T.G*dt*0.2); p.y += p.vy*dt*0.3; continue; }
      if(this.over && this.over.why !== 'sky') continue;
      p.bonkT = Math.max(0, p.bonkT - dt); p.stunT = Math.max(0, p.stunT - dt); p.slipT = Math.max(0, p.slipT - dt); if(p.ph !== 'load') p.sta = Math.min(1, p.sta + (p.ground ? 0.8 : 0.05)*dt);
      if(p.cpu && !this.over) this.brain(p, dt);
      if(p.ground){ p.vx = 0; p.vy = 0; if(this.water > p.y - 1 && !p.out) this.die(p, 'flood'); continue; }
      if(p.ph === 'yank'){                                    // the tongue snaps tight and reels you in fast
        const l = p.att, dx = l.x - p.x, dy = l.y - p.y, d = Math.hypot(dx, dy) || 1, v = Math.max(T.YANK, d*4);
        p.vx = dx/d*v; p.vy = dy/d*v; p.yx = dx/d; p.yy = dy/d;
        if(d < v*dt + 1.5){ p.x = l.x; p.y = l.y - 1.2; p.vx = 0; p.vy = 0; p.ph = l.sun && !l.goal ? 'rest' : 'load'; p.phT = 0; if(p.ph === 'rest') asset('MUSIC', 'sfx', 'bug'); squash(p, 0.6); hitstop(0.04); if(W3.ok) W3.cam.punch(0.4); }
        else { p.x += p.vx*dt; p.y += p.vy*dt; }
      } else if(p.ph === 'rest'){                             // basking on a sunbeam branch: stamina refills fast; fire to leave
        p.x = p.att.x; p.y = p.att.y - 1.2; p.vx = p.vy = 0; p.sta = Math.min(1, p.sta + T.BASK*dt); p.airT = 0;
      } else if(p.ph === 'load'){
        p.sta = Math.max(0, p.sta - T.HANG*dt); if(p.sta <= 0){ this.slip(p); continue; }                             // stretch... (rival can't share it meanwhile)
        p.phT += dt; p.x = p.att.x; p.y = p.att.y - 1.2 - Math.sin(p.phT/T.LOAD*Math.PI)*1.2;
        if(p.phT >= T.LOAD){                                   // ...and THWANG: launched up past the anchor, harder the farther the grab
          const sp = Math.min(T.VMAX*(p.leap ? 1.2 : 1), (T.LAUNCH + p.dist*T.LAUNCH_K) * (p.leap ? 1.45 : 1) * (p.chain >= 3 ? 1.12 : 1));
          let lx = (p.yx || 0)*0.55, ly = 1; const n = Math.hypot(lx, ly); lx /= n; ly /= n;
          p.vx = lx*sp; p.vy = ly*sp; p.att = null; p.ph = ''; p.airT = 0; p.lnch = 1;
          asset('MUSIC', 'sfx', 'fling'); squash(p, 0.5); shake = Math.max(shake, p.leap ? 2 : 1); if(W3.ok){ W3.cam.punch(p.leap ? 1.1 : 0.7); } hitstop(0.05); p.leap = false;
          if(p.chain >= 3) asset('MUSIC', 'sfx', 'chain', p.chain);
        }
      } else {
        p.airT += dt; p.lnch = Math.max(0, p.lnch - dt*2);
        p.vy -= T.G * dt; p.vx *= 1 - 0.4*dt;
        const v = Math.hypot(p.vx, p.vy); if(v > T.VMAX){ p.vx *= T.VMAX/v; p.vy *= T.VMAX/v; }
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      if(Math.abs(p.x) > 36){ p.x = Math.sign(p.x)*36; p.vx = -p.vx*0.5; }
      if(Math.abs(p.vx) > 2) p.dir = Math.sign(p.vx);
      p.maxY = Math.max(p.maxY, p.y);
      if(p.y < 4 && !p.ph){ p.y = 4; p.vy = 0; p.ground = true; }
      for(const b of this.birds){ const bx = Math.sin(t*b.sp + b.ph)*b.amp; if(Math.hypot(bx - p.x, b.y - p.y) < 5 && p.stunT <= 0){ this.knock(p, 'bird'); break; } }
      for(const g of this.bugs) if(!g.eaten && Math.hypot(g.x - p.x, g.y - p.y) < T.FRUIT_HIT){ g.eaten = true; g.by = p; this.addFruit(p, g.gold ? 5 : 1); floatText(g.gold ? '+5' : '+1', ...this.scr(g.x, g.y), '#ffe066', 0.8); sfx.point(2); asset('MUSIC', 'sfx', 'bug'); burst(...this.scr(g.x, g.y), '#ffb02e', 12, 0.8); }
      if(p.y >= T.FINISH && !this.over){ this.skyT = 0; this.finish(true, 'sky'); }
      if(!p.out && !this.over && p.y < this.water - 1) this.die(p, 'flood');
    }
    if(me) this.cam = Math.max(this.cam, Math.min(T.FINISH, me.y - 30));
    if(modeDef().remote) NET.tick(dt);
    if(me) asset('MUSIC', 'intensity', Math.min(1, Math.max(me.maxY/T.FINISH, this.left < 15 ? 0.9 : 0)));
    this.popT = Math.max(0, (this.popT || 0) - dt);
  },
  zone(y){ return y < T.Z1 ? Math.max(0, (y - T.Z1 + 40)/40) : y < T.Z2 ? 1 + Math.max(0, (y - T.Z2 + 40)/40) : 2; },
  backdrop(){
    if(W3.ok){ W3.clear2d(); if(this.built) this.title3d(); return; }
    ctx.fillStyle = '#5fbf7a'; ctx.fillRect(0, 0, W, H);
  },
  // ---------- 3D ----------
  build3d(){
    const T3 = W3.THREE; this.T3 = T3;
    W3.cam.follow({ yaw: 0.18, back: 15, height: -4.5, fov: 62, lag: 5, look: 0 }); W3.cam.target(0, 8, 0, true); this.camBack = 15; W3.fog(30, 90);
    const m = c => W3.mat.toy(c);
    this.geo = { ball: new T3.SphereGeometry(1, 20, 14), cyl: new T3.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0), cone: new T3.ConeGeometry(1, 1.4, 10) };
    this.mat = { trunk: m('#8a5a35'), anchor: m('#3fae4f'), trap: m('#b23a6e'), bird: m('#e2463b'), fruit: m('#ff8a2a'), bug: m('#ff8a2a'), tongue: m('#ff6fae'), eye: m('#ffffff'), pupil: m('#222222'),
      canopy: m('#2f8f5b'), ground: m('#6b8f3a'), aim: m('#fff1a8') };
    const wg = asset('WORLD', 'build', W3, window.CLAY, { top: 104 });
    if(wg) W3.add(wg);
    else {
      const tr = W3.mesh(this.geo.cyl, this.mat.trunk, 0, 0, -3.5); tr.scale.set(1.7, 80, 1.7);
      W3.mesh(new T3.PlaneGeometry(120, 120).rotateX(-Math.PI/2), this.mat.ground, 0, 0, 0);
      for(let i = 0; i < 14; i++) { const b = W3.mesh(this.geo.ball, this.mat.canopy, (i % 2 ? 1 : -1)*(4 + (i*37 % 7)), 104 + i*0.3, -12 - (i % 3)*2); b.scale.setScalar(3 + (i % 3)); }
    }
    const wa = asset('WORLD', 'water', W3, window.CLAY);
    if(wa){ this.wat = W3.add(wa); }
    else { const mw = W3.mat.toy('#2aa6d8'); mw.transparent = true; mw.opacity = 0.72; this.wat = W3.mesh(new T3.BoxGeometry(80, 60, 60).translate(0, -30, 0), mw, 0, -4, 0); }
    this.ring = W3.mesh(new T3.TorusGeometry(1, 0.14, 8, 28), this.mat.aim); this.ring.visible = false;
    this.mkCh([0, 1]);
    this.tng = [0, 1].map(() => { const t3 = W3.mesh(this.geo.cyl, this.mat.tongue); t3.visible = false; return t3; });
    this.up = new T3.Vector3(0, 1, 0); this.v3 = new T3.Vector3();
    W3.motes && W3.motes(50, { col: '#ffe9a0', size: 0.08 });
    this.built = true;
  },
  mkCh(ks){ const T3 = this.T3; if(this.ch) for(const g of this.ch) W3.remove(g); this.chK = ks.join();
    this.ch = ks.map(k => { const g = asset('CHAM', 'build', W3, window.CLAY, k); if(g){ g.userData.asset = 1; return W3.add(g); }
      const gr = new T3.Group(), b = new T3.Mesh(this.geo.ball, W3.mat.toy(this.colOf(k))); b.scale.set(0.75, 0.45, 0.45); gr.add(b);
      const e = new T3.Mesh(this.geo.ball, this.mat.eye); e.scale.setScalar(0.2); e.position.set(0.45, 0.25, 0.3); gr.add(e);
      const pu = new T3.Mesh(this.geo.ball, this.mat.pupil); pu.scale.setScalar(0.1); pu.position.set(0.55, 0.27, 0.45); gr.add(pu); return W3.add(gr); });
  },
  prop(kind){
    const g = asset('WORLD', kind === 'fruit' ? (window.WORLD && WORLD.fruit ? 'fruit' : 'bug') : kind, W3, window.CLAY); if(g){ g.userData.asset = 1; return W3.add(g); }
    if(kind === 'sunbeam'){ const T3 = this.T3, sm = new T3.Mesh(new T3.CylinderGeometry(0.6, 2.2, 14, 16, 1, true).translate(0, 6, -0.3), new T3.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0.3, depthWrite: false, side: T3.DoubleSide })); return W3.add(sm); }
    if(kind === 'goal'){ const gm = W3.mesh(this.geo.ball, W3.mat.toy('#ffe066')); return gm; }
    const mm = W3.mesh(kind === 'trap' ? this.geo.cone : this.geo.ball, this.mat[kind]);
    if(kind === 'anchor') mm.scale.set(0.8, 0.5, 0.4); else if(kind === 'trap') mm.scale.set(0.8, 0.8, 0.8); else if(kind === 'bird') mm.scale.set(0.7, 0.5, 0.5); else mm.scale.setScalar(0.5);
    return mm;
  },
  obj3(o, kind){ if(!o.m){ o.m = this.prop(kind); this.objs3.push(o.m); } return o.m; },
  title3d(){
    if(state !== 'title') return; const tt = performance.now()/1000;
    W3.cam.target(Math.sin(tt*0.3)*1.5, 8 + Math.sin(tt*0.25)*3, 0);
    this.ch.forEach((g, i) => { g.visible = true; g.position.set(i ? 2 : -2, 4 + Math.sin(tt*2 + i)*0.3, 0.4); g.rotation.y = i ? Math.PI : 0;
      if(g.userData.asset) asset('CHAM', 'pose', g, { t: tt, state: 'idle', dir: i ? -1 : 1, ang: 0, speed: 0, glow: false, cause: '', tongue: null }); });
    this.tng.forEach(x => x.visible = false); if(this.ring) this.ring.visible = false;
  },
  draw3d(){
    const tt = t, me0 = this.me(), alive = players.find(q => !q.out), me = me0 && me0.out && alive ? alive : me0;
    // front-on 3/4 view from slightly below: trunk centred, both lizards always in frame, smoothly following the pair up
    const pys = (players.some(q => !q.out) ? players.filter(q => !q.out) : players).map(q => q.y), yA = Math.min(...pys), yB = Math.max(...pys), fy = (yA + yB)/2;
    const fx = me ? me.x : 0, fyy = me ? (this.over && this.over.why === 'sky' ? yB : me.y) : fy;
    W3.cam.target(fx*S3*0.7, fyy*S3 + 5.5, 0); W3.cam.speed(me ? Math.hypot(me.vx, me.vy)*0.04 : 0);
    const lo = yA - 140, hi = yB + 220;
    const vis = (o, y) => { const on = y > lo && y < hi; if(o.m) o.m.visible = on; if(o.sbm) o.sbm.visible = on; if(o.br) o.br.visible = on; return on; };
    const nx = me && !me.out && state === 'play' && !me.ph && this.next ? this.next(me, me.y - 1.2) : null, aimO = nx || (me && this.canTwist && this.canTwist(me) ? this.buddy(me) : null);
    for(const l of this.leaves){ if(!vis(l, l.y)) continue; const kd = l.goal ? 'goal' : l.trap ? 'trap' : 'anchor', g = this.obj3(l, kd); g.visible = true; g.position.set(l.x*S3, l.y*S3, 0);
      if(l.sun){ const sb = l.sbm || (l.sbm = this.obj3({}, 'sunbeam')); sb.visible = true; sb.position.set(l.x*S3, l.y*S3, 0); const occ = players.some(p => p.att === l);
        if(sb.userData.asset) asset('WORLD', 'pose', sb, 'sunbeam', { t: tt, occupied: occ }); else sb.material.opacity = (occ ? 0.45 : 0.28) + Math.sin(tt*3)*0.05; }
      if(!l.goal && !l.br && !(window.WORLD && WORLD.branchy)){ const T3 = this.T3, ax = l.x*S3, ay = l.y*S3, bx = Math.max(-3.6, Math.min(3.6, ax))*0.85, bz = -7.3 + Math.sqrt(4.8*4.8 - bx*bx) - 0.4,
          a = new T3.Vector3(bx, ay - 1.4, bz), b = new T3.Vector3(ax, ay - 0.2, 0), d = b.clone().sub(a), len = d.length();
        const br = new T3.Mesh(this.geo.limb || (this.geo.limb = new T3.CylinderGeometry(0.45, 1, 1, 10).translate(0, 0.5, 0)), this.mat.trunk); br.position.copy(a); br.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), d.normalize()); br.scale.set(0.5, len, 0.5);
        br.castShadow = true; W3.add(br); this.objs3.push(br); l.br = br; }
      if(l.goal){ if(g.userData.asset) asset('WORLD', 'pose', g, 'goal', { t: tt }); else g.scale.setScalar(2 + Math.sin(tt*4)*0.2); continue; }
      const s = aimO === l ? 1.35 + Math.sin(tt*14)*0.08 : 1;
      if(g.userData.asset){ asset('WORLD', 'pose', g, l.trap ? 'trap' : 'anchor', { t: tt, side: Math.sign(l.x), open: l.trap ? !l.danger : !l.chomp, grabbed: players.some(p => p.att === l), aimed: aimO === l }); g.scale.setScalar(s); }
      else g.scale.set(0.8*s, 0.5*s, 0.4*s); }
    for(const b of this.birds){ if(!vis(b, b.y)) continue; const g = this.obj3(b, 'bird'), bx = Math.sin(tt*b.sp + b.ph)*b.amp, d = Math.sign(Math.cos(tt*b.sp + b.ph)) || 1;
      g.position.set(bx*S3, b.y*S3, 0.3); if(g.userData.asset) asset('WORLD', 'pose', g, 'bird', { t: tt, dir: d }); else g.rotation.y = d > 0 ? 0 : Math.PI; }
    for(const g0 of this.bugs){ const on = !g0.eaten && vis(g0, g0.y); if(g0.m && !on) g0.m.visible = false; if(!on) continue; const g = this.obj3(g0, 'fruit'); g.visible = true;
      g.position.set(g0.x*S3, (g0.y + Math.sin(tt*3 + g0.id)*1.2)*S3, 0.3); if(g.userData.asset) asset('WORLD', 'pose', g, 'bug', { t: tt, gold: !!g0.gold }); else if(g0.gold) g.material = this.mat.gold || (this.mat.gold = W3.mat.toy('#ffd23a')); if(aimO === g0) g.scale.setScalar(1.4); }
    if(this.wat){ this.wat.position.y = this.water*S3; if(this.wat.userData && hasAsset('WORLD')) asset('WORLD', 'pose', this.wat, 'water', { t: tt }); }
    if(this.ring){ if(aimO){ this.ring.visible = true; this.ring.material.color.set(aimO.danger ? '#ff4a4a' : aimO.goal ? '#ffe066' : '#fff1a8'); this.ring.position.set(aimO.x*S3, aimO.y*S3, 0.6); this.ring.scale.setScalar(1 + Math.sin(tt*12)*0.12); } else this.ring.visible = false; }
    asset('WORLD', 'update', tt, fy*S3);
    players.forEach((p, i) => {
      const g = this.ch[i], tg = this.tng[i]; if(!g) return;
      g.visible = true; g.position.set(p.x*S3, p.y*S3, 0.5);
      const l = p.att || (p.gulp ? p.gulp : null), ang = p.att ? Math.atan2(p.x - l.x, -(p.y - l.y)) : Math.atan2(p.vx, 40)*0.5;
      const sp = Math.min(1, Math.hypot(p.vx, p.vy)/70), tongue = l ? { x: (l.x - p.x)*S3, y: (l.y - p.y)*S3, z: -0.5 } : null;
      let drewTongue = false;
      if(g.userData.asset){ drewTongue = asset('CHAM', 'pose', g, { t: tt, state: p.deadT > 0 ? 'dead' : p.att ? 'swing' : p.ground ? 'idle' : 'fly', dir: p.dir, ang, speed: sp, glow: p.chain >= 3 && !p.ground, cause: p.deadT > 0 ? p.cause : '', tongue, load: 0, carry: null, side: p.side, bonk: p.bonkT ? Math.min(1.2, t - p.bonkT) : 1.2 }) === true; }
      else { g.rotation.y = p.dir > 0 ? 0 : Math.PI; g.rotation.z = -ang*p.dir*0.5; const sq = 1 + p.sq*0.3; g.scale.set(1.5*sq, 1.5/sq, 1.5); }
      if(l && !drewTongue){ this.v3.set((l.x - p.x)*S3, (l.y - p.y)*S3, -0.5); const len = this.v3.length(); tg.visible = len > 0.05; tg.position.copy(g.position);
        if(len > 0.05){ tg.quaternion.setFromUnitVectors(this.up, this.v3.normalize()); const th = p.ph === 'load' ? 0.14 : 0.09; tg.scale.set(th, len*Math.min(1, p.tongueT*1.3 + 0.15), th); } }
      else tg.visible = false;
    });
  },
  scr(x, y){ if(W3.ok && this.built){ const v = W3.toScreen(x*S3, y*S3, 0); if(v) return v; } return this.toScreen(x, y); },
  draw2d(){                                                  // fallback while three.js loads or if the CDN fails
    this.cam = Math.max(0, (this.me() ? this.me().y : 0) - 40);
    ctx.fillStyle = '#5fbf7a'; ctx.fillRect(0, 0, W, H);
    const [, wy] = this.toScreen(0, this.water); ctx.fillStyle = 'rgba(42,166,216,.75)'; ctx.fillRect(0, wy, W, H);
    for(const l of this.leaves){ const [sx, sy] = this.toScreen(l.x, l.y); if(sy < -20 || sy > H + 20) continue; POLISH.shape(l.trap ? 'gem' : 'ball', sx, sy, U*6, U*4, l.trap ? '#b23a6e' : '#3fae4f'); }
    for(const g of this.bugs){ if(g.eaten) continue; const [sx, sy] = this.toScreen(g.x, g.y); POLISH.shape('ball', sx, sy, U*3.6, U*3.6, '#ff8a2a', { glow: true }); }
    for(const p of players){ const [sx, sy] = this.toScreen(p.x, p.y); if(p.att){ const [ax, ay] = this.toScreen(p.att.x, p.att.y); ctx.strokeStyle = '#ff6fae'; ctx.lineWidth = U; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ax, ay); ctx.stroke(); }
      POLISH.shape('ball', sx, sy, U*6, U*4.6, p.col, { sq: p.sq }); }
  },
  draw(){ if(W3.ok && this.built) this.draw3d(); else this.draw2d(); this.hud(); },
  hud(){
    const me = this.me();
    if(state !== 'play' || !me) return;
    // aim line: dotted from the chameleon to the snapped target
    if(me.aimOn && me.aim && !this.busy(me)){ const [sx, sy] = this.scr(me.x, me.y), [tx, ty] = this.scr(me.aim.o.x, me.aim.o.y);
      ctx.save(); ctx.setLineDash([U*1.2, U*1.4]); ctx.lineWidth = Math.max(3, U*0.8); ctx.strokeStyle = me.aim.kind === 'trap' ? '#ff5a5a' : '#fff1a8'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore(); }
    const riv = players.find(q => q !== me);
    if(riv && W3.ok && this.built){ const d = (riv.y - me.y)/5, v = W3.toScreen(riv.x*S3, riv.y*S3, 0.5);
      if(!v || v[1] < U*12 || v[1] > H - U*4) text((d > 0 ? '▲ ' : '▼ ') + Math.abs(d | 0) + 'm', v ? Math.max(U*8, Math.min(W - U*8, v[0])) : CX, d > 0 ? Math.max(70, U*18) : H - Math.max(24, U*6), Math.max(14, U*3.2), riv.col, 900); }
    const big = Math.max(26, U*7), small = Math.max(13, U*2.8), topY = Math.max(34, U*8);
    text('🍊 ' + this.team(), CX, topY, big, '#fff', 900);
    text('🌊 ' + Math.ceil(this.left) + 's', CX, topY + big*0.85, small, this.left < 10 ? THEME.danger : 'rgba(255,255,255,.9)', 800);
    if(t < 6) text('DRAG BACK HERE & LET GO · rest in sunbeams · tongue your partner', CX, H*0.86, small*1.0, '#fff', 800);
    if(me.out) text('Cheer on your partner!', CX, H*0.7, small*1.2, '#fff', 800);
    { const bw = Math.min(W*0.5, 220), bh = Math.max(8, U*1.8), bx = CX - bw/2, by = H*0.6 - bh*2.2, low = me.sta < 0.25, fl = low && (t*6 % 1) < 0.5;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(bx - 2, by - 2, bw + 4, bh + 4, bh); ctx.fill();
      ctx.fillStyle = fl ? THEME.danger : me.ph === 'rest' ? '#ffe066' : '#7dff8a'; ctx.beginPath(); ctx.roundRect(bx, by, Math.max(bh, bw*me.sta), bh, bh/2); ctx.fill();
      if(riv && !riv.out){ ctx.fillStyle = riv.col; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.roundRect(bx + bw*0.25, by + bh + 4, Math.max(4, bw*0.5*(riv.sta ?? 1)), 4, 2); ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(0, H*0.6); ctx.lineTo(W, H*0.6); ctx.stroke(); ctx.setLineDash([]); }
    if(this.popT > 0 && this.death){ const c = this.death.cause; text(c === 'flood' ? 'GLUG! The flood got you' : c === 'trap' ? 'CHOMP! -1 fruit' : c === 'bird' ? 'SQUAWK! -1 fruit' : 'SPLAT!', CX, CY, Math.max(22, U*6), '#fff', 900); }
  },
};
// ===== LADDER LOOP (redesign): colour-coded branch ladders, P1 left / P2 right, each with big gaps.
// Tap the bottom of the screen = tongue up to your next branch. TONGUE TWIST = grab your buddy above you and ride them (piggyback) past your gap.
// Flytraps on branches snap shut on a rhythm and birds fly across: time your tap. Rising water; first lizard to the top wins it for the team, as fast as possible.
Object.assign(T, { RUNG: 17, REACH: 26, ZIP: 120, TRAP_ON: 1.0, TRAP_OFF: 1.5, FINISH: 520 });
Object.assign(GAME, {
  init(){
    if(this.objs3) for(const m of this.objs3) W3.remove(m); this.objs3 = [];
    const online = !!modeDef().remote, ks = online ? (NET.guest ? [1, 0] : [0, 1]) : this.pickKs(); players.forEach((p, i) => { p.k = ks[i] ?? i; p.col = this.colOf(p.k); });
    if(this.built && this.chK !== ks.join()) this.mkCh(ks);
    this.left = ROUND; this.el = 0; this.cam = 0; this.over = null; this.water = -60; this.skyT = 0; window.__game.result = null; window.__game.death = null;
    if(AC && !this.musInit){ this.musInit = true; asset('MUSIC', 'init', AC, AC.destination, { muted }); }
    asset('MUSIC', 'mute', muted); asset('MUSIC', 'start', seed);
    this.leaves = []; this.birds = []; this.bugs = []; this.lad = { '-1': [], '1': [] };
    const N = Math.floor((T.FINISH - 30)/T.RUNG); const miss = { '-1': new Set(), '1': new Set() };
    let k = 3, side = rng() < 0.5 ? -1 : 1;                   // gaps alternate sides and never overlap, so a pair can always get through
    while(k < N - 2){ const len = 2 + (rng() < 0.45 ? 1 : 0); for(let j = 0; j < len; j++) miss[side].add(k + j); k += len + 2 + Math.floor(rng()*3); side = -side; }
    for(let i = 0; i < N; i++) for(const s of [-1, 1]){ if(miss[s].has(i)) continue;
      const l = { x: s*(17 + rng()*12), y: 22 + i*T.RUNG + rng()*3, side: s, rung: i, trap: i > 6 && rng() < 0.16, ph: rng()*6, danger: false };
      this.leaves.push(l); this.lad[s].push(l); }
    this.leaves.push({ x: 0, y: T.FINISH + 3, goal: true, side: 0 });
    for(let by = 120; by < T.FINISH - 40; by += 70 + rng()*40) this.birds.push({ y: by + T.RUNG*0.5, sp: 0.7 + rng()*0.5, ph: rng()*6.28, amp: 40 });
    players.forEach((p, i) => { p.side = (i ? 1 : -1)*(online && NET.guest ? -1 : 1); p.x = p.side*10; p.y = 4; p.on = null; p.att = null; p.ph = ''; p.rideOn = null; p.ground = true; p.out = false; p.deadT = 0; p.dir = -p.side; p.vx = p.vy = 0; p.stunT = 0; p.sta = 1; p.fruit = 0; p.score = 0; });
    const y0 = +tune.get('y'); if(y0 > 0){ for(const p of players){ const l = this.lad[p.side].find(l => l.y >= y0*5) || this.lad[p.side][0]; this.sit(p, l); } this.water = y0*5 - 60; }
  },
  sit(p, l){ p.on = l; p.att = null; p.ph = ''; p.ground = false; p.x = l.x; p.y = l.y + 1.2; p.vx = p.vy = 0; p.dir = -Math.sign(l.x) || p.dir; },
  next(p, fromY){ if(this.allOut(p)) return this.leaves.filter(l => !l.goal && l.y > fromY + 3 && l.y < fromY + T.REACH).sort((a, b) => a.y - b.y)[0] || this.goalNear(fromY);
    return this.lad[p.side].find(l => l.y > fromY + 3 && l.y < fromY + T.REACH) || this.goalNear(fromY); },
  goalNear(y){ const g = this.leaves.find(l => l.goal); return g && g.y - y < T.REACH + 22 ? g : null; },
  allOut(p){ return players.every(q => q === p || q.out); },
  buddy(p){ return players.find(q => q !== p); },
  canTwist(p){ const b = this.buddy(p); return !!(b && !b.out && !p.out && !p.ph && b.y > p.y + 6 && !(b.ph === 'haul' && b.att === p)); },
  busy(p){ return !!p.ph || p.out || p.stunT > 0 || this.over || state !== 'play'; },
  // tap = climb
  press(p){ if(p.cpu) p = this.me(); if(!p) return; this.climb(p); },
  drag(){}, release(){}, letGo(){},
  climb(p){
    if(this.busy(p)){ if(p.ph === 'yank' || p.ph === 'haul') p.buf = true; return; }
    const l = this.next(p, p.y - 1.2);
    if(!l){ p.miss = 0.35; buzz(15); if(t - (p.gapT || -9) > 1.2){ p.gapT = t; floatText(p.rideOn ? 'Hold on…' : this.canTwist(p) ? 'GAP! TONGUE TWIST!' : 'GAP! Wait for your buddy', ...this.scr(p.x, p.y + 8), '#fff', 0.7); } return; }
    if(l.trap && l.danger){ l.chomp = 1; asset('MUSIC', 'sfx', 'chomp'); this.knock(p, 'trap'); return; }
    p.rideOn = null; p.on = null; p.att = l; p.ph = 'yank'; p.ground = false; p.tongueT = 0; p.dir = Math.sign(l.x - p.x) || p.dir; asset('MUSIC', 'sfx', 'thwip');
  },
  twist(p){
    if(p && p.cpu) p = this.me(); if(!p || !this.canTwist(p) || this.busy(p)) return;
    const b = this.buddy(p); p.on = null; p.att = b; p.ph = 'haul'; p.ground = false; p.tongueT = 0; p.dir = Math.sign(b.x - p.x) || p.dir;
    asset('MUSIC', 'sfx', 'grab'); floatText('TONGUE TWIST!', ...this.scr(b.x, b.y + 8), '#ff6fae', 0.9); burst(...this.scr(b.x, b.y), '#ff6fae', 16, 1); buzz(25); shake = Math.max(shake, 0.5);
  },
  knock(p, cause){
    if(p.stunT > 0) return;
    const below = this.lad[p.side].filter(l => l.y < p.y - 4).pop();
    p.rideOn = null; p.on = null; p.stunT = 0.5; p.att = below || null; p.ph = below ? 'drop' : 'fall';
    asset('MUSIC', 'sfx', cause === 'bird' ? 'squawk' : 'chomp'); burst(...this.scr(p.x, p.y), THEME.danger, 14, 1); buzz(40);
    if(!p.cpu && !p.remote){ this.death = { cause, lives: 1, t }; window.__game.death = this.death; this.popT = 1.0; }
  },
  die(p, cause){
    if(p.out || this.over) return;
    p.cause = cause; p.out = true; p.deadT = 1.4; p.att = null; p.ph = ''; p.on = null; p.rideOn = null;
    for(const q of players) if(q.rideOn === p){ q.rideOn = null; this.knock(q, 'flood'); }
    burst(...this.scr(p.x, p.y), '#2aa6d8', 24, 1.3); buzz([60, 40, 90]); asset('MUSIC', 'sfx', 'fall');
    if(!p.cpu && !p.remote){ this.death = { cause, lives: 0, t }; window.__game.death = this.death; this.popT = 1.4; }
    if(players.every(q => q.out)) setTimeout(() => this.finish(false, 'flood'), 900);
  },
  finish(win, why){
    if(this.over) return; const me = this.me();
    this.over = { win, why, time: Math.round(this.el*10)/10, height: Math.floor(Math.max(...players.map(q => q.y))/5) }; window.__game.result = this.over;
    if(win){ hitstop(0.1); flash('#fff8c8', 0.5); burst(CX, H*0.3, '#ffe066', 40, 1.6); asset('MUSIC', 'sfx', 'win'); } else asset('MUSIC', 'sfx', 'lose');
    asset('MUSIC', 'stop'); setTimeout(() => { if(state === 'play') gameOver(); }, win ? 1400 : 700);
  },
  overTitle(){ const o = this.over; return o && o.win ? 'WE WIN!' : 'WE LOSE'; },
  team(){ return 0; },
  update(dt){
    levelT = 0; dt = Math.min(dt, 1/30);
    if(!this.over){ this.el += dt; this.left = Math.max(0, this.left - dt); }
    this.water = -80 + (T.FINISH + 80)*Math.pow(1 - this.left/ROUND, 1.15);
    if(this.left <= 0 && !this.over) this.finish(false, 'time');
    const tt = t;
    for(const l of this.leaves) if(l.trap){ const c = (tt + l.ph) % (T.TRAP_ON + T.TRAP_OFF); l.danger = c < T.TRAP_ON; if(l.chomp) l.chomp = Math.max(0, l.chomp - dt*2); }
    for(const p of players){
      if(p.remote) continue;
      p.sq = Math.max(0, (p.sq || 0) - dt*3); p.tongueT = Math.min(1, (p.tongueT || 0) + dt*10); p.miss = Math.max(0, (p.miss || 0) - dt);
      if(p.out){ p.deadT = Math.max(0.01, p.deadT - dt); p.y -= dt*6; continue; }
      if(this.over && this.over.why !== 'sky') continue;
      p.stunT = Math.max(0, p.stunT - dt);
      if(p.cpu && !this.over) this.brain(p, dt);
      if(p.ph === 'yank' || p.ph === 'haul' || p.ph === 'drop'){
        const l = p.att, tx = l.x, ty = p.ph === 'haul' ? l.y + 2 : l.y + 1.2, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1, v = p.ph === 'drop' ? 70 : p.ph === 'haul' ? 150 : (T.ZIP + d*2)*(p.fling ? 1.35 : 1);
        p.vx = dx/d*v; p.vy = dy/d*v;
        if(d < v*dt + 0.6){
          if(p.ph === 'haul'){ const lad = this.allOut(p) ? this.leaves.filter(x => !x.goal).sort((a, b) => a.y - b.y) : this.lad[p.side];
            const tg = lad.find(x => x.y > l.y + 2) || lad.find(x => x.y > p.y + 3) || this.leaves.find(x => x.goal);
            p.att = tg; p.ph = 'yank'; p.fling = 1; p.buf = false; squash(p, 0.7); shake = Math.max(shake, 0.6); hitstop(0.04); asset('MUSIC', 'sfx', 'fling'); floatText('WHEE!', ...this.scr(l.x, l.y + 8), '#ffe066', 0.7); }
          else if(l.goal){ p.ph = ''; p.att = null; p.x = l.x; p.y = l.y; if(!this.over){ this.finish(true, 'sky'); } }
          else { p.fling = 0; this.sit(p, l); squash(p, 0.6); if(p.buf && p.ph !== 'drop'){ p.buf = false; setTimeout(() => this.climb(p), 60); } p.buf = false; asset('MUSIC', 'sfx', 'grab');
            if(l.trap && l.danger && p.ph !== 'drop'){ this.knock(p, 'trap'); } }
        } else { p.x += p.vx*dt; p.y += p.vy*dt; }
      } else if(p.ph === 'fall'){ p.vy -= T.G*dt; p.y += p.vy*dt; if(p.y <= 4){ p.y = 4; p.vy = 0; p.ph = ''; p.ground = true; p.on = null; } }
      else if(p.rideOn){ const b = p.rideOn; if(b.out){ p.rideOn = null; this.knock(p, 'flood'); } else { p.x = b.x; p.y = b.y + 2; p.vx = b.vx; p.vy = b.vy; } }
      if(Math.abs(p.vx) > 2) p.dir = Math.sign(p.vx);
      p.maxY = Math.max(p.maxY || 0, p.y);
      if(p.ph === 'yank' || p.ph === 'haul') for(const b of this.birds){ const bx = Math.sin(tt*b.sp + b.ph)*b.amp; if(Math.abs(b.y - p.y) < 4 && Math.abs(bx - p.x) < 7){ this.knock(p, 'bird'); break; } }
      if(!p.out && !this.over && p.y < this.water - 1) this.die(p, 'flood');
    }
    const me = this.me(); if(me) this.cam = Math.max(this.cam, Math.min(T.FINISH, me.y - 30));
    if(modeDef().remote) NET.tick(dt);
    if(me) asset('MUSIC', 'intensity', Math.min(1, Math.max(me.maxY/T.FINISH, this.left < 15 ? 0.9 : 0)));
    this.popT = Math.max(0, (this.popT || 0) - dt);
    if(this.twBtn){ const r = !!(me && this.canTwist(me)); this.twBtn.classList.toggle('ready', r); this.twBtn.style.visibility = r ? 'visible' : 'hidden'; }
  },
  brain(p, dt){                                               // CPU buddy: climbs its ladder, waits out hazards, twists past gaps, keeps pace with you
    if(this.busy(p)) return;
    const me = this.me(), lead = me && !me.out ? p.y - me.y : 0;
    p.waitT = (p.waitT || 0) + dt; if(p.waitT < (p.pause || 0.8) + (lead > 40 ? 1.2 : lead < -40 ? 0 : 0.4)) return; p.pause = 0.7 + rng()*0.6 + (rng() < 0.15 ? 1.2 : 0);
    const l = this.next(p, p.y - 1.2);
    if(l){ if(l.trap && (l.danger || ((t + l.ph) % (T.TRAP_ON + T.TRAP_OFF)) > T.TRAP_ON + T.TRAP_OFF - 0.3)) return;
      const bird = this.birds.some(b => b.y > p.y && b.y < l.y + 2 && Math.abs(Math.sin(t*b.sp + b.ph)*b.amp - p.x) < 16); if(bird) return;
      p.waitT = 0; this.climb(p); return; }
    if(this.canTwist(p) && t - (p.lastTw || -9) > 2.5){ p.waitT = 0; p.lastTw = t; this.twist(p); }
  },
  hud(){
    const me = this.me(); if(state !== 'play' || !me) return;
    const big = Math.max(26, U*7), small = Math.max(13, U*2.8), topY = Math.max(34, U*8), top = Math.max(...players.filter(q => !q.out).map(q => q.y), me.y);
    text(Math.max(0, Math.ceil((T.FINISH - top)/5)) + ' m to the top', CX, topY, big*0.8, '#fff', 900);
    if(this.el < 5) text('Tap to climb · TONGUE TWIST at a gap', CX, H*0.66, small, '#fff', 800);
    if(W3.ok && this.built) for(const q of players){ if(q.out) continue; const v = W3.toScreen(q.x*S3, q.y*S3 + 1.5, 0.5); if(!v || v[1] < topY + big || v[1] > H) continue;
      const lbl = q === me ? 'YOU' : q.cpu ? 'CPU BUDDY' : 'BUDDY', fs = Math.max(12, U*2.6); ctx.font = `900 ${fs}px Nunito, system-ui`; const tw = ctx.measureText(lbl).width + fs;
      v[0] = Math.max(tw/2 + 6, Math.min(W - tw/2 - 6, v[0])); ctx.fillStyle = q.col; ctx.beginPath(); ctx.roundRect(v[0] - tw/2, v[1] - fs*1.6, tw, fs*1.35, fs*0.6); ctx.fill(); ctx.beginPath(); ctx.moveTo(v[0] - fs*0.3, v[1] - fs*0.27); ctx.lineTo(v[0] + fs*0.3, v[1] - fs*0.27); ctx.lineTo(v[0], v[1] + fs*0.15); ctx.fill();
      text(lbl, v[0], v[1] - fs*0.92, fs, '#fff', 900); }
    if(me.out) text('Cheer on your buddy!', CX, H*0.5, small*1.2, '#fff', 800);
    if(this.popT > 0 && this.death){ const c = this.death.cause; text(c === 'flood' ? 'GLUG! The water got you' : c === 'trap' ? 'CHOMP! Wait for it to open' : c === 'bird' ? 'SQUAWK! Watch the birds' : '', CX, H*0.42, Math.max(20, U*5.2), '#fff', 900); }
  },
});
// ===== SLING FEEL: tap = quick sling up past the branch (arc, then catch it), hold = reel in and land softly. Swipe down = drop a branch.
// Hazards knock you into free fall (no pop-up): tap to grab something. TONGUE TWIST = yanked to your buddy and slung up past them.
Object.assign(GAME, {
  busy(p){ return (!!p.ph && p.ph !== 'air') || p.out || p.stunT > 0 || this.over || state !== 'play'; },
  press(p){ if(p.cpu) p = this.me(); if(!p) return; p.dropDone = false; p.held = true; this.climb(p); },
  release(p){ if(p.cpu) p = this.me(); if(!p) return; p.held = false; if(p.ph === 'yank' && p.att && !p.att.goal) this.fling(p, p.att); },
  drag(p, dx, dy){ if(p.cpu) p = this.me(); if(!p || p.dropDone || p.out || this.over) return; if(dy > 34 && dy > Math.abs(dx)){ p.dropDone = true; p.held = false; this.down(p); } },
  letGo(p){ this.release(p); },
  down(p){ const lad = this.lad[p.side], below = lad.filter(l => l.y < p.y - 4).pop();
    p.on = null; p.knocked = false; if(below){ p.att = below; p.ph = 'drop'; } else { p.att = null; p.ph = 'air'; p.vy = -5; p.vx = 0; } asset('MUSIC', 'sfx', 'thwip'); },
  climb(p){
    if(this.busy(p)) return;
    const l = this.next(p, p.y - (p.ph === 'air' ? 8 : 1.2));
    if(!l){ buzz(15); if(t - (p.gapT || -9) > 1.2){ p.gapT = t; floatText(this.canTwist(p) ? 'GAP! TONGUE TWIST ↑' : 'GAP! Wait for your buddy', ...this.scr(p.x, p.y + 8), '#fff', 0.7); } return; }
    if(l.trap && l.danger){ l.chomp = 1; asset('MUSIC', 'sfx', 'chomp'); this.knock(p, 'trap'); return; }
    p.on = null; p.knocked = false; p.att = l; p.ph = 'yank'; p.ground = false; p.tongueT = 0; p.dir = Math.sign(l.x - p.x) || p.dir; asset('MUSIC', 'sfx', 'thwip');
  },
  fling(p, l){                                               // ballistic arc that peaks ~9 above the branch right over it, then drops onto it
    const h = Math.max(6, l.y + 1.2 - p.y + 9), vy = Math.sqrt(2*T.G*h), ta = vy/T.G;
    p.ph = 'air'; p.att = null; p.vy = vy; p.vx = (l.x - p.x)/ta; p.catchL = l; p.knocked = false; p.lnch = 1;
    squash(p, 0.6); asset('MUSIC', 'sfx', 'fling'); burst(...this.scr(p.x, p.y), '#fff6c8', 8, 0.5);
  },
  twist(p, ui){
    if(ui && p && p.cpu) p = this.me(); if(!p || !this.canTwist(p) || this.busy(p)) return;
    const b = this.buddy(p); p.on = null; p.knocked = false; p.att = b; p.ph = 'haul'; p.ground = false; p.tongueT = 0; p.dir = Math.sign(b.x - p.x) || p.dir;
    asset('MUSIC', 'sfx', 'grab'); burst(...this.scr(b.x, b.y), '#ff6fae', 16, 1); buzz(25);
  },
  canTwist(p){ const b = this.buddy(p); return !!(b && !b.out && !p.out && (!p.ph || p.ph === 'air') && b.y > p.y + 6 && !(b.ph === 'haul' && b.att === p)); },
  knock(p, cause){
    if(p.stunT > 0) return;
    p.on = null; p.att = null; p.ph = 'air'; p.knocked = true; p.stunT = 0.35; p.vy = -12; p.vx = -Math.sign(p.x || 1)*8; p.bonkT = t;
    asset('MUSIC', 'sfx', cause === 'bird' ? 'squawk' : 'bonk'); burst(...this.scr(p.x, p.y), THEME.danger, 12, 0.9); buzz(40);
  },
  update(dt){
    levelT = 0; dt = Math.min(dt, 1/30);
    if(!this.over){ this.el += dt; this.left = Math.max(0, this.left - dt); }
    this.water = -80 + (T.FINISH + 80)*Math.pow(1 - this.left/ROUND, 1.15);
    if(this.left <= 0 && !this.over) this.finish(false, 'time');
    const tt = t;
    for(const l of this.leaves) if(l.trap){ const c = (tt + l.ph) % (T.TRAP_ON + T.TRAP_OFF); l.danger = c < T.TRAP_ON; if(l.chomp) l.chomp = Math.max(0, l.chomp - dt*2); }
    for(const p of players){
      if(p.remote) continue;
      p.sq = Math.max(0, (p.sq || 0) - dt*3); p.tongueT = Math.min(1, (p.tongueT || 0) + dt*10); p.lnch = Math.max(0, (p.lnch || 0) - dt*2);
      if(p.out){ p.deadT = Math.max(0.01, p.deadT - dt); p.y -= dt*6; continue; }
      if(this.over && this.over.why !== 'sky') continue;
      p.stunT = Math.max(0, p.stunT - dt);
      if(p.cpu && !this.over) this.brain(p, dt);
      p.stillT = (!p.ph && !p.out) ? (p.stillT || 0) + dt : 0;
      if(p.ph === 'yank' || p.ph === 'haul' || p.ph === 'drop'){
        const l = p.att, tx = l.x, ty = p.ph === 'haul' ? l.y + 2 : l.y + 1.2, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1,
          v = p.ph === 'drop' ? 70 : p.ph === 'haul' ? 140 : 52 + d*1.6;
        p.vx = dx/d*v; p.vy = dy/d*v;
        if(d < v*dt + 0.6){
          if(p.ph === 'haul'){ const lad = this.allOut(p) ? this.leaves.filter(x => !x.goal).sort((a, b) => a.y - b.y) : this.lad[p.side];
            const tg = lad.find(x => x.y > l.y + 2) || this.leaves.find(x => x.goal); p.x = l.x; p.y = l.y + 2;
            if(tg.goal){ p.att = tg; p.ph = 'yank'; } else { this.fling(p, tg); p.vy *= 1.08; } shake = Math.max(shake, 0.6); hitstop(0.04); floatText('WHEE!', ...this.scr(l.x, l.y + 8), '#ffe066', 0.7); }
          else if(l.goal){ p.ph = ''; p.att = null; p.x = l.x; p.y = l.y; if(!this.over) this.finish(true, 'sky'); }
          else { this.sit(p, l); squash(p, 0.5); asset('MUSIC', 'sfx', 'grab'); if(l.trap && l.danger && p.ph !== 'drop') this.knock(p, 'trap'); }
        } else { p.x += p.vx*dt; p.y += p.vy*dt; }
      } else if(p.ph === 'air'){
        p.vy -= T.G*dt; if(p.vy < 0) p.vx *= 1 - 5*dt; p.x += p.vx*dt; p.y += p.vy*dt;
        if(p.vy <= 0 && !p.knocked){                         // catch a branch as you come down onto it
          const pool = this.allOut(p) ? this.leaves : this.lad[p.side];
          for(const l of pool){ if(l.goal) continue; if(p.y <= l.y + 1.8 && p.y > l.y - 3 && Math.abs(l.x - p.x) < 8){ this.sit(p, l); squash(p, 0.7); asset('MUSIC', 'sfx', 'grab'); if(l.trap && l.danger) this.knock(p, 'trap'); break; } }
        }
        if(p.ph === 'air' && p.y <= 4){ p.y = 4; p.vy = 0; p.vx = 0; p.ph = ''; p.ground = true; p.knocked = false; }
      }
      if(Math.abs(p.x) > 36){ p.x = Math.sign(p.x)*36; p.vx = -p.vx*0.4; }
      if(Math.abs(p.vx) > 2) p.dir = Math.sign(p.vx);
      p.maxY = Math.max(p.maxY || 0, p.y);
      if(p.ph && p.ph !== 'drop' && !p.knocked) for(const b of this.birds){ const bx = Math.sin(tt*b.sp + b.ph)*b.amp; if(Math.abs(b.y - p.y) < 4 && Math.abs(bx - p.x) < 7){ this.knock(p, 'bird'); break; } }
      if(!p.out && !this.over && p.y < this.water - 1) this.die(p, 'flood');
    }
    const me = this.me(); if(me) this.cam = Math.max(this.cam, Math.min(T.FINISH, me.y - 30));
    if(modeDef().remote) NET.tick(dt);
    if(me) asset('MUSIC', 'intensity', Math.min(1, Math.max(me.maxY/T.FINISH, this.left < 15 ? 0.9 : 0)));
    this.popT = Math.max(0, (this.popT || 0) - dt);
    if(this.twBtn){ const r = !!(me && this.canTwist(me)); this.twBtn.classList.toggle('ready', r); this.twBtn.style.visibility = r ? 'visible' : 'hidden'; }
    if(W3.ok && W3.cam.rig && me){ const k = Math.min(1, Math.max(0, ((me.stillT || 0) - 0.5)/1.2)), kk = k*k*(3 - 2*k);    // standing still: ease out to see your buddy
      W3.cam.rig.back += (15 + kk*9 - W3.cam.rig.back)*Math.min(1, dt*2.5); W3.cam.rig.height += (-4.5 - kk*2 - W3.cam.rig.height)*Math.min(1, dt*2.5); }
  },
  brain(p, dt){
    if(this.busy(p)) return;
    const me = this.me(), lead = me && !me.out ? p.y - me.y : 0;
    p.waitT = (p.waitT || 0) + dt;
    if(!this.next(p, p.y - (p.ph === 'air' ? 8 : 1.2))){                                   // stuck at a gap: TONGUE TWIST as soon as the buddy is above
      if(p.waitT > 0.6 && this.canTwist(p) && t - (p.lastTw || -9) > 1.2){ p.waitT = 0; p.lastTw = t; this.twist(p); } return; }
    if(p.waitT < (p.pause || 0.8) + (lead > 40 ? 1.2 : lead < -40 ? 0 : 0.4)) return; p.pause = 0.6 + rng()*0.6 + (rng() < 0.12 ? 1.2 : 0);
    const l = this.next(p, p.y - (p.ph === 'air' ? 8 : 1.2));
    if(l){ if(l.trap && (l.danger || ((t + l.ph) % (T.TRAP_ON + T.TRAP_OFF)) > T.TRAP_ON + T.TRAP_OFF - 0.4)) return;
      if(this.birds.some(b => b.y > p.y && b.y < l.y + 2 && Math.abs(Math.sin(t*b.sp + b.ph)*b.amp - p.x) < 16)) return;
      p.waitT = 0; this.climb(p); if(rng() < 0.35) setTimeout(() => { if(p.ph === 'yank' && p.att) this.fling(p, p.att); }, 90); return; }
    if(this.canTwist(p) && t - (p.lastTw || -9) > 2.5){ p.waitT = 0; p.lastTw = t; this.twist(p); }
  },
});
// in play, a tap or swipe anywhere that isn't a button climbs (overlays from ui.js can sit above the canvas)
document.addEventListener('pointerdown', e => { if(state !== 'play' || e.target === cv || (e.target.closest && e.target.closest('button,a,input,#lobby'))) return; press(0); }, true);
document.addEventListener('pointerup', e => { if(state !== 'play' || e.target === cv) return; const p = GAME.me(); if(p) GAME.release(p); }, true);
document.addEventListener('touchmove', e => { if(state === 'play') e.preventDefault(); }, { passive: false });
// the big TONGUE TWIST button (styled by ui.css #twist)
GAME.twBtn = (() => { const b = document.createElement('button'); b.id = 'twist'; b.type = 'button'; b.textContent = 'TONGUE TWIST ↑ buddy'; b.hidden = true;
  b.style.cssText = 'position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:12;padding:16px 28px;border:0;border-radius:22px;font:400 26px "Lilita One",system-ui;color:#fff;background:#ff6fae;box-shadow:0 6px 0 #b03a74;touch-action:manipulation';
  const go = e => { e.preventDefault(); e.stopPropagation(); GAME.twist(GAME.me(), true); };
  b.addEventListener('pointerdown', go); b.addEventListener('click', e => e.stopPropagation()); document.body.appendChild(b);
  on('start', () => { b.hidden = false; }); on('over', () => { b.hidden = true; }); on('home', () => { b.hidden = true; }); return b; })();
