// ---------- frame ----------
function update(dt){
  if(state !== 'play'){ if(state === 'over') overT += dt; }
  else if(!paused && hitT > 0){ hitT -= dt; }
  else if(!paused){
    t += dt;
    for(const p of players) p.inv = Math.max(0, p.inv - dt);
    const nl = 1 + Math.floor(t / 15);
    if(nl !== level){ level = nl; levelT = 2; sfx.level(); }
    levelT = Math.max(0, levelT - dt);
    GAME.update(dt);
    emit('update', dt);
  }
  for(const p of parts){ p.x += p.vx*dt; p.y += p.vy*dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt; }
  parts = parts.filter(p => p.life > 0);
  for(const f of floats){ f.y -= dt*U*6; f.life -= dt; }
  floats = floats.filter(f => f.life > 0);
  shake = Math.max(0, shake - dt*30);
  flashA = Math.max(0, flashA - dt*2.5);
}
function panel(){ ctx.fillStyle = 'rgba(11,13,26,0.74)'; ctx.fillRect(0, 0, W, H); }
function draw(){
  const big = Math.max(18, U*6), mid = Math.max(14, U*3.4), small = Math.max(12, U*2.6), topY = Math.max(30, U*7);
  ctx.save();
  ctx.fillStyle = THEME.bg; ctx.fillRect(0, 0, W, H);
  if(shake) ctx.translate((Math.random() - 0.5)*shake, (Math.random() - 0.5)*shake);
  if(GAME.backdrop) GAME.backdrop();                       // optional: the game's own background on every screen (title too)
  else if(THEME.polish){ POLISH.backdrop(); if(THEME.layers) POLISH.layers(); }
  else for(const s of stars){ ctx.fillStyle = `rgba(255,255,255,${0.2 + s.s*0.25})`; ctx.fillRect(s.x*W, s.y*H, s.s, s.s); }
  if(state !== 'title') GAME.draw();
  if(THEME.polish){ POLISH.particles(parts); POLISH.world(frameDt); }
  else for(const p of parts){ ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.col; ctx.fillRect(p.x - U*0.4, p.y - U*0.4, U*0.8, U*0.8); }
  for(const f of floats){ ctx.globalAlpha = Math.min(1, f.life*2); text(f.s, f.x, f.y, Math.max(13, U*2.6), f.col); }
  ctx.globalAlpha = 1; ctx.restore();
  if(THEME.polish) POLISH.post(frameDt*1000);
  if(flashA > 0){ ctx.globalAlpha = flashA; ctx.fillStyle = flashC; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

  const online = players.some(q => q.remote);
  if(UIK.on){ UIK.notes = []; emit('draw', { big, mid, small, topY }); uiFrame(online); return; }
  if(state === 'play'){
    if(players.length === 1){
      const p = players[0];
      text(p.score, CX, topY, big);
      text(`BEST ${best}`, 14, 24, small, 'rgba(255,255,255,.6)', 600, 'left');
    } else players.forEach((p, i) => {
      const x = W*(i + 1)/(players.length + 1), ty = W < 600 ? Math.max(topY, 74) : topY;
      ctx.globalAlpha = p.alive ? 1 : 0.4; text(`P${p.id}${online && !p.remote ? ' (you)' : ''}  ${p.score}`, x, ty, big*0.8, p.col); ctx.globalAlpha = 1;
    });
    text(`LEVEL ${level}`, 14, players.length === 1 ? 24 + small*1.3 : 24, small, 'rgba(255,255,255,.6)', 600, 'left');
    if(levelT > 0){ ctx.globalAlpha = Math.min(1, levelT); text(`LEVEL ${level}`, CX, CY, big, THEME.accent); ctx.globalAlpha = 1; }
    if(t < 5){
      ctx.globalAlpha = Math.min(1, 5 - t);
      if(players.filter(q => !q.remote).length === 1) text(THEME.hint, CX, H - mid*2.2, mid, THEME.hintCol, 600);
      else { const n = W < 600; text(n ? 'P1: tap left' : 'P1: tap LEFT half · A', W*0.25, H - mid*2.2, mid, players[0].col);
                                 text(n ? 'P2: tap right' : 'P2: tap RIGHT half · L', W*0.75, H - mid*2.2, mid, players[1].col); }
      ctx.globalAlpha = 1;
    }
    if(paused){ panel(); text('Paused', CX, CY, big); text('Tap to resume', CX, CY + big*1.4, mid, 'rgba(124,204,255,.9)'); }
  } else if(state === 'title'){
    panel();
    text(THEME.name, CX, CY - big*2.3, big*1.3);
    THEME.howTo.forEach((l, i) => text(l, CX, CY - big*1.1 + i*mid*1.4, mid, THEME.hintCol, 500));
    text(best ? `Best: ${best}` : 'Tap anywhere to start', CX, CY + big*0.7 + Math.max(0, THEME.howTo.length - 2)*mid*1.4, small, 'rgba(255,255,255,.7)', 500);
  } else {
    panel();
    if(players.length === 1){
      text('GAME OVER', CX, CY - big*2.2, big*1.2, '#f88');
      text(`Score ${players[0].score}`, CX, CY - big*0.9, big);
      text(newBest ? 'New best!' : `Best ${best}`, CX, CY, mid, newBest ? THEME.accent : 'rgba(255,255,255,.75)', 600);
    } else {
      const w = winner();
      text(w ? `PLAYER ${w.id} WINS` : 'DRAW', CX, CY - big*2.2, big*1.2, w ? w.col : '#fff');
      players.forEach((p, i) => text(`P${p.id} ${p.score}`, W*(i + 1)/(players.length + 1), CY - big*0.9, big, p.col));
      text(`Series ${players.map(p => series[p.id - 1]).join(' – ')}`, CX, CY, small, 'rgba(255,255,255,.75)', 600);
    }
    if(overT > 0.5) text('Tap to play again' + (MODES.length > 1 ? ', or pick a mode:' : ''), CX, CY + mid*1.6, small, 'rgba(124,204,255,.9)', 600);
  }
  emit('draw', { big, mid, small, topY });
}
// ---------- UI kit frame: only touches the DOM when something changed ----------
function setIf(k, v, f){ if(UIK.last[k] !== v){ UIK.last[k] = v; f(v); return true; } return false; }
const ICON = {
  trophy: '<svg viewBox="0 0 24 24"><path d="M6 3h12v3h3v2a5 5 0 0 1-5 5h-.4A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.4 13H8a5 5 0 0 1-5-5V6h3V3z" fill="#ffcf2e" stroke="#1b1033" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};
function countUp(el, to){                  // results score: ease-out count with a bump and a tick per step
  const dur = Math.min(1.1, 0.3 + to * 0.03), t0 = performance.now(); let shown = -1;
  (function step(now){
    const k = Math.min(1, (now - t0) / 1000 / dur), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if(v !== shown){ shown = v; el.textContent = v; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); if(v) tone(700 + Math.min(v, 40) * 12, 0.03, 'triangle', 0.05); }
    if(k < 1 && el.isConnected) requestAnimationFrame(step); else el.dispatchEvent(new Event('done'));
  })(t0);
}
function confetti(){
  if(UIK.flavor === 'zen') return;                 // calm games celebrate quietly
  const cols = ['#ffcf2e', '#ff4f7b', '#38b6ff', '#7fffb0', '#ffffff'];
  for(let i = 0; i < 36; i++){ const c = document.createElement('i'); c.className = 'confetti';
    c.style.cssText = `left:${Math.random()*100}vw;background:${cols[i % cols.length]};--x:${(Math.random()-0.5)*160}px;--r:${(Math.random()-0.5)*900}deg;--t:${1.4+Math.random()*1.2}s;animation-delay:${Math.random()*0.3}s`;
    document.body.appendChild(c); setTimeout(() => c.remove(), 3200); }
}
function uiFrame(online){
  const solo = players.length === 1, locals = players.filter(q => !q.remote);
  // HUD: just the score (one per player in multiplayer)
  const showHud = state === 'play' && !inputLock;
  setIf('hudOn', showHud, v => hudEl.hidden = !v);
  if(showHud){
    setIf('hudN', players.length + mode, () => { hudEl.innerHTML = players.map(() => `<div class="sc ol">${solo ? '' : '<i></i>'}<span></span></div>`).join('');
      [...hudEl.children].forEach((el, i) => el.style.setProperty('--c', players[i].col)); UIK.last.hud = null; });
    setIf('hud', players.map(p => p.score + (p.alive ? '' : 'x')).join('|'), () => players.forEach((p, i) => { const el = hudEl.children[i], sp = el.lastChild, v = String(p.score);
      if(sp.textContent !== v){ sp.textContent = v; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
      el.classList.toggle('out', !p.alive); }));
  }
  // Toasts: level-up punches in mid-screen; the control hint breathes at the bottom for the first seconds
  const toast = state === 'play' && levelT > 0 && level > 1 && !paused ? `Level ${level}!` : '';
  setIf('toast', toast, v => { if(v){ toastEl.textContent = v; toastEl.className = 'ol'; void toastEl.offsetWidth; toastEl.className = 'ol on'; } });
  let hint = '';
  if(state === 'play' && t < 4.5 && !paused && !inputLock)
    hint = players.filter(q => !q.remote && !q.cpu).length <= 1 || !players[1] ? esc(THEME.hint) : (W < 600 ? `<b style="--c:${players[0].col}">P1</b> bottom half · <b style="--c:${players[1].col}">P2</b> top half` : `<b style="--c:${players[0].col}">P1</b> bottom half · A &nbsp; <b style="--c:${players[1].col}">P2</b> top half · L`);
  setIf('hint', hint, v => { if(v) hintEl.innerHTML = v; hintEl.className = v ? 'ol on' : 'ol'; });
  // Screens. Packs that own the screen set inputLock and this steps aside.
  let scr = '', tap = '', play = '', over = state === 'over';
  if(inputLock) scr = '';
  else if(state === 'title'){
    scr = `<h1 class="logo ol">${esc(THEME.name)}</h1><ul class="how ol">${THEME.howTo.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` + (best ? `<div class="chip" style="--d:.2s">${ICON.trophy}Best ${best}</div>` : '');
    play = 'Play with CPU'; tap = '';
  } else if(state === 'play' && paused){ scr = '<h1 class="logo ol">Paused</h1>'; play = 'Resume'; }
  else if(over){
    if(solo) scr = `<div class="panel"><div class="rib ol">${GAME.overTitle ? GAME.overTitle() : (newBest ? 'New best!' : 'Game over')}</div>${newBest ? '<div class="rays"></div>' : ''}<div class="lbl" style="--d:.15s">Score</div><div class="big ol" data-to="${players[0].score}" style="--d:.2s">0</div><br>`
      + (newBest ? '<div class="stamp">Record!</div>' : `<div class="chip" style="--d:.35s">${ICON.trophy}Best ${best}</div>`) + '</div>';
    else { const w = winner();
      scr = `<div class="panel"><div class="rib ol">${GAME.overTitle ? GAME.overTitle() : (w ? `Player ${w.id} wins!` : 'Draw!')}</div><div class="row" style="--d:.2s">${players.map(p => `<div class="ol ${w === p ? 'win' : ''}" style="--c:${p.col}"><span>${p.score}</span><small>P${p.id}</small></div>`).join('')}</div><div class="lbl" style="--d:.3s;margin-top:10px">Series ${players.map(p => series[p.id - 1]).join(' – ')}</div></div>`; }
    play = overT > 0.5 ? 'Rematch' : '';
  }
  scrEl.dataset.s = state;
  setIf('scr', scr, v => { scrEl.hidden = !v; if(!v) return;
    const sx = document.getElementById('sx'); sx.innerHTML = v; scrEl.classList.remove('in-seq'); void scrEl.offsetWidth; scrEl.classList.add('in-seq');
    const big = sx.querySelector('.big[data-to]');
    if(big){ const to = +big.dataset.to; setTimeout(() => { if(!big.isConnected) return; countUp(big, to);
      big.addEventListener('done', () => { const st = sx.querySelector('.stamp'); if(st){ st.classList.add('in'); tone(523, 0.12, 'triangle', 0.1); tone(784, 0.25, 'triangle', 0.1, 0, 0.1); confetti(); buzz([30, 40, 30]); } }, { once: true }); }, 450); }
  });
  setIf('play', play, v => { playBtn.textContent = v; playBtn.hidden = !v; actsEl.hidden = !v && !over; if(v){ playBtn.style.animationDelay = '0s'; } });
  setIf('tap', tap, v => { document.getElementById('st').textContent = v; });
  setIf('notes', UIK.notes.join('\n'), () => { document.getElementById('sn').innerHTML = UIK.notes.map(n => `<p>${esc(n)}</p>`).join(''); });
}
