// OPTIONAL relay for "Play with a Friend", used only when two phones cannot reach each other directly.
// One dependency-free Vercel function on Neon's HTTP SQL endpoint. Without DATABASE_URL it answers 503 and the game carries on peer to peer.
// Each room has two mailboxes (host and guest). A phone posts its own mailbox and gets the other one back; js/net.js handles ordering and resends.
//   POST {op:'open',  room, id, data}        host claims a room        → {mine, peer, now}   mine false: the code is taken
//   POST {op:'join',  room, id, data}        guest claims its seat     → {mine, host, peer, now}   mine false: no such room (host false) or it is full
//   POST {op:'sync',  room, id, role, data}  update my box, read theirs → {mine, peer, now}   mine false: my seat expired
//   POST {op:'leave', room, id}              give my seat back         → {ok}
// A seat not heard from for 12 seconds is free again; rows are deleted after 2 minutes.
const MAX = 8000, ROOMS = 4000, LIVE = `interval '12 seconds'`;
const TABLE = `create unlogged table if not exists tt_net (
  room text not null,
  role text not null,
  id text not null,
  data jsonb not null,
  seen timestamptz not null default now(),
  primary key (room, role)
)`;
const SEAT = `on conflict (room, role) do update set id = excluded.id, data = excluded.data, seen = now()
  where t.id = excluded.id or t.seen < now() - ${LIVE} returning 1`;
const HOST = `exists (select 1 from tt_net where room = $1 and role = 'h' and seen > now() - ${LIVE})`;
const READ = `select (select count(*)::int from up) as mine, ${HOST} as host, o.data as peer
  from (select 1) one left join tt_net o on o.room = $1 and o.role <> $2 and o.seen > now() - ${LIVE}`;
const SQL = {
  open: `with up as (insert into tt_net as t (room, role, id, data, seen) select $1, $2, $3, $4::jsonb, now() where (select count(*) from tt_net) < ${ROOMS} ${SEAT}) ${READ}`,
  join: `with up as (insert into tt_net as t (room, role, id, data, seen) select $1, $2, $3, $4::jsonb, now() where ${HOST} ${SEAT}) ${READ}`,
  sync: `with up as (update tt_net set data = $4::jsonb, seen = now() where room = $1 and role = $2 and id = $3 returning 1) ${READ}`,
};

async function query(url, text, params = []) {
  const r = await fetch(`https://${new URL(url).hostname}/sql`, { method: 'POST', signal: AbortSignal.timeout(4000),
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': url }, body: JSON.stringify({ query: text, params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`database ${r.status}`), { code: j.code });
  return j.rows || [];
}
async function run(url, text, params) {
  try { return await query(url, text, params); }
  catch (e) { if (e.code !== '42P01') throw e; }            // first use of this database: the table is not there yet
  await query(url, TABLE);
  return query(url, text, params);
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

module.exports = async (req, res) => {
  const send = (status, body) => res.status(status).json(body);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { error: 'method' }); }
  const url = process.env.DATABASE_URL;
  if (!url) return send(503, { error: 'no_relay' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'type' });
  if (+req.headers['content-length'] > MAX) return send(413, { error: 'size' });
  let b; try { b = req.body; if (typeof b === 'string') b = JSON.parse(b); } catch { return send(400, { error: 'json' }); }   // reading req.body can throw too
  if (!isObj(b)) return send(400, { error: 'json' });
  const { op, room, id } = b, role = op === 'open' ? 'h' : op === 'join' ? 'g' : b.role;
  if (typeof room !== 'string' || !/^[A-Z]{4}$/.test(room)) return send(400, { error: 'room' });
  if (typeof id !== 'string' || !/^[a-z0-9]{8,24}$/.test(id)) return send(400, { error: 'id' });
  if (!['open', 'join', 'sync', 'leave'].includes(op)) return send(400, { error: 'op' });
  try {
    if (op === 'leave') { await run(url, 'delete from tt_net where room = $1 and id = $2', [room, id]); return send(200, { ok: true }); }
    if (role !== 'h' && role !== 'g') return send(400, { error: 'role' });
    if (!isObj(b.data)) return send(400, { error: 'data' });
    const data = JSON.stringify(b.data);
    if (data.length > MAX) return send(413, { error: 'size' });
    if (op === 'open') await run(url, `delete from tt_net where seen < now() - interval '2 minutes'`);
    const [row = {}] = await run(url, SQL[op], [room, role, id, data]);
    return send(200, { mine: !!row.mine, host: !!row.host, peer: isObj(row.peer) ? row.peer : null, now: Date.now() });
  } catch (e) {
    console.error('relay', e.name, e.message);              // stays in the server log; callers get no details
    return send(502, { error: 'relay' });
  }
};
module.exports.TABLE = TABLE;
