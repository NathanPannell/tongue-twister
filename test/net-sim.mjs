// A pretend network for tests: two pages of one browser talk over BroadcastChannel, with delay, jitter, loss and drops.
// Add it with page.addInitScript({ path: 'test/net-sim.mjs' }) before the game loads. Change window.simNet while the test runs:
//   { latency, jitter } in ms one way · loss: 0 to 1, fast messages only · down: true cuts the wire · block: 'net' | 'blocked' makes new connections fail
//   wait: ms before a room counts as not found
(() => {
  const sim = window.simNet = { latency: 25, jitter: 10, loss: 0.05, down: false, block: '', wait: 3000 }, me = Math.random().toString(36).slice(2);
  const bc = new BroadcastChannel('tt-net-sim'), hear = new Set(), tell = m => bc.postMessage({ from: me, ...m });
  bc.onmessage = e => { for (const f of [...hear]) f(e.data); };
  let lastAt = 0;
  function link(id) {
    let open = true; const l = { kind: 'sim', onmsg: null, onclose: null };
    const on = d => { if (d.link !== id || d.from === me || !open) return; if (d.shut) { setTimeout(end, Math.max(0, lastAt - performance.now()) + sim.latency + sim.jitter); return; }
      if (sim.down || (d.fast && Math.random() < sim.loss)) return;
      let at = performance.now() + sim.latency + Math.random() * sim.jitter; if (!d.fast) at = lastAt = Math.max(at, lastAt + 0.01);     // reliable ones keep their order
      setTimeout(() => { if (open && l.onmsg) l.onmsg(d.msg); }, at - performance.now()); };
    const end = () => { if (!open) return; open = false; hear.delete(on); if (l.onclose) l.onclose(); };
    hear.add(on); l.send = (msg, fast) => { if (open && !sim.down) tell({ link: id, msg: JSON.parse(JSON.stringify(msg)), fast: !!fast }); };
    l.close = () => setTimeout(() => { if (!open) return; tell({ link: id, shut: true }); open = false; hear.delete(on); }, 20);
    l.cut = end; return l;
  }
  window.TT_NET = {
    kind: 'sim',
    host(code, cb) {
      const on = d => { if (d.code !== code || sim.down) return; if (d.ask) { tell({ yes: d.ask, code: '' }); cb.link(link(d.ask)); } if (d.claim) tell({ nope: d.claim }); if (d.nope === me) cb.taken(); };
      const no = d => { if (d.nope === me) cb.taken(); };
      hear.add(on); hear.add(no); tell({ code, claim: me }); const t = setTimeout(() => { if (sim.block) cb.fail(sim.block); else cb.ready(); }, 40);
      return { kind: 'sim', close() { clearTimeout(t); hear.delete(on); hear.delete(no); } };
    },
    join(code, cb) {
      const id = Math.random().toString(36).slice(2); let t = null;
      const on = d => { if (d.yes === id) { done(); cb.link(link(id)); } }, done = () => { hear.delete(on); clearTimeout(t); };
      hear.add(on); if (!sim.down && !sim.block) tell({ code, ask: id }); t = setTimeout(() => { done(); cb.fail(sim.block || 'none'); }, sim.wait);
      return { kind: 'sim', close: done };
    },
  };
})();
