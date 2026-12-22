// ---- Play vs Friend: a room on our own relay (api/room.js on Neon). QR / 4-letter code / link pairs two phones; ~4 Hz position posts.
const NET = {
  id: (() => { try { let v = sessionStorage.getItem('tt.id'); if(!v){ v = Math.random().toString(36).slice(2, 12); sessionStorage.setItem('tt.id', v); } return v; } catch { return Math.random().toString(36).slice(2, 12); } })(),
  room: '', off: 0, el: null, loopT: null, startAt: 0, peer: null, sendT: 0, endT: 0,
  async call(op, body){ const t0 = Date.now(); const r = await fetch('/api/room?op=' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: this.id, room: this.room, ...body }) });
    const j = await r.json(); if(j.now){ const rtt = Date.now() - t0; if(!this.bestRtt || rtt < this.bestRtt){ this.bestRtt = rtt; this.off = j.now + rtt/2 - Date.now(); } } return j; },
  now(){ return Date.now() + this.off; },
  code(){ const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ', b = new Uint8Array(4); crypto.getRandomValues(b); let s = ''; for(const v of b) s += a[v % a.length]; return s; },
  link(){ return location.origin + '/?join=' + this.room; },
  timer: setInterval(() => { try { NET.post(); } catch {} }, 250),
  open(room, again){
    this.guest = room ? (again ? !!this.guest : true) : false; this.room = room || this.code(); this.startAt = 0; this.peer = null; this.joined = false; this.fails = 0; inputLock = true;
    if(!this.el){ this.el = document.createElement('div'); this.el.id = 'lobby'; document.body.appendChild(this.el);
      this.el.style.cssText = 'position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(20,40,20,.88);color:#fff;font:800 18px Nunito,system-ui,sans-serif;text-align:center;padding:20px'; }
    this.el.hidden = false; this.el.style.display = 'flex';
    const qr = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=' + encodeURIComponent(this.link());
    this.el.innerHTML = this.guest ? `<div style="font:400 34px 'Lilita One',system-ui">${again ? 'Climb again?' : 'Joining room ' + this.room + '…'}</div><div id="lobbySt" style="opacity:.85">Connecting…</div><button id="lobbyX" class="btn" style="padding:10px 16px;border-radius:12px;border:0;font:800 16px Nunito">Cancel</button>` : `<div style="font:400 34px 'Lilita One',system-ui">Play with a Friend</div>
      <img src="${qr}" width="220" height="220" alt="QR code to join" style="border-radius:16px;background:#fff">
      <div>Friend scans this, or enters code</div><div style="font:400 44px 'Lilita One',system-ui;letter-spacing:.15em">${this.room}</div>
      <div id="lobbySt" style="opacity:.85">Waiting for your friend…</div>
      <div style="display:flex;gap:10px"><button id="lobbyCopy" class="btn" style="padding:10px 16px;border-radius:12px;border:0;font:800 16px Nunito">Copy link</button>
      <button id="lobbyJoin" class="btn" style="padding:10px 16px;border-radius:12px;border:0;font:800 16px Nunito">Enter a code</button>
      <button id="lobbyX" class="btn" style="padding:10px 16px;border-radius:12px;border:0;font:800 16px Nunito">Cancel</button></div>`;
    this.el.querySelector('#lobbyX').onclick = e => { e.stopPropagation(); this.close(); };
    if(!this.guest) this.el.querySelector('#lobbyCopy').onclick = e => { e.stopPropagation(); try { navigator.clipboard.writeText(this.link()); e.target.textContent = 'Copied!'; } catch {} };
    if(!this.guest) this.el.querySelector('#lobbyJoin').onclick = e => { e.stopPropagation(); const c = (prompt('Room code') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); if(c.length === 4) this.open(c); };
    clearInterval(this.loopT); this.loopT = setInterval(() => this.lobbyTick(), 500); this.lobbyTick();
  },
  close(){ clearInterval(this.loopT); this.loopT = null; if(this.el){ this.el.hidden = true; this.el.style.display = 'none'; } inputLock = false; },
  st(s){ const e = document.getElementById('lobbySt'); if(e) e.textContent = s; },
  async lobbyTick(){
    if(this.startAt){ const ms = this.startAt - this.now(); if(ms <= 0){ this.close(); this.lastOk = performance.now(); start('friend', this.seed); } else this.st('Starting in ' + Math.ceil(ms/1000) + '…'); return; }
    try {
      const k = window.UI && Number.isFinite(UI.col) ? UI.col : 0;
      const j = await this.call('join', { name: 'P', k }); const ps = j.players || [], other = ps.find(p => p.id !== this.id);
      if(!other){ this.st('Waiting for your friend…'); return; }
      if(other.st !== 'wait'){ this.st('Waiting for your partner to tap Climb again…'); return; }
      this.peer = other;
      if(!this.joined){ this.joined = true; const ks = GAME.pickKs(), me = ps.findIndex(p => p.id === this.id), c0 = GAME.colOf(ks[0]), c1 = GAME.colOf(other.k !== undefined && +other.k !== ks[0] ? +other.k : ks[1]);
        const dot = (c, l) => `<div style="display:flex;flex-direction:column;align-items:center;gap:6px"><div style="width:84px;height:84px;border-radius:50%;background:${c};box-shadow:0 6px 0 rgba(0,0,0,.25)"></div><div>${l}</div></div>`;
        this.el.innerHTML = `<div style="font:400 38px 'Lilita One',system-ui">Partner joined!</div><div style="display:flex;gap:28px">${dot(c0, 'You')}${dot(c1, 'Partner')}</div>
          <div id="lobbySt" style="opacity:.85">Either of you can start</div><button id="lobbyGo" class="btn" style="padding:16px 34px;border-radius:18px;border:0;font:400 28px 'Lilita One',system-ui;background:#ffd23a;color:#3a2a00">Start climbing</button>
          <button id="lobbyX" class="btn" style="padding:8px 14px;border-radius:12px;border:0;font:800 14px Nunito">Cancel</button>`;
        this.el.querySelector('#lobbyX').onclick = e => { e.stopPropagation(); this.close(); };
        this.el.querySelector('#lobbyGo').onclick = e => { e.stopPropagation(); e.target.textContent = 'Starting…'; this.call('go', { start: this.now() + 3000 }).then(() => this.lobbyTick()).catch(() => {}); }; }
      const sa = Math.max(...ps.map(p => +p.start_at || 0));
      if(sa > this.now() - 1500){ this.startAt = sa; let h = 7; for(const c of this.room + sa) h = (h*31 + c.charCodeAt(0)) | 0; this.seed = h; return; }
    } catch(e){ this.fails = (this.fails || 0) + 1; this.st('Connecting…');
      if(this.fails >= 6){ this.fails = 0; this.close(); this.fallback('Online is busy right now, so you\'re playing with a CPU partner'); } }
  },
  fallback(msg){ const r = players.find(q => q.remote); if(r){ r.remote = false; r.cpu = true; } if(state !== 'play') start('cpu'); this.toast(msg); },
  toast(msg){ const d = document.createElement('div'); d.textContent = msg; d.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:40;background:rgba(20,40,20,.92);color:#fff;font:800 16px Nunito,system-ui;padding:12px 16px;border-radius:14px;text-align:center;max-width:86vw'; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); },
  // during a race: post my state, take theirs
  tick(dt){
    const me = GAME.me(), r = players.find(q => q.remote); if(!me || !r) return;
    if(r.net){ const age = Math.min(0.35, (performance.now() - r.net.at)/1000), tx = r.net.x + r.net.vx*age, ty = r.net.y + r.net.vy*age, k = Math.min(1, dt*12);
      r.x += (tx - r.x)*k; r.y += (ty - r.y)*k; r.vx = r.net.vx; r.vy = r.net.vy; r.att = null; r.ph = ''; r.rideOn = r.net.s === -1 ? me : null; r.dir = Math.sign(r.vx) || r.dir; r.fruit = r.score = r.net.score; r.maxY = Math.max(r.maxY, r.y); }
  },
  post(){
    if(modeDef().remote && state === 'play' && !GAME.over && this.lastOk && performance.now() - this.lastOk > 5000){ this.lastOk = 0; this.fallback('Lost your friend, so a CPU partner takes over'); return; }
    if(!modeDef().remote || state === 'title' || this.busy) return; const me = GAME.me(), r = players.find(q => q.remote); if(!me || !r) return;
    const st = GAME.over ? (GAME.over.why === 'sky' && GAME.over.win ? 'win' : 'done') : me.out ? 'out' : 'play';
    this.busy = true;
    this.call('pos', { st, x: me.x, y: me.y, vx: me.vx, vy: me.vy, s: me.rideOn ? -1 : 0, score: me.fruit, lives: me.deadT > 0 ? 0 : 1, bugs: GAME.bugs.filter(g => g.eaten && g.by === me).map(g => g.id) })
      .then(j => { this.lastOk = performance.now(); const o = (j.players || []).find(p => p.id !== this.id); if(!o) return;
        r.net = { x: +o.x, y: +o.y, vx: +o.vx, vy: +o.vy, s: +o.s, score: +o.score, at: performance.now() }; r.k = o.k;
        for(const id of (o.bugs || [])){ const g = GAME.bugs[id]; if(g && !g.eaten){ g.eaten = true; g.by = r; } }
        if(o.st === 'win' && !GAME.over) GAME.finish(true, 'sky');
        if(o.st === 'out' && !r.out && !GAME.over && state === 'play'){ r.out = true; r.deadT = 1.4; if(players.every(q => q.out)) GAME.finish(false, 'flood'); } })
      .catch(() => {}).finally(() => { this.busy = false; });
  },
};
addEventListener('keydown', e => { if(state !== 'play' || e.repeat) return; if(e.code === 'KeyT' || e.code === 'ArrowUp' || e.code === 'Enter') GAME.twist(GAME.me(), true); });
addEventListener('keyup', e => { if(state !== 'play') return; const p = GAME.me(); if(p && p.aimOn) GAME.release(p, 0, 0); });

