// ---- Play with a Friend: lobby, pairing, state sync, drops. Two phones, one room of 4 letters.
// Phones talk directly (WebRTC through PeerJS). If the site also runs the optional relay (api/room.js), it covers networks that block that.
// Nothing here touches the network until the lobby opens, and everything stops when it closes or the player goes home.
//
// What the rest of the game uses:
//   NET.open()            host a room        NET.open('BCDF')  join one        NET.open(NET.room, true)  "Climb again" with the same buddy
//   NET.close()           leave on purpose (tells the buddy)
//   NET.tick(dt)          once per frame in a friend round, after the local chameleon has moved
//   NET.guest NET.peer NET.room   my role, my buddy ({ k } or null), the code     NET.ks()  [my colour, buddy's colour]
// Fields read from my player and written on the buddy: x y vx vy ph att on out dir side ground held stunT, and for looks sq phT stillT bonkAt maxY.
// Also uses GAME.clock and GAME.water when present (both phones run on one clock), GAME.finish, .leaves, .colOf, .scr, .letFall and window.__game.look.
const NET = (() => {
  const V = 1, NS = 'tongue-twister-v1-', ABC = 'BCDFGHJKMNPRSTWXYZ';          // no I L O Q U V (look alike), no A E (spells words)
  const SRC = (document.currentScript && document.currentScript.src) || '', MINE = -1;
  const SEND_MS = 50, QUIET_MS = 1300, GIVE_UP_MS = 5000;                     // 20 states a second; this long without news = "waiting"; then the CPU takes over
  const LIMITS = { idle: 8 * 60000 };                                        // ms a lobby may sit open before it closes itself
  const now = () => performance.now(), num = (v, d = 0) => (Number.isFinite(v) ? v : d), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FLY = ['air', 'twist', 'fall'], REEL = ['wind', 'reel', 'yank', 'drop'];                                                       // GAME's names for flying free and for being pulled by the tongue
  const r2 = v => Math.round(num(v) * 100) / 100;
  const rand = (n, abc = 'abcdefghijklmnopqrstuvwxyz0123456789') => { const b = crypto.getRandomValues(new Uint8Array(n * 2)); let s = ''; for(let i = 0; i < n; i++) s += abc[(b[i*2] * 256 + b[i*2 + 1]) % abc.length]; return s; };

  // ---------- pure helpers (test/net.test.mjs) ----------
  const cleanCode = s => { s = String(s ?? ''); const m = /[?&#](?:join|room)=([a-z]{4})\b/i.exec(s); return (m ? m[1] : s).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); };
  const pageUrl = () => { for(const u of [location.href, document.baseURI]) if(/^https?:/.test(u || '')) return u; return ''; };
  const linkFor = (code, page) => (page ? new URL('?join=' + code, page).href : '');      // drops the page's own query and hash, keeps its folder
  const pair = (h, g, n = 6) => { const ok = (v, d) => (Number.isInteger(v) && v >= 0 && v < n ? v : d); h = ok(h, 0); g = ok(g, h === 1 ? 0 : 1); return [h, g === h ? (g + 1) % n : g]; };   // the guest shifts if both picked the same
  function qrPath(text){                                                     // one SVG path of dark runs, plus the module count
    const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = '';
    for(let y = 0; y < n; y++) for(let x = 0; x < n; x++) if(q.isDark(y, x)){ let w = 1; while(x + w < n && q.isDark(y, x + w)) w++; d += `M${x} ${y}h${w}v1h-${w}z`; x += w; }
    return { n, d };
  }
  // Estimates the buddy's clock from ping round trips: the quickest recent trip is the most honest one.
  class Clock {
    constructor(){ this.s = []; this.old = false; }
    reset(){ this.old = true; }                                              // after sleep or a new connection: the next sample replaces everything known so far
    add(sent, theirs, got){ const rtt = got - sent; if(!(rtt >= 0) || !Number.isFinite(theirs)) return; if(this.old){ this.s = []; this.old = false; } this.s.push({ rtt, off: theirs + rtt/2 - got, at: got }); this.s = this.s.filter(q => got - q.at < 20000).slice(-16); }
    get best(){ return this.s.reduce((a, b) => (!a || b.rtt < a.rtt ? b : a), null); }
    get rtt(){ return this.best ? this.best.rtt : 0; }
    get off(){ return this.best ? this.best.off : 0; }                       // their clock = mine + off
    get ready(){ return this.s.length > 0; }
  }
  // The buddy's recent snapshots, played back slightly late so motion stays smooth when packets are late, lost or out of order.
  class Track {
    constructor(max = 250){ this.b = []; this.done = 0; this.lat = null; this.jit = 0; this.delay = 100; this.max = max; }
    push(s, theirNow){                                                       // s: { n, c: time sent (their clock), x, y, vx, vy, p, ... }
      if(this.b.some(q => q.n === s.n) || (this.b.length > 3 && s.n < this.b[0].n)) return;
      let i = this.b.length; while(i > 0 && this.b[i - 1].n > s.n) i--; this.b.splice(i, 0, s); if(this.b.length > 60) this.b.shift();
      if(this.lat === null) this.lat = clamp(theirNow - s.c, 0, this.max); const late = clamp(theirNow - s.c, 0, this.lat + 200);     // one long hiccup must not slow everything down
      this.jit += (Math.abs(late - this.lat) - this.jit) * 0.1; this.lat += (late - this.lat) * 0.1;
    }
    tune(dt){ const want = clamp((this.lat || 0) + SEND_MS + this.jit * 2, 100, this.max); this.delay += clamp(want - this.delay, -dt * 60, dt * 250); return this.delay; }   // grows fast, shrinks slowly
    at(time, onNew){                                                         // → pose at `time` (their clock); onNew(snapshot, previous) once for each snapshot passed
      const b = this.b; if(!b.length) return null;
      let i = -1; while(i + 1 < b.length && b[i + 1].c <= time) i++;
      for(let j = 0; j <= i; j++) if(b[j].n > this.done){ this.done = b[j].n; if(onNew) onNew(b[j], this.prev || null); this.prev = b[j]; }
      while(i > 1){ b.shift(); i--; }
      if(i < 0) return { ...b[0], ahead: false };
      const a = b[i], c = b[i + 1];
      if(!c){ const h = Math.min(a.a === MINE ? 0.08 : 0.25, (time - a.c) / 1000), z = b[i - 1], fly = FLY.includes(a.p), g = z && fly && z.p === a.p && a.c - z.c > 15 && a.c - z.c < 300 ? clamp((a.vy - z.vy) / (a.c - z.c) * 1000, -300, 0) : 0;   // no news: carry on along the arc for a quarter second
        if(!a.p) return { ...a, vx: 0, vy: 0, ahead: false };
        let x = a.x + a.vx*h, y = a.y + a.vy*h + g*h*h/2; if(!fly && Array.isArray(a.a)){ const dx = a.a[0] - a.x, dy = a.a[1] + 1.2 - a.y; if(Math.hypot(a.vx, a.vy)*h > Math.hypot(dx, dy)){ x = a.x + dx; y = a.y + dy; } }   // reeling in stops at the branch
        return { ...a, x, y, vy: a.vy + g*h, ahead: true }; }
      const T = (c.c - a.c) / 1000, u = clamp((time - a.c) / (c.c - a.c || 1), 0, 1), L = (p, q) => p + (q - p)*u;
      if(Math.hypot(c.x - a.x, c.y - a.y) > 60 && T < 0.2) return { ...a, ahead: false };                                                    // a jump, not a move
      if(a.p !== c.p || !a.p || T > 0.3) return { ...a, x: L(a.x, c.x), y: L(a.y, c.y), vx: L(a.vx, c.vx), vy: L(a.vy, c.vy), ahead: false };
      const u2 = u*u, u3 = u2*u, H = (p, m, q, w) => (2*u3 - 3*u2 + 1)*p + (u3 - 2*u2 + u)*T*m + (3*u2 - 2*u3)*q + (u3 - u2)*T*w;            // same move: follow its curve
      return { ...a, x: H(a.x, a.vx, c.x, c.vx), y: H(a.y, a.vy, c.y, c.vy), vx: L(a.vx, c.vx), vy: L(a.vy, c.vy), ahead: false };
    }
  }

  // ---------- transports ----------
  // Each has kind, host(code, cb) and join(code, cb), both returning a handle { close(), rest?(bool), wake?() }.
  //   cb.ready()  the room is open      cb.taken()  the code is in use      cb.link(link)  a phone connected      cb.fail(why)  none | full | blocked | net | absent
  // A link is { kind, send(obj, fast), close(), onmsg, onclose, clock?() }. fast = may be lost or arrive out of order.
  // Tests put their own in window.TT_NET (test/net-sim.mjs).
  const libs = {};
  function lib(name, ready){                                                 // vendor files load on first use
    if(ready()) return Promise.resolve();
    return libs[name] = libs[name] || [SRC && new URL('../vendor/' + name, SRC).href, 'vendor/' + name].filter(Boolean).reduce((p, u) => p.catch(() => new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = u; s.onload = () => (ready() ? ok() : no(new Error(name))); s.onerror = () => { s.remove(); no(new Error(name)); }; document.head.appendChild(s); })), Promise.reject(new Error('start')))
      .catch(e => { delete libs[name]; throw e; });
  }
  const P2P = {
    kind: 'p2p',
    wrap(conn, bye){                                                         // PeerJS gives one reliable channel; a second one with fixed id 100 carries the states and never resends
      const link = { kind: 'p2p', onmsg: null, onclose: null }; let dc = null, shut = false;
      const got = d => { if(!shut && d && typeof d === 'object' && link.onmsg) link.onmsg(d); };
      try { dc = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); dc.onmessage = e => { try { got(JSON.parse(e.data)); } catch {} }; } catch { dc = null; }
      conn.on('data', got); conn.on('error', () => {});
      conn.on('close', () => { if(shut) return; shut = true; if(bye) bye(); if(link.onclose) link.onclose(); });
      link.send = (m, fast) => { if(shut) return; try { if(fast && dc && dc.readyState === 'open'){ if(dc.bufferedAmount < 32768) dc.send(JSON.stringify(m)); } else conn.send(m); } catch {} };
      link.close = () => { if(shut) return; shut = true; setTimeout(() => { try { conn.close(); } catch {} if(bye) bye(); }, 300); };            // let the goodbye out first
      link.pc = conn.peerConnection;
      return link;
    },
    host(code, cb){
      let peer = null, dead = false, tries = 0, timer = null;
      const again = () => { if(dead) return; clearTimeout(timer); timer = setTimeout(up, Math.min(8000, 700 * 2 ** tries++)); };
      const up = () => { if(dead) return; clearTimeout(timer);
        if(peer && !peer.destroyed){ if(peer.disconnected) try { peer.reconnect(); } catch {} return; }
        lib('peerjs.min.js', () => typeof Peer !== 'undefined').then(() => { if(dead) return;
          peer = new Peer(NS + code, { debug: 0 });
          peer.on('open', () => { tries = 0; cb.ready(); });
          peer.on('connection', conn => { conn.on('open', () => { if(dead) conn.close(); else cb.link(this.wrap(conn)); }); conn.on('error', () => {}); });
          peer.on('disconnected', again);
          peer.on('error', e => { if(dead) return; if(e.type === 'unavailable-id'){ if(!tries) { dead = true; peer.destroy(); cb.taken(); } else { peer.destroy(); again(); } }   // after a drop the broker may still hold our own old id
            else if(e.type === 'browser-incompatible'){ dead = true; cb.fail('blocked'); } else if(e.type !== 'peer-unavailable' && e.type !== 'webrtc'){ cb.fail('net'); again(); } });
        }, () => { cb.fail('net'); again(); }); };
      up();
      return { kind: 'p2p', wake(){ tries = 0; up(); }, close(){ dead = true; clearTimeout(timer); if(peer) setTimeout(() => peer.destroy(), 350); } };
    },
    join(code, cb){
      let peer = null, dead = false, linked = false; const end = why => { if(dead || linked) return; dead = true; clearTimeout(limit); if(peer) peer.destroy(); cb.fail(why); };
      const limit = setTimeout(() => end(peer && peer.open ? 'blocked' : 'net'), 12000);
      lib('peerjs.min.js', () => typeof Peer !== 'undefined').then(() => { if(dead) return;
        peer = new Peer(NS + 'g-' + rand(12), { debug: 0 });
        peer.on('open', () => { if(dead || linked) return; const conn = peer.connect(NS + code, { reliable: true, serialization: 'json' });
          conn.on('open', () => { if(dead) return; linked = true; clearTimeout(limit); cb.link(this.wrap(conn, () => peer.destroy())); }); conn.on('error', () => end('blocked')); conn.on('close', () => end('blocked')); });
        peer.on('error', e => end(e.type === 'peer-unavailable' ? 'none' : e.type === 'webrtc' || e.type === 'browser-incompatible' ? 'blocked' : 'net'));
      }, () => end('net'));
      return { kind: 'p2p', close(){ if(linked) return; dead = true; clearTimeout(limit); if(peer) peer.destroy(); } };
    },
  };
  // The relay is a pair of mailboxes that both phones poll. Each post carries every message the other side has not confirmed yet, so nothing gets lost.
  const Relay = {
    kind: 'relay', gone: false,                                              // gone: this site has no relay (404 on static hosts, 503 without a database); asked once per page
    async call(body, keepalive){
      const t0 = now(), r = await fetch(new URL('../api/room', SRC || location.href), { method: 'POST', keepalive: !!keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if([403, 404, 405, 501, 503].includes(r.status) || (r.ok && !/json/.test(r.headers.get('content-type') || ''))){ this.gone = true; return null; }
      if(!r.ok) throw new Error('relay ' + r.status);
      const j = await r.json(); j.sent = t0; j.got = now(); return j;
    },
    box(role, code, cb){
      const n = rand(8), id = myId(), clock = new Clock(); let out = [], fast = [], seq = 0, to = '', got = 0, fgot = 0, theirOff = null, link = null, dead = false, resting = false, seated = false, fails = 0, timer = null, busy = false, soon = false; const since = now();
      const gap = () => (link ? link.gap || 600 : now() - since > 180000 ? 4000 : 1500);
      const plan = ms => { clearTimeout(timer); if(!dead && !resting) timer = setTimeout(post, ms); };
      const drop = () => { const l = link; link = null; out = []; fast = []; to = ''; if(l && l.onclose) l.onclose(); };
      const take = d => {
        if(typeof d.n !== 'string') return;
        if(d.n !== to){ if(role === 'h' && d.to !== n) return; drop(); to = d.n; got = fgot = 0; theirOff = null;
          link = { kind: 'relay', gap: 600, onmsg: null, onclose: null, send(m, f){ if(f){ fast.push([++seq, m]); if(fast.length > 8) fast.shift(); } else { out.push([++seq, m]); if(busy) soon = true; else plan(20); } },
            close(){ setTimeout(() => { if(!dead){ dead = true; clearTimeout(timer); Relay.call({ op: 'leave', room: code, id }, true).catch(() => {}); } }, 600); }, clock: () => (theirOff === null || !clock.ready ? null : clock.off - theirOff) };
          cb.link(link); }
        if(Number.isFinite(d.so)) theirOff = d.so;
        if(d.to !== n) return;                                               // their box still answers someone else
        out = out.filter(([i]) => i > d.a); const l = link;
        const all = [...(Array.isArray(d.m) ? d.m : []).map(e => [e, 0]), ...(Array.isArray(d.f) ? d.f : []).map(e => [e, 1])].filter(([e]) => Array.isArray(e) && Number.isFinite(e[0]) && e[1] && typeof e[1] === 'object').sort((a, b) => a[0][0] - b[0][0]);
        for(const [[i, m], f] of all){ if(link !== l) return; if(f ? i <= fgot : i <= got) continue; if(f) fgot = i; else got = i; if(l && l.onmsg) l.onmsg(m); }
      };
      const post = async () => {
        if(dead || resting || busy) return; busy = true; soon = false;
        const op = seated ? 'sync' : role === 'h' ? 'open' : 'join';
        try {
          const j = await Relay.call({ op, room: code, id, role, data: { n, to, a: got, m: out.slice(0, 24), f: fast, so: clock.ready ? clock.off : null } });
          if(dead) return;
          if(!j){ dead = true; cb.fail('absent'); return; }
          fails = 0; clock.add(j.sent, j.now, j.got);
          if(!j.mine){ if(op === 'sync'){ seated = false; soon = true; } else { dead = true; if(role === 'h') cb.taken(); else cb.fail(j.host ? 'full' : 'none'); return; } }
          else if(!seated){ seated = true; if(role === 'h') cb.ready(); }
          if(j.peer) take(j.peer);
        } catch { if(++fails === 4){ if(link) drop(); else if(!seated && role === 'g'){ dead = true; cb.fail('net'); } } }
        finally { busy = false; if(!dead) plan(fails > 3 && !seated ? 15000 : soon || out.length ? 60 : fails ? 1000 : gap());          // a host that can't reach the relay (offline, or a sandboxed iframe) keeps trying, but rarely
        }
      };
      post();
      return { kind: 'relay', rest(on){ if(on === resting) return; resting = on; clearTimeout(timer); if(!on) plan(0); else if(link) drop(); }, wake(){ if(!busy) plan(0); },
        close(){ if(dead) return; if(link) link.close(); else { dead = true; clearTimeout(timer); if(seated) Relay.call({ op: 'leave', room: code, id }, true).catch(() => {}); } } };
    },
    host(code, cb){ if(this.gone){ cb.fail('absent'); return { kind: 'relay', close(){} }; } return this.box('h', code, cb); },
    join(code, cb){ if(this.gone){ setTimeout(() => cb.fail('absent'), 0); return { kind: 'relay', close(){} }; } return this.box('g', code, cb); },
  };
  const sources = () => (window.TT_NET ? [].concat(window.TT_NET) : [P2P, Relay]);

  // ---------- session: one room, at most one buddy ----------
  let S = null, idMem = '', lookWas = null;
  function myId(){ if(!idMem){ try { idMem = sessionStorage.getItem('tt-id') || ''; } catch {} if(!/^[a-z0-9]{12}$/.test(idMem)){ idMem = rand(12); try { sessionStorage.setItem('tt-id', idMem); } catch {} } } return idMem; }
  function myColour(guest){ let k; try { k = window.__game.look.me; } catch {} return Number.isInteger(k) ? k : guest ? 1 : 0; }
  const nCols = () => (window.CHAM && Array.isArray(CHAM.cols) && CHAM.cols.length > 1 ? CHAM.cols.length : 6);
  function ks(){ if(!S) return [0, 1]; const theirs = S.buddy ? S.buddy.k : undefined, [h, g] = S.guest ? pair(theirs, S.k, nCols()) : pair(S.k, theirs, nCols()); return S.guest ? [g, h] : [h, g]; }
  function dress(pick){                                                      // the game, the HUD and the result screen all read __game.look
    const look = window.__game && window.__game.look; if(!look) return; if(pick){ if(!lookWas) lookWas = { me: look.me, buddy: look.buddy }; [look.me, look.buddy] = pick; } else if(lookWas){ Object.assign(look, lookWas); lookWas = null; } }
  const colour = k => { try { return GAME.colOf(k) || '#58c03a'; } catch { return '#58c03a'; } };
  const send = (m, fast) => { if(S && S.link){ S.sent = now(); S.link.send(m, fast); } };
  const live = () => !!(S && S.round && !S.round.apart && !S.round.result);  // a shared round whose result is still open
  const theirNow = () => { const c = S.link && S.link.clock ? S.link.clock() : null; return Number.isFinite(c) ? now() + c : S.clock.ready ? now() + S.clock.off : null; };   // null until the first round trip

  function session(guest, code){
    S = { guest, code, k: myColour(guest), buddy: null, link: null, hs: [], timers: [], clock: new Clock(), rid: 0, round: null, me: false, them: false, startAt: 0, heard: 0, sent: 0, pinged: 0, waitAt: 0, away: '', shown: '' };
    NET.room = code; NET.guest = guest; NET.peer = null; S.beat = setInterval(beat, 250); return S;
  }
  function stopDial(s){ s.timers.forEach(clearTimeout); s.timers = []; s.hs.forEach(h => h.close()); s.hs = []; }
  function host(note){
    const s = session(false, rand(4, ABC)); s.note = note || ''; const opened = {}; let misses = 0;
    const up = () => { NET.room = s.code; s.hs = sources().map(T => T.host(s.code, {
      ready: () => { if(S !== s) return; opened[T.kind] = 1; s.open = true; s.offline = false; hostStatus(); },
      taken: () => { if(S !== s || s.buddy || misses++ > 5) return; const old = s.hs; s.hs = []; old.forEach(h => h.close()); s.code = rand(4, ABC); up(); if(s.shown === 'host') show('host'); },
      link: l => { if(S !== s) l.close(); else { l.onmsg = m => greet(s, l, m); } },
      fail: why => { if(S !== s || why === 'absent') return; if(!s.open){ s.offline = true; hostStatus(); } } })); };
    up(); show('host');
  }
  function join(code){ const s = session(true, code); show('join'); dial(s); }
  // Guest: direct first; the relay after a few seconds or as soon as direct fails. The first link to open wins.
  function dial(s){
    if(S !== s) return; stopDial(s); const list = sources(), why = {}, went = [];
    const go = i => { if(S !== s || s.link || went[i] || !list[i]) return; went[i] = true;
      s.hs.push(list[i].join(s.code, {
        link: l => { if(S !== s || s.link){ l.close(); return; } attach(s, l); greetHost(s, l); s.timers.forEach(clearTimeout); s.timers = []; const mine = l.kind; s.hs = s.hs.filter(h => { if(h.kind === mine) return true; h.close(); return false; }); },
        fail: w => { if(S !== s || s.link) return; why[i] = w; if(list.some((_, j) => !went[j])){ list.forEach((_, j) => go(j)); return; }
          if(list.every((_, j) => why[j])) noLuck(s, Object.values(why)); } })); };
    go(0); if(list.length > 1) s.timers.push(setTimeout(() => go(1), 4500));
  }
  function noLuck(s, why){
    if(s.round && !s.round.apart && !s.round.result){ s.timers.push(setTimeout(() => dial(s), 500)); return; }        // mid-climb: keep trying until the CPU takes over
    if(s.buddy){ if(s.shown) s.timers.push(setTimeout(() => dial(s), 700)); return; }                                        // beat() gives up after 10 s
    problem(why.includes('full') ? 'full' : why.includes('blocked') ? 'blocked' : why.includes('none') ? 'none' : 'net');
  }
  const hello = () => { const s = S, q = s.round && !s.round.apart ? s.round.result : null; if(!s.round) s.k = myColour(s.guest);
    send({ t: 'hi', v: V, id: myId(), k: s.k, r: s.rid, live: live(), done: q || undefined, lobby: !!s.shown, me: s.me }); };
  function greetHost(s, l){                                                   // a guest who came by link may still be loading the game: say hi once it can start
    if(S !== s || s.link !== l) return; if(typeof broken !== 'undefined' && broken){ leave(); return; }
    if(typeof ready !== 'undefined' ? ready : GAME.built){ hello(); return; } status('Found your buddy! Loading the game…'); setTimeout(() => greetHost(s, l), 120); }
  function attach(s, l){
    if(s.link && s.link !== l){ const old = s.link; old.onmsg = old.onclose = null; old.close(); }
    s.link = l; s.heard = now(); s.clock.reset(); s.pings = 0; s.pinged = 0;
    l.onmsg = m => { if(S === s && s.link === l) hear(m); };
    l.onclose = () => { if(S === s && s.link === l){ s.link = null; dropped(); } };
    for(const h of s.hs) if(h.rest) h.rest(l.kind !== h.kind);
    setTimeout(() => { if(S === s) beat(); }, 0);
  }
  function greet(s, l, m){                                                    // host: first words on a new link decide who it is
    if(S !== s || m.t !== 'hi') return;
    const no = why => { l.send({ t: 'no', v: V, why }); l.onmsg = null; setTimeout(() => l.close(), 400); };
    if(m.v !== V){ no('version'); if(s.shown === 'host') status('Your phones have different versions of the game. Refresh both and try again.'); return; }
    if(typeof m.id !== 'string' || (s.buddy && s.buddy.id !== m.id)) { no('full'); return; }
    s.buddy = { id: m.id, k: m.k }; attach(s, l); hello(); met(m);
  }
  function met(m){                                                            // both sides know each other now (first time, or after a drop)
    const s = S, r = s.round; s.them = !!m.me; s.away = ''; s.note = '';
    if(live() && !(m.live && m.r === s.rid)){ if(m.r !== s.rid) apart('left'); else if(m.done) settle(!!m.done.win, m.done.win ? 'sky' : m.done.why === 'time' ? 'time' : 'flood', m.done, !!m.done.win); else apart('back'); }
    if(r && !r.apart && r.loss && !r.result) send({ t: 'loss', r: s.rid, why: r.loss.why });
    s.busy = !m.lobby; NET.peer = { k: ks()[1] };
    if(s.shown){ if(s.again || s.busy){ if(!s.again){ s.again = true; s.me = true; send({ t: 'ready' }); } show('again'); maybeStart(); } else show('ready'); }
  }
  function dropped(){                                                         // the link is gone, but maybe not for long
    const s = S; if(!s) return;
    for(const h of s.hs) if(h.rest) h.rest(false);
    if(s.guest && s.buddy && (live() || s.shown)) { s.timers.push(setTimeout(() => { if(S === s && !s.link) dial(s); }, 150)); if(s.shown) status('Reconnecting…'); s.lostAt = now(); }
    else if(!s.guest && s.shown && !s.startAt){ s.lostAt = now(); status('Reconnecting…'); }
  }

  // ---------- messages ----------
  function hear(m){
    const s = S, r = s.round; s.heard = now();
    if(m.t === 's'){ if(r && !r.apart && m.r === s.rid) { const c = clean(m), T = theirNow(); r.track.push(c, T === null ? c.c : T); } return; }
    if(m.t === 'p'){ send({ t: 'q', a: m.a, b: now() }, true); return; }
    if(m.t === 'q'){ s.clock.add(m.a, m.b, now()); return; }
    if(m.t === 'h') return;
    if(m.t === 'hi'){ if(s.guest){ s.buddy = { id: m.id, k: m.k }; met(m); } return; }
    if(m.t === 'no'){ problem(m.why === 'version' ? 'version' : 'full'); return; }
    if(m.t === 'bye'){ gone(); return; }
    if(m.t === 'away'){ s.away = m.why || ''; if(s.away) s.awayAt = now(); return; }
    if(m.t === 'ready'){ s.them = true; s.busy = false; if(s.shown === 'again') show('again'); else if(!s.shown && !s.startAt) toast('Your buddy wants to climb again!'); maybeStart(); return; }
    if(m.t === 'go'){ if(!s.guest && s.shown === 'ready') begin(); return; }
    if(m.t === 'start'){ if(s.guest && !s.startAt){ const T = theirNow(); s.rid = num(m.r); startAt(num(m.seed) | 0, now() + (T === null ? 800 : clamp(num(m.at) - T, 0, 4000))); } return; }
    if(!r || m.r !== s.rid) return;                                          // the rest belongs to one round
    if(m.t === 'split'){ if(!r.apart && !r.result) apart(m.why === 'again' ? 'again' : 'back'); return; }
    if(r.apart) return;
    if(m.t === 'out'){ r.theirOut = true; return; }
    if(m.t === 'win'){ if(r.result && r.result.win) return; settle(true, 'sky', m, true); return; }
    if(m.t === 'loss'){ if(r.result){ tellResult(); if(!r.result.win) send({ t: 'lossok', r: s.rid }); return; } send({ t: 'lossok', r: s.rid }); settle(false, m.why === 'time' ? 'time' : 'flood', m); return; }
    if(m.t === 'lossok' && r.loss && !r.result) settle(false, r.loss.why, null);
  }
  function maybeStart(){ if(S && !S.guest && S.again && S.me && S.them && S.link && S.shown) begin(); }
  function begin(){                                                           // host only: pick the level and the moment, both on the shared clock
    const s = S; if(!s || s.guest || s.startAt || !s.link) return;
    s.rid++; const seed = (Math.random() * 2 ** 31) | 0, lead = s.link.kind === 'relay' ? 2800 : clamp(700 + s.clock.rtt * 2, 900, 2000), at = now() + lead;
    send({ t: 'start', r: s.rid, seed, at }); startAt(seed, at);
  }
  function startAt(seed, at){ const s = S; s.startAt = at; show('starting'); clearTimeout(s.launchT); s.launchT = setTimeout(() => { if(S === s) launch(seed); }, Math.max(0, at - now())); }             // not in s.timers: redialling clears those
  function launch(seed){
    const s = S; s.startAt = 0; s.again = false; s.me = s.them = false; s.waitAt = 0; s.lostAt = 0; s.away = ''; s.busy = false;
    s.round = { track: new Track(s.link && s.link.kind === 'relay' ? 900 : 250), n: 0, sentAt: 0, sig: '', att: null, theirOut: false, apart: false, result: null, loss: null, err: [0, 0], ahead: false }; NET.peer = { k: ks()[1] };
    dress(ks()); hide(); start('friend', seed);
  }
  function gone(){                                                            // the buddy left on purpose
    const s = S, shown = s.shown, playing = live(); if(playing) apart('left');
    shut(false); if(shown) problem('left'); else if(!playing && state === 'over') toast('Your buddy went home.');
  }

  // ---------- drops ----------
  function beat(){
    const s = S; if(!s) return; const n = now(), slept = s.beatAt && n - s.beatAt > 1600; s.beatAt = n;
    if(slept){ s.heard = Math.max(s.heard, n - 200); if(s.waitAt) s.waitAt = Math.max(s.waitAt, n - 1500); }     // this phone was asleep: give the buddy's news a moment to arrive
    const relay = s.link && s.link.kind === 'relay', r = s.round, quiet = s.link ? n - s.heard : 1e9;
    if(relay) s.link.gap = live() || s.startAt ? 200 : s.shown ? 600 : 1800;
    if(s.link){
      if(n - s.pinged > (s.pings < 6 ? 200 : 1000)){ s.pinged = n; s.pings++; send({ t: 'p', a: n }, true); } else if(n - s.sent > 220 && live()) send({ t: 'h' }, true);
      const why = document.hidden ? 'hidden' : ''; if(why !== (s.said || '')){ s.said = why; send({ t: 'away', why }); }
    }
    if(r && r.loss && !r.result && n - r.loss.at > (relay ? 3000 : 1500)) settle(false, r.loss.why, null);          // nobody answered: it is over either way
    if(live() && state === 'play'){
      const why = s.away || (quiet > (relay ? QUIET_MS * 2 : QUIET_MS) ? 'lost' : '');
      if(why && !s.waitAt){ s.waitAt = n; banner('Waiting for your buddy…'); } else if(!why && s.waitAt){ s.waitAt = 0; banner(''); }
      if(why === 'lost' && s.guest && s.link && quiet > 2200){ const l = s.link; s.link = null; l.onclose = l.onmsg = null; l.close(); dropped(); }
      if(s.waitAt && n - s.waitAt > GIVE_UP_MS) apart('lost');
    } else if(s.waitAt){ s.waitAt = 0; banner(''); }
    if(s.shown && !s.startAt && n - s.shownAt > LIMITS.idle){ send({ t: 'bye' }); problem('idle'); return; }      // a forgotten tab must not hold a room, or keep the relay's database awake
    if(!r || r.result || r.apart){
      if(s.buddy && s.link && quiet > 8000 && s.away !== 'hidden'){ const l = s.link; s.link = null; l.onclose = l.onmsg = null; l.close(); dropped(); }
      if(s.shown && s.buddy && !s.link && s.shown !== 'problem'){ s.lostAt = s.lostAt || n; if(n - s.lostAt > 10000) problem('lost'); } else if(s.link) s.lostAt = 0;
      if(!s.shown && (state === 'over' || paused)){ s.overAt = s.overAt || n; if(n - s.overAt > 180000) leave(); } else s.overAt = 0;  // nobody tapped for 3 minutes
    }
  }
  function apart(why){                                                        // from here the two phones play their own rounds, each with a CPU buddy
    const s = S, r = s.round; if(!r || r.apart) return; r.apart = true; s.waitAt = 0; banner(''); if(why === 'lost') send({ t: 'split', r: s.rid });
    toCpu(); if(!s.link) stopRetry(s);
    if(r.loss && !r.result && state === 'play'){ const w = r.loss.why; r.loss = null; GAME.finish(false, w); return; }
    toast(why === 'left' ? 'Your buddy left, so a CPU buddy jumped in.' : why === 'again' ? 'Your buddy started over, so a CPU buddy jumped in.' : why === 'back' ? 'You were away, so a CPU buddy jumped in.' : 'We lost your buddy, so a CPU buddy jumped in.');
  }
  function stopRetry(s){ s.timers.forEach(clearTimeout); s.timers = []; if(s.guest) stopDial(s); }
  function toCpu(){ const r = players.find(q => q.remote); if(!r) return;
    Object.assign(r, { remote: false, cpu: true, stunT: 0, buf: 0, held: false, from: r.on, catchL: null, knocked: false, think: 0.4 });
    if(state !== 'play') return;
    if(!r.out && (r.ph || !(r.on || r.ground))){ r.on = null; r.ground = false; GAME.letFall(r); }               // anywhere but on a branch: falls, and the CPU catches itself
    if(menuOpen || document.hidden){ menuOpen = false; actions.pause(); } }     // the climb is mine alone now, so the open menu can freeze it
  function shut(sayBye){
    const s = S; if(!s) return; S = null; clearInterval(s.beat); clearTimeout(s.launchT); banner(''); if(state !== 'play') dress(null); NET.peer = null;
    if(s.link){ const l = s.link; if(sayBye) l.send({ t: 'bye' }); l.onmsg = l.onclose = null; l.close(); }
    stopDial(s);
  }
  function leave(){ if(live()) S.round.apart = true; shut(true); hide(); toCpu(); }

  // ---------- one result for both ----------
  // A win needs no permission. A loss is only final once the buddy agrees they have not won, so the two phones can never disagree.
  const finish0 = GAME.finish;
  GAME.finish = function(win, why, ...rest){
    if(!live() || this.over || !modeDef().remote) return finish0.call(this, win, why, ...rest);
    const r = S.round;
    if(win){ if(!r.loss) settle(true, why, null); return; }
    if(!r.loss){ r.loss = { why, at: now() }; send({ t: 'loss', r: S.rid, why }); }
  };
  function settle(win, why, m, theirs){
    const r = S.round; if(r.result && !(win && !r.result.win)) return; const had = r.result; S.waitAt = 0; banner('');
    r.result = { win, why };
    if(theirs){ const b = players.find(q => q.remote), g = (GAME.leaves || []).find(l => l.goal); if(b){ b.out = false; b.ph = ''; b.att = null; b.vx = b.vy = 0; if(g){ b.x = g.x; b.y = g.y; } } }
    const time = theirs ? runTime(m.time) : null; if(time !== null && Number.isFinite(GAME.el)) GAME.el = time;                                             // the finisher's time counts on both phones
    if(had && GAME.over) Object.assign(GAME.over, { win, why }); else finish0.call(GAME, win, why);
    const o = GAME.over; if(o && theirs){ o.finisher = 'buddy'; if(time !== null && Number.isFinite(o.time)) o.time = time; }
    r.result.time = o ? o.time : undefined; if(win && !theirs) tellResult();
  }
  const tellResult = () => { const q = S.round.result; if(q.win) send({ t: 'win', r: S.rid, time: q.time }); };

  // ---------- each frame ----------
  // Anyone with the four letters can join, so nothing from the other phone is trusted: known names only, and numbers a climb can really have.
  const PHASES = ['', 'wind', 'reel', 'air', 'twist', 'haul', 'drop', 'fall'];
  const within = (v, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : null), runTime = v => within(v, 10, 80);
  function clean(m){
    const X = v => within(v, -80, 80) || 0, Y = v => within(v, -80, 1200) || 0, V = v => within(v, -600, 600) || 0;
    return { n: within(m.n, 0, 1e9) || 0, c: within(m.c, -1e12, 1e12) || 0, g: within(m.g, 0, 80), w: within(m.w, -80, 1200), x: X(m.x), y: Y(m.y), vx: V(m.vx), vy: V(m.vy),
      p: PHASES.includes(m.p) ? m.p : '', a: Array.isArray(m.a) ? [X(m.a[0]), Y(m.a[1])] : m.a === MINE ? MINE : 0, d: m.d < 0 ? -1 : 1, i: m.i < 0 ? -1 : m.i > 0 ? 1 : 0, f: m.f & 31 };
  }
  function tick(dt){
    const me = GAME.me(), b = players.find(q => q.remote); if(!me || !b) return;
    if(!S || !S.round || S.round.apart){ toCpu(); return; }                  // no friend on the line
    const s = S, r = s.round, n = now();
    // mine: 20 times a second, and at once when something changes, so a quick sling is never skipped
    const flags = (me.out ? 1 : 0) | (me.ground ? 2 : 0) | (me.knocked ? 4 : 0) | (me.stunT > 0 ? 8 : 0) | (me.held ? 16 : 0), sig = (me.ph || '') + '|' + (flags & 7);
    if(sig !== r.sig || me.att !== r.att || n - r.sentAt >= SEND_MS - 4){
      if(me.out && !r.saidOut){ r.saidOut = true; send({ t: 'out', r: s.rid }); }
      r.sig = sig; r.att = me.att; r.sentAt = n; const a = me.att === b ? MINE : me.att ? [r2(me.att.x), r2(me.att.y)] : 0;
      send({ t: 's', r: s.rid, n: ++r.n, c: Math.round(n * 10) / 10, g: Number.isFinite(GAME.clock) ? Math.round(GAME.clock * 1e4) / 1e4 : undefined, w: Number.isFinite(GAME.water) ? r2(GAME.water) : undefined, x: r2(me.x), y: r2(me.y), vx: r2(me.vx), vy: r2(me.vy), p: me.ph || '', a, d: me.dir < 0 ? -1 : 1, i: me.side, f: flags }, true); }
    // theirs
    b.sq = Math.max(0, (b.sq || 0) - dt*3); b.tongueT = Math.min(1, (b.tongueT || 0) + dt*10); b.lnch = Math.max(0, (b.lnch || 0) - dt*2); b.stunT = Math.max(0, (b.stunT || 0) - dt); b.phT = (b.phT || 0) + dt; if(b.out) b.deadT = Math.max(0.01, (b.deadT || 0) - dt);
    if(r.result) { if(!r.result.win || GAME.over && GAME.over.finisher === 'buddy') return; }
    const T = theirNow(), q = T === null ? null : r.track.at(T - r.track.tune(dt), (snap, prev) => arrive(b, me, snap, prev));
    if(q){
      const flip = q.i && b.side && q.i === -b.side ? -1 : 1;                 // each phone draws its own player on the left, so the buddy's side is mirrored
      let x = q.x * flip, y = q.y;
      if(r.ahead && !q.ahead && Math.hypot(b.x - x, b.y - y) < 25) r.err = [b.x - x, b.y - y];                      // glide out of a guess instead of snapping
      r.ahead = q.ahead; const k = Math.exp(-dt * 14); r.err[0] *= k; r.err[1] *= k;
      b.x = x + r.err[0]; b.y = y + r.err[1]; b.vx = q.vx * flip; b.vy = q.vy; b.dir = q.d * flip; b.maxY = Math.max(b.maxY || 0, b.y); b.stillT = !b.ph && !b.out ? (b.stillT || 0) + dt : 0;
    }
    if(r.theirOut && !b.out) splash(b);
    if(b.out && me.out && !r.loss && !r.result){ r.bothT = (r.bothT || 0) + dt; if(r.bothT > 0.9) GAME.finish(false, 'flood'); }
    hazards(dt);
  }
  function hazards(dt){                                                       // birds and flytraps on one clock: the guest follows the host, a phone that slept catches up
    const s = S, T = theirNow(), last = s.round.track.b.at(-1); if(!last || T === null || last.g === null || !Number.isFinite(GAME.clock) || GAME.over) return;
    const d = last.g + clamp((T - last.c) / 1000, 0, 1) - GAME.clock;
    if(d > 0.5) GAME.clock += d; else if(s.guest && Math.abs(d) <= 0.5) GAME.clock += clamp(d, -dt*0.4, d > 0.2 ? d : dt*0.6);
    if(s.guest && last.w !== null && Number.isFinite(GAME.water) && Math.abs(last.w - GAME.water) > 6) GAME.water += (last.w - GAME.water) * Math.min(1, dt*2);   // the water chases both players, so keep it level too
  }
  const fx = (name, ...a) => { try { asset('MUSIC', 'sfx', name, ...a); } catch {} };
  const puff = (b, col, n, k) => { try { burst(...GAME.scr(b.x, b.y), col, n, k); } catch {} };
  function splash(b){ b.out = true; b.att = null; b.ph = ''; b.on = null; b.cause = 'flood'; b.deadT = 1.4; puff(b, '#2aa6d8', 24, 1.3); fx('splash', { far: true }); }
  function arrive(b, me, q, z){                                               // the buddy's snapshot is on screen now: set what they are doing, with its sound and sparkle
    const flip = q.i && b.side && q.i === -b.side ? -1 : 1, was = z ? z.p : '', f = q.f, zf = z ? z.f : 2;
    const same = z && JSON.stringify(z.a) === JSON.stringify(q.a);
    if(!same || !b.att) b.att = q.a === MINE ? me : q.a ? (l => l || { x: q.a[0]*flip, y: q.a[1] })((GAME.leaves || []).find(l => Math.abs(l.x - q.a[0]*flip) < 0.6 && Math.abs(l.y - q.a[1]) < 0.6)) : null;
    b.ph = q.p; b.ground = !q.p && !!(f & 2); b.knocked = !!(f & 4); b.held = !!(f & 16);
    if(!q.p && !b.ground){ if(!b.on || Math.abs(b.on.y + 1.2 - q.y) > 1) b.on = (GAME.leaves || []).find(l => Math.abs(l.x - q.x*flip) < 1 && Math.abs(l.y + 1.2 - q.y) < 1) || null; } else b.on = null;
    if(f & 1){ if(!b.out) splash(b); return; } if(b.out && !S.round.theirOut){ b.out = false; b.deadT = 0; }
    if((q.p === 'fall' && was !== 'fall' && (f & 8)) || ((f & 4) && !(zf & 4))){ b.stunT = 0.3; b.phT = 0; b.bonkAt = GAME.clock; b.bonkT = t; puff(b, THEME.danger, 12, 0.9); return; }
    if((f & 8) && !(b.stunT > 0)) b.stunT = 0.1;
    if(q.p === was && (same || !q.a)) return;
    if(q.p !== was) b.phT = 0;                                               // the game keeps the buddy's everyday sounds off: two climbers at once is noise
    if(q.p === 'haul'){ b.tongueT = 0; fx('twist', { far: true }); squash(me, 0.4); puff(me, '#ff6fae', 16, 1); buzz(15); }
    else if(REEL.includes(q.p) && q.a) b.tongueT = 0;
    else if(FLY.includes(q.p) && (REEL.includes(was) || was === 'haul')){ b.lnch = 1; squash(b, 0.55); puff(b, '#fff6c8', 8, 0.5); }
    else if(!q.p && was) squash(b, 0.5);
  }

  // ---------- lobby ----------
  let el = null, back = null, faces = 0;
  const $ = s => el.querySelector(s);
  { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = SRC ? new URL('../css/lobby.css', SRC).href : 'css/lobby.css'; document.head.appendChild(css); }
  function root(){
    if(el) return el; el = document.createElement('div'); el.id = 'ttLobby'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'ttLobbyH'); document.body.appendChild(el);
    for(const k of ['pointerdown', 'pointerup', 'click', 'keyup']) el.addEventListener(k, e => e.stopPropagation());
    el.addEventListener('keydown', e => { e.stopPropagation();                // the game's own keys (space, letters, M) stay out of the way
      if(e.key === 'Tab'){ const f = [...el.querySelectorAll('button:not([disabled]),input')], i = f.indexOf(document.activeElement); if(f.length && (e.shiftKey ? i <= 0 : i === f.length - 1)){ e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } } });
    addEventListener('keydown', e => { if(!el.hidden && e.key === 'Escape'){ e.preventDefault(); e.stopImmediatePropagation(); const b = $('[data-esc]'); if(b) b.click(); } }, true);
    return el;
  }
  const btn = (id, label, cls = '') => `<button type="button" id="${id}" class="tl-btn ${cls}"${/\bx\b/.test(cls) ? ' data-esc' : ''}>${label}</button>`;
  const letters = c => `<div class="tl-code" role="img" aria-label="Room code ${[...c].join(' ')}">${[...c].map(l => `<b>${l}</b>`).join('')}</div>`;
  const face = (k, name, tag, on) => `<figure class="tl-face${on ? ' on' : ''}" style="--c:${colour(k)}"><canvas data-k="${k}" width="260" height="220" aria-hidden="true"></canvas><figcaption>${name}${tag ? `<small>${tag}</small>` : ''}</figcaption></figure>`;
  const spin = '<i class="tl-spin" aria-hidden="true"></i>';
  const WHY = {
    none: s => ['No room called ' + s.code, 'Check the four letters. Your buddy needs to keep their code on screen.', 1],
    full: () => ['That room is full', 'Two chameleons are already climbing there. Start your own room and share the code.', 0],
    version: () => ['Different versions', 'One of you has an older version of the game. Refresh the page on both phones, then try again.', 0],
    blocked: () => ['Your phones can’t connect', 'This network is blocking the connection. Put both phones on the same Wi-Fi and try again.', 1],
    net: () => ['No connection', 'Check that you are online, then try again.', 1],
    idle: () => ['Still there?', 'This room closed because nobody started climbing. Open a new one when your buddy is ready.', 0],
    left: () => ['Your buddy left', 'Start a new room, or climb with the CPU.', 0],
    lost: () => ['We lost your buddy', 'Their phone stopped answering. Start a new room, or climb with the CPU.', 0],
  };
  function reveal(){ root(); el.classList.toggle('tl-new', el.hidden); if(el.hidden){ back = document.activeElement; el.hidden = false; } inputLock = true; if(toastEl2) toastEl2.classList.remove('on'); }   // tl-new: the card pops in once, not on every change
  const focusOn = b => { const f = b && (b.matches('input') || !matchMedia('(pointer: coarse)').matches) ? b : el, go = () => { if(!el.hidden && f.isConnected && !el.contains(document.activeElement)) f.focus({ preventScroll: true }); };
    f.focus({ preventScroll: true }); setTimeout(go, 80); };                  // again a moment later: the screen behind drops focus when it changes   // no focus ring on a button nobody touched yet
  function show(view){
    const s = S; if(s.shown !== view) s.shownAt = now(); s.shown = view; reveal();
    const kk = ks(), pals = (a, b) => `<div class="tl-pals">${face(kk[0], 'You', a, a === 'Ready')}${face(kk[1], 'Buddy', b, b === 'Ready')}</div>`; let h = '', focus = '';
    if(view === 'host'){ h = `<h2 id="ttLobbyH">Play with a Friend</h2><div class="tl-qr" id="tlQr"></div><div class="tl-side"><p class="tl-sub">Scan with a phone camera, or enter this code</p>${letters(s.code)}<p class="tl-st" role="status"></p>
        <div class="tl-row">${btn('tlShare', canShare() ? 'Share link' : 'Copy link')}${btn('tlEnter', 'Enter a code', 'two')}</div>${btn('tlX', 'Cancel', 'x')}</div>`; focus = '#tlShare'; }
    else if(view === 'enter') { h = `<h2 id="ttLobbyH">Enter your buddy’s code</h2><form class="tl-form"><label class="tl-sub" for="tlIn">The four letters on their screen</label><input id="tlIn" class="tl-in" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-describedby="tlSt">
        <p class="tl-st" id="tlSt" role="status"></p><button type="submit" id="tlJoin" class="tl-btn big" disabled>Join</button></form>${btn('tlBack', 'Back', 'x')}`; focus = '#tlIn'; }
    else if(view === 'join'){ h = `<h2 id="ttLobbyH">Joining…</h2>${letters(s.code)}<p class="tl-st" role="status"></p>${btn('tlX', 'Cancel', 'x')}`; focus = '#tlX'; }
    else if(view === 'ready'){ h = `<h2 id="ttLobbyH">Your buddy is here!</h2>${pals()}<p class="tl-st" role="status">Either of you can start.</p>${btn('tlGo', 'Start climbing', 'big')}${btn('tlX', 'Leave', 'x')}`; focus = '#tlGo'; }
    else if(view === 'again'){ h = `<h2 id="ttLobbyH">Climb again</h2>${pals('Ready', s.them ? 'Ready' : s.busy ? 'Climbing' : 'Not yet')}<p class="tl-st" role="status"></p>${btn('tlX', 'Leave', 'x')}`; focus = '#tlX'; }
    else if(view === 'starting'){ h = `<h2 id="ttLobbyH">Here we go!</h2>${pals()}<p class="tl-st" role="status">Get ready to climb.</p>${btn('tlX', 'Leave', 'x')}`; focus = '#tlX'; }
    el.innerHTML = `<div class="tl-card tl-${view}">${h}</div>`; wire(view);
    focusOn($(focus));
  }
  function wire(view){
    const s = S, click = (id, f) => { const b = $('#' + id); if(b) b.onclick = () => { try { audio(); } catch {} f(b); }; };
    click('tlX', leave); click('tlEnter', () => show('enter')); click('tlBack', () => show('host'));
    click('tlShare', share); click('tlGo', b => { b.disabled = true; status('Starting…'); if(s.guest) send({ t: 'go' }); else begin(); });
    if(view === 'host'){ hostStatus(); drawQr(s); }
    if(view === 'join') status(s.buddy ? 'Reconnecting…' : 'Looking for your buddy…');
    if(view === 'again') status(!s.link ? 'Reconnecting…' : s.them ? 'Here we go!' : s.busy ? 'Your buddy is finishing a climb. You’re next!' : 'Waiting for your buddy to tap Climb again…');
    if(view === 'enter'){ const i = $('#tlIn'), go = $('#tlJoin'), fix = () => { const c = cleanCode(i.value); if(i.value !== c) i.value = c; go.disabled = c.length !== 4; };
      i.oninput = fix; i.onpaste = e => { const c = cleanCode(e.clipboardData && e.clipboardData.getData('text')); if(c){ e.preventDefault(); i.value = c; fix(); } };
      $('.tl-form').onsubmit = e => { e.preventDefault(); fix(); const c = i.value; if(c.length !== 4) return; if(c === s.code){ status('That’s your own code. Type the one on your buddy’s screen.', false); return; } try { audio(); } catch {} shut(false); join(c); }; }
    drawFaces();
  }
  function problem(why){                                                      // something ended the pairing: say what, and offer the way on
    const s = S || { code: NET.room }, [title, text, retry] = WHY[why](s); shut(false); reveal();
    el.innerHTML = `<div class="tl-card tl-problem"><h2 id="ttLobbyH">${title}</h2><p class="tl-st" role="alert">${text}</p>${retry ? btn('tlTry', 'Try again', 'big') : btn('tlNew', 'New room', 'big')}
      <div class="tl-row">${retry ? btn('tlNew', 'New room', 'two') : ''}${why === 'left' || why === 'lost' ? btn('tlCpu', 'Play with CPU', 'two') : btn('tlEnter', 'Enter a code', 'two')}</div>${btn('tlX', 'Close', 'x')}</div>`;
    const click = (id, f) => { const b = $('#' + id); if(b) b.onclick = () => { try { audio(); } catch {} f(); }; };
    click('tlTry', () => join(s.code)); click('tlNew', () => host()); click('tlEnter', () => { host(); show('enter'); }); click('tlCpu', () => { hide(); dress(null); start('cpu'); }); click('tlX', hide);
    focusOn($('.tl-btn'));
  }
  function hide(){ if(S) S.shown = ''; cancelAnimationFrame(faces); if(!el || el.hidden) return; el.hidden = true; el.innerHTML = ''; inputLock = false; if(back && back.isConnected && back !== document.body) try { back.focus({ preventScroll: true }); } catch {} back = null; }
  function status(text, busy = true){ const p = el && !el.hidden && $('.tl-st'); if(!p) return; p.innerHTML = busy ? spin : ''; p.append(text); }
  function hostStatus(){ const s = S; if(!s || s.shown !== 'host') return; el.firstChild.classList.toggle('tl-wait', !s.open);
    status(s.open ? s.note || 'Waiting for your buddy…' : s.offline ? 'Can’t get online. Still trying…' : 'Getting your room ready…'); }
  function drawQr(s){
    const box = $('#tlQr'), url = linkFor(s.code, pageUrl()); if(!url){ box.remove(); return; }
    lib('qrcode.min.js', () => typeof qrcode !== 'undefined').then(() => { const { n, d } = qrPath(url); box.innerHTML = `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR code that opens your room"><path d="${d}"/></svg>`; }).catch(() => box.remove());
  }
  const canShare = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;
  async function share(b){
    const url = linkFor(S.code, pageUrl()) || S.code, label = b.textContent;
    if(canShare()) try { await navigator.share({ title: THEME.name, text: `Climb with me in ${THEME.name}! Room ${S.code}`, url }); return; } catch(e){ if(e && e.name === 'AbortError') return; }
    let ok = false; try { await navigator.clipboard.writeText(url); ok = true; } catch {}
    if(!ok) try { const a = document.createElement('textarea'); a.value = url; a.className = 'tl-off'; el.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); b.focus(); } catch {}
    if(!b.isConnected) return; if(ok){ b.textContent = 'Copied!'; setTimeout(() => { b.textContent = label === 'Copied!' ? 'Copy link' : label; }, 1600); } else status('Couldn’t copy the link. Share the four letters instead.', false);
  }
  function drawFaces(){                                                       // the two chameleons, drawn by the game's own portrait
    cancelAnimationFrame(faces); const cs = [...el.querySelectorAll('canvas[data-k]')]; if(!cs.length) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let lastT = 0;
    const stills = cs.map(c => { try { return typeof UI !== 'undefined' && UI.still ? UI.still(+c.dataset.k, 260, 220) : null; } catch { return null; } });    // the real 3D chameleon, if the UI can picture it
    const draw = ms => { if(!cs[0].isConnected) return; if(!calm) faces = requestAnimationFrame(draw); if(ms - lastT < 40) return; lastT = ms;
      cs.forEach((c, i) => { const g = c.getContext('2d'), k = +c.dataset.k; g.clearRect(0, 0, 260, 220); g.save(); if(i){ g.translate(260, 0); g.scale(-1, 1); }
        const still = stills[i]; if(still) g.drawImage(still, 0, 0, 260, 220); else if(window.CHAM && typeof CHAM.portrait === 'function') try { CHAM.portrait(g, 128, 126, 224, { k, mood: 'home', t: calm ? 1 : ms/1000 + i*1.7 }); } catch {}
        else { g.fillStyle = colour(k); g.beginPath(); g.arc(130, 110, 80, 0, 7); g.fill(); } g.restore(); }); };
    faces = requestAnimationFrame(draw);
  }
  let toastT = 0, toastEl2 = null, bannerEl = null;
  function toast(msg){ if(!toastEl2){ toastEl2 = document.createElement('div'); toastEl2.id = 'ttToast'; toastEl2.setAttribute('role', 'status'); document.body.appendChild(toastEl2); } toastEl2.textContent = msg; toastEl2.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl2.classList.remove('on'), 3800); }
  function banner(msg){ if(!msg && !bannerEl) return; if(!bannerEl){ bannerEl = document.createElement('div'); bannerEl.id = 'ttWait'; bannerEl.setAttribute('role', 'status'); document.body.appendChild(bannerEl); } bannerEl.innerHTML = msg ? spin : ''; bannerEl.append(msg); bannerEl.classList.toggle('on', !!msg); }

  // ---------- page events ----------
  on('home', () => { if(S) leave(); dress(null); });
  on('start', m => { if(S && m !== 'friend') leave(); });
  document.addEventListener('visibilitychange', () => { const s = S; if(!s) return;
    if(document.hidden){ if(s.link){ s.said = 'hidden'; send({ t: 'away', why: 'hidden' }); } return; }
    s.clock.reset(); s.pings = 0; s.said = ''; send({ t: 'away', why: '' }); for(const h of s.hs) if(h.wake) h.wake(); beat(); });
  addEventListener('pagehide', () => { if(S) leave(); });

  return {
    room: '', guest: false, peer: null, tick, ks, toast,
    open(room, again){
      const code = cleanCode(room);
      if(!again && S && S.guest && S.code === code && !S.buddy) return;                                                            // already on the way in
      if(again && S && S.buddy){ const s = S; if(live()){ send({ t: 'split', r: s.rid, why: 'again' }); s.round.apart = true; } s.again = true; s.me = true; s.lostAt = s.link ? 0 : now(); show('again'); send({ t: 'ready' }); if(s.guest && !s.link) dial(s); maybeStart(); return; }
      shut(true); if(!again && code.length === 4) join(code); else host();
    },
    close(){ leave(); },
    stats(){ return S && { kind: S.link && S.link.kind, rtt: Math.round(S.clock.rtt), offset: Math.round(S.clock.off), delay: S.round && Math.round(S.round.track.delay), late: S.round && Math.round(S.round.track.lat || 0), jitter: S.round && Math.round(S.round.track.jit) }; },
    x: { Clock, Track, cleanCode, linkFor, pair, qrPath, ABC, NS, V, Relay, clean, runTime, arrive, toCpu, LIMITS, code: () => rand(4, ABC) },   // for tests
  };
})();
// A link or QR code with ?join=BCDF goes straight to "Joining…", before the title screen is ever seen.
{ const q = new URLSearchParams(location.search), c = NET.x.cleanCode(q.get('join') || q.get('room') || '');
  if(c.length === 4){ q.delete('join'); q.delete('room'); const rest = q.toString(); try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '')); } catch {} NET.open(c); } }
