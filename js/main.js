// ===================================================================
W3.look('clay', { override: { sky: ['#7fd3ff', '#e9fbff'], ground: '#6b8f3a', accent: '#ffe066', ink: '#2a3a1a' } });   // bright jungle day, sky above the canopy
W3.go(() => { try { W3.lit(); GAME.build3d(); } catch(e){ console.error('build3d failed', e); window.__build3dErr = String(e && e.stack || e); GAME.built = false; } });
buildModes();
// Home: exactly two buttons (the big Play = vs CPU, plus Play vs Friend). End screens: Rematch + Home.
for(const b of modesEl.querySelectorAll('button')) if(/CPU/.test(b.textContent)) b.style.display = 'none';
const homeBtn = document.createElement('button'); homeBtn.id = 'home'; homeBtn.className = playBtn.className; homeBtn.type = 'button'; homeBtn.textContent = 'Home'; homeBtn.hidden = true;
playBtn.after(homeBtn);
homeBtn.addEventListener('click', e => { e.stopPropagation(); NET.close(); asset('MUSIC', 'stop'); state = 'title'; homeBtn.hidden = true; modesEl.hidden = false; emit('home'); });
on('over', () => setTimeout(() => { if(state === 'over') homeBtn.hidden = false; }, 550));
on('start', () => { homeBtn.hidden = true; });
{ const q = new URLSearchParams(location.search), jc = (q.get('join') || q.get('room') || '').toUpperCase().replace(/[^A-Z]/g, ''); if(jc.length === 4){ history.replaceState(null, '', location.pathname + (q.get('mute') ? '?mute=1' : '')); setTimeout(() => NET.open(jc), 300); } }

let last = performance.now();
let frameDt = 1/60;
function loop(now){ frameDt = (now - last)/1000; const dt = Math.min(0.05, frameDt); last = now;
  if(slowT > 0){ slowT -= dt; if(slowT <= 0) slowK = 1; } update(dt*(slowT > 0 ? slowK : 1)); draw(); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

// Test hook for automated checks (read-only use): window.__game.state etc.
window.__game = { get state(){ return state; }, get players(){ return players; }, get t(){ return t; }, get mode(){ return mode; }, start, press, kill, shareCard, get ui(){ return UIK.flavor; }, modes: MODES.map(m => m.id) };
