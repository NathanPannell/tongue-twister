// Boot: build the 3D world, connect the parts, run the loop. Loaded last.
W3.look({ sky: ['#7fd3ff', '#e9fbff'], ground: '#6b8f3a', accent: '#ffe066', ink: '#2a3a1a' });   // bright jungle day

// What tests and the other files read (docs/CONTRACT.md). game.js adds hud, death and result.
window.__game = {
  get state() { return state; }, get paused() { return paused; }, get mode() { return mode; }, get t() { return t; }, get players() { return players; }, get screen() { return screenNow(); },
  look, actions, start,
};

W3.go(() => { try { W3.lit(); GAME.build3d(); } catch (e) { console.error('build3d failed', e); GAME.built = false; } });
W3.ready.then(() => {
  if (!W3.ok) { broken = document.createElement('canvas').getContext('webgl2') ? 'load' : 'webgl'; return; }
  if (!GAME.built) { broken = 'load'; return; }
  setLook(store.get('col', 0)); return UI.prepare().then(() => { ready = true; });
});

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  update(dt); draw(); UI.frame(now / 1000, dt);
}
requestAnimationFrame(loop);
