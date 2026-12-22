// ---------- POLISH: the fastest jump from "flat shapes" to "a real game" ----------
// Ranked by look gained per minute (see packs/art/STYLES.md): 1 light + grade + vignette, 2 bloom on bright things,
// 3 contact shadows (things sit ON the world), 4 glossy shapes (gradient body, top highlight, dark rim),
// 5 motion trails + impact rings, 6 ambient dust for depth. All of it is drawn by the template; GAME just calls:
//   POLISH.shape(kind, x, y, w, h, col, {shadow, glow})   kind: 'ball' | 'box' | 'gem' | 'pill'  (candy/toy finish)
//   POLISH.shadow(x, groundY, w)      soft contact shadow       POLISH.trail(obj, col, w)   ribbon behind a moving obj
//   POLISH.ring(x, y, col, r)         impact shockwave          POLISH.backdrop(top, bottom) lit two-tone sky
//   POLISH.layers({kind, cam, n})     parallax silhouettes with haze: 'mountains' | 'hills' | 'dunes' | 'city' | 'forest' (auto when THEME.layers is set)
const POLISH = (() => {
  const P = Object.assign({ grade: 'warm', bloom: 0.25, vignette: 0.35, dust: 16, light: 0.45 }, THEME.polish || {});
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255;
    const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); return `rgb(${f(r)},${f(g)},${f(b)})`; };
  const GRADE = { warm: ['rgba(255,190,120,.16)', 'rgba(60,20,90,.22)'], cool: ['rgba(150,210,255,.14)', 'rgba(10,30,70,.25)'],
                  dusk: ['rgba(255,140,170,.16)', 'rgba(40,10,70,.28)'], none: null };
  // grade + vignette are CSS layers over the canvas: the GPU compositor blends them, so they cost the game's frame nothing
  const ovs = [];
  if(THEME.polish){
    const gr = GRADE[P.grade], mk = css => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;' + css; cv.after(d); ovs.push(d); };
    if(P.vignette > 0) mk(`background:radial-gradient(ellipse 75% 70% at 50% 47%,rgba(8,4,20,0) 55%,rgba(8,4,20,${P.vignette}) 100%)`);
    if(gr) mk(`background:linear-gradient(${gr[0]},${gr[1]});mix-blend-mode:soft-light`);
  }
  const dust = Array.from({ length: P.dust }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random()*0.7, p: Math.random()*7 }));
  const rings = [];
  let bl = null, blx = null, slow = 0, filterOk = 'filter' in ctx;
  const rgbOf = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const mix = (a, b, k) => { const A = rgbOf(a), B = rgbOf(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v)*k)).join(',')})`; };
  function backdrop(top, bottom){
    top = top || (THEME.sky ? THEME.sky[0] : shade(THEME.bg, 0.12)); bottom = bottom || (THEME.sky ? THEME.sky[1] : shade(THEME.bg, -0.55));
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom); ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);
    const k = ctx.createRadialGradient(W*0.25, -H*0.05, 0, W*0.25, -H*0.05, Math.max(W, H)*0.75);  // warm key light from top-left
    k.addColorStop(0, `rgba(255,170,110,${0.45*P.light})`); k.addColorStop(0.5, `rgba(255,120,140,${0.12*P.light})`); k.addColorStop(1, 'rgba(255,120,140,0)');
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = k; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  // Parallax silhouettes (Alto's / Monument Valley look): far layers fade into the haze colour and scroll slower.
  // kind: 'mountains' | 'hills' | 'dunes' | 'city' | 'forest'. cam: world x the camera is at (default: slow drift).
  function layers(o = {}){
    const kind = o.kind || THEME.layers || 'hills', n = o.n || 4, cam = o.cam ?? performance.now()/1000*U*4, top = o.top ?? 0.5;
    const haze = o.haze || (THEME.sky ? THEME.sky[1] : shade(THEME.bg, 0.3)), base = o.base || THEME.ground || (THEME.sky ? THEME.sky[0] : shade(THEME.bg, -0.6));
    const hz = rgbOf(haze[0] === '#' ? haze : '#ffffff');
    if(o.sun !== false){ const sx = W*0.68, sy = H*top*0.72, r = Math.min(W, H)*0.09;
      const g = ctx.createRadialGradient(sx, sy, r*0.8, sx, sy, r*5); g.addColorStop(0, 'rgba(255,240,210,.55)'); g.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill(); }
    const hash = v => { const x = Math.sin(v*127.1)*43758.5453; return x - Math.floor(x); };
    for(let i = 0; i < n; i++){
      const d = (i + 1)/n, y0 = H*(top + (1 - top)*0.6*d), amp = H*(0.05 + 0.05*d)*({ mountains: 2, dunes: 0.7, city: 1.4 }[kind] || 1);
      const off = cam*(0.12 + d*0.88), sd = i*13.7, sc = U*(kind === 'city' ? 9 : 40)*(0.7 + 0.3*d);
      ctx.fillStyle = mix(haze[0] === '#' ? haze : '#ffffff', base[0] === '#' ? base : '#000000', 0.2 + 0.8*d*d);
      ctx.beginPath(); ctx.moveTo(-4, H);
      for(let x = -4; x <= W + 8; x += kind === 'city' ? 3 : 6){
        const u = (x + off)/sc; let y;
        if(kind === 'mountains') y = y0 - amp*((1 - Math.abs(Math.sin(u*0.9 + sd)))*0.65 + (1 - Math.abs(Math.sin(u*2.3 + sd*2)))*0.25 + Math.sin(u*7 + sd)*0.04);
        else if(kind === 'dunes') y = y0 - amp*(0.5 + 0.5*Math.sin(u + 0.6*Math.sin(u + sd) + sd));
        else if(kind === 'city') y = y0 - amp*(0.25 + 0.75*hash(Math.floor(u) + sd))*(Math.abs(u - Math.round(u)) < 0.42 ? 1 : 0.15);
        else if(kind === 'forest'){ const f = u*4 - Math.floor(u*4); y = y0 - amp*(0.35 + 0.25*Math.sin(u + sd)) - amp*0.5*(1 - Math.abs(f - 0.5)*2)*(0.6 + 0.4*hash(Math.floor(u*4) + sd)); }
        else y = y0 - amp*(0.55 + 0.35*Math.sin(u + sd) + 0.1*Math.sin(u*2.7 + sd));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 8, H); ctx.closePath(); ctx.fill();
      const m = ctx.createLinearGradient(0, y0 - amp*0.2, 0, y0 + H*0.12);                       // mist pooling at each layer's foot
      m.addColorStop(0, `rgba(${hz},0)`); m.addColorStop(1, `rgba(${hz},${0.35*(1 - d*0.6)})`); ctx.fillStyle = m; ctx.fillRect(0, y0 - amp*0.2, W, H*0.12 + amp*0.2);
    }
  }
  function shadow(x, gy, w, a = 0.35){
    ctx.save(); ctx.translate(x, gy); ctx.scale(1, 0.28);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w*0.6); g.addColorStop(0, `rgba(10,5,25,${a})`); g.addColorStop(1, 'rgba(10,5,25,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w*0.6, 0, 7); ctx.fill(); ctx.restore();
  }
  function path(kind, w, h){
    ctx.beginPath();
    if(kind === 'ball') ctx.ellipse(0, 0, w/2, h/2, 0, 0, 7);
    else if(kind === 'gem'){ ctx.moveTo(0, -h/2); ctx.lineTo(w/2, -h*0.1); ctx.lineTo(w*0.3, h/2); ctx.lineTo(-w*0.3, h/2); ctx.lineTo(-w/2, -h*0.1); ctx.closePath(); }
    else ctx.roundRect(-w/2, -h/2, w, h, kind === 'pill' ? Math.min(w, h)/2 : Math.min(w, h)*0.24);
  }
  function shape(kind, x, y, w, h, col, o = {}){
    if(o.shadow !== false) shadow(x, o.ground !== undefined ? o.ground : y + h*0.55, w*1.1, 0.3);
    ctx.save(); ctx.translate(x, y); if(o.rot) ctx.rotate(o.rot); if(o.sq) ctx.scale(1 + o.sq, 1 - o.sq);
    if(o.glow){ ctx.shadowColor = col; ctx.shadowBlur = w*0.5; }
    const lw = Math.max(2, Math.min(w, h)*0.08);
    path(kind, w, h); ctx.fillStyle = shade(col, -0.55); ctx.fill();                                   // dark rim
    ctx.shadowBlur = 0;
    ctx.save(); ctx.scale(1 - lw*2/w, 1 - lw*2/h); path(kind, w, h);
    const g = ctx.createLinearGradient(0, -h/2, 0, h/2); g.addColorStop(0, shade(col, 0.28)); g.addColorStop(0.55, col); g.addColorStop(1, shade(col, -0.25));
    ctx.fillStyle = g; ctx.fill(); ctx.restore();                                                    // lit body
    ctx.save(); path(kind, w, h); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(-w*0.12, -h*0.28, w*0.3, h*0.13, -0.25, 0, 7); ctx.fill();   // highlight
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(-w, h*0.22, w*2, h);                              // bounce shade
    ctx.restore(); ctx.restore();
  }
  function trail(o, col, w){
    const tr = o._tr || (o._tr = []); tr.push(o.x, o.y); if(tr.length > 24) tr.splice(0, 2);
    if(tr.length < 4) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.globalCompositeOperation = 'lighter';
    for(let i = 2; i < tr.length; i += 2){ const k = i / tr.length; ctx.strokeStyle = col; ctx.globalAlpha = k*0.22; ctx.lineWidth = w*(0.35 + 0.65*k);
      ctx.beginPath(); ctx.moveTo(tr[i-2], tr[i-1]); ctx.lineTo(tr[i], tr[i+1]); ctx.stroke(); }
    ctx.restore();
  }
  function ring(x, y, col = '#fff', r = U*8){ rings.push({ x, y, col, r, t: 0 }); }
  function particles(list){                                                                          // round, glowing, shrinking
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for(const p of list){ const k = Math.max(0, Math.min(1, p.life*1.6)); ctx.globalAlpha = k; ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, U*0.55*(0.4 + k), 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function world(dt){                                                                                // drawn after the game, under the post pass
    for(const r of rings){ r.t += dt; const k = r.t / 0.4; if(k > 1) continue;
      ctx.strokeStyle = r.col; ctx.globalAlpha = 1 - k; ctx.lineWidth = U*1.2*(1 - k);
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r*(0.3 + k*1.1), 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1; for(let i = rings.length - 1; i >= 0; i--) if(rings[i].t > 0.4) rings.splice(i, 1);
    const now = performance.now()/1000;
    for(const d of dust){ const x = ((d.x + now*0.006*d.z) % 1)*W, y = ((d.y + Math.sin(now*0.3 + d.p)*0.01 - now*0.004*d.z + 1) % 1)*H;
      ctx.globalAlpha = 0.12 + 0.18*d.z*(0.5 + 0.5*Math.sin(now*1.3 + d.p)); ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, y, U*0.25*d.z + 0.6, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function post(frameMs){
    const w3 = typeof W3 !== 'undefined' && W3.ok && W3.postOn && W3.postOn();                  // the 3D pack grades and blooms the world itself
    for(const d of ovs) d.hidden = w3; if(w3) return;
    if(frameMs > 24) slow = Math.min(90, slow + 1); else slow = Math.max(0, slow - 0.2);
    const cheap = slow > 60;                                                                          // phone struggling: drop bloom first
    if(P.bloom > 0 && filterOk && !cheap){                                                           // bloom: bright parts, blurred, added back
      const w = Math.max(1, cv.width >> 2), h = Math.max(1, cv.height >> 2);
      if(!bl || bl.width !== w || bl.height !== h){ bl = document.createElement('canvas'); bl.width = w; bl.height = h; blx = bl.getContext('2d'); }
      blx.globalCompositeOperation = 'copy'; blx.filter = 'brightness(.6) contrast(3.2) saturate(1.2) blur(4px)';   // only the brightest highlights survive: a little bokeh, not haze blx.drawImage(cv, 0, 0, w, h); blx.filter = 'none';
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = P.bloom; ctx.drawImage(bl, 0, 0, W, H); ctx.restore();
    }
  }
  return { P, backdrop, layers, shadow, shape, trail, ring, particles, world, post, shade, mix };
})();
if(THEME.polish) cv.style.filter = 'saturate(1.12) contrast(1.05)';   // cheap global grade on the GPU compositor
