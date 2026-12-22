// Tongue Chameleons 1v1 relay: one dependency-free Vercel function on Neon's HTTP SQL endpoint.
//   POST ?op=join {id, room, name, k}            → { players: [rows in room seen in the last 8 s], now }   (st = 'wait', start cleared)
//   POST ?op=go   {id, room, start}              → sets start_at on my row (the lower id calls it once both are waiting)
//   POST ?op=pos  {id, room, st, x, y, vx, vy, s, score, lives, bugs} → { players, now }
async function sql(query, params = []) {
  const url = process.env.DATABASE_URL, host = new URL(url).hostname;
  const r = await fetch(`https://${host}/sql`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': url }, body: JSON.stringify({ query, params }) });
  if (!r.ok) throw new Error(`neon ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return (await r.json()).rows;
}
const num = v => (Number.isFinite(+v) ? +v : 0);
const SEL = `select id, name, k, st, start_at, x, y, vx, vy, s, score, lives, bugs from pl where room = $2 and updated_at > now() - interval '8 seconds' order by id`;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const op = String((req.query && req.query.op) || '');
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const id = String(b.id || '').slice(0, 24), room = String(b.room || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    if (!id || !room) return res.status(400).json({ error: 'id/room' });
    if (op === 'join') {
      const rows = await sql(`with up as (insert into pl (id, room, name, k, st, start_at, updated_at) values ($1, $2, $3, $4, 'wait', null, now())
        on conflict (id) do update set room = excluded.room, name = excluded.name, k = excluded.k,
          st = case when pl.st = 'wait' or pl.room <> excluded.room then 'wait' else pl.st end,
          start_at = case when pl.st = 'wait' and pl.room = excluded.room then pl.start_at else null end, updated_at = now()) ${SEL}`,
        [id, room, String(b.name || '').slice(0, 20), Math.max(0, Math.min(5, num(b.k) | 0))]);
      if (Math.random() < 0.05) sql("delete from pl where updated_at < now() - interval '5 minutes'").catch(() => {});
      return res.status(200).json({ players: rows, now: Date.now() });
    }
    if (op === 'go') {
      await sql(`update pl set start_at = $3, updated_at = now() where id = $1 and room = $2`, [id, room, Math.round(num(b.start))]);
      return res.status(200).json({ ok: 1, now: Date.now() });
    }
    if (op === 'pos') {
      const st = ['wait', 'play', 'win', 'out', 'done'].includes(b.st) ? b.st : 'play';
      const bugs = Array.isArray(b.bugs) ? b.bugs.slice(0, 40).map(v => num(v) | 0) : [];
      const rows = await sql(`with up as (update pl set st = $3, x = $4, y = $5, vx = $6, vy = $7, s = $8, score = $9, lives = $10, bugs = $11, updated_at = now() where id = $1 and room = $2) ${SEL}`,
        [id, room, st, num(b.x), num(b.y), num(b.vx), num(b.vy), num(b.s) | 0, num(b.score) | 0, num(b.lives) | 0, JSON.stringify(bugs)]);
      return res.status(200).json({ players: rows, now: Date.now() });
    }
    return res.status(400).json({ error: 'op' });
  } catch (e) { return res.status(500).json({ error: String(e.message || e).slice(0, 200) }); }
};
