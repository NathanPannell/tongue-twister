// Runs api/room.js without Vercel or a database: a tiny stand-in for Neon's SQL endpoint that understands exactly the queries the function sends.
export function fakeNeon({ noTable = false } = {}) {
  const real = globalThis.fetch, rows = new Map(), db = { rows, queries: [], fail: '', skew: 0, age(s) { this.skew += s * 1000; }, stop() { globalThis.fetch = real; } };
  const now = () => Date.now() + db.skew, fresh = r => r && now() - r.seen < 12000, reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url, o) => {
    if (!String(url).endsWith('.example/sql')) return real(url, o);
    const { query: q, params: [room, role, id, data] } = JSON.parse(o.body); db.queries.push(q); if (db.fail) return reply(400, { message: db.fail });
    if (q.startsWith('create')) { noTable = false; return reply(200, { rows: [] }); } if (noTable) return reply(400, { code: '42P01', message: 'relation "tt_net" does not exist' });
    if (q.startsWith('delete') && q.includes('room = $1')) { for (const [k, r] of rows) if (r.room === room && r.id === role) rows.delete(k); return reply(200, { rows: [] }); }
    if (q.startsWith('delete')) { for (const [k, r] of rows) if (now() - r.seen > 120000) rows.delete(k); return reply(200, { rows: [] }); }
    const key = room + role, had = rows.get(key), other = rows.get(room + (role === 'h' ? 'g' : 'h')), host = fresh(rows.get(room + 'h')); let mine;
    if (q.includes('update tt_net set')) mine = had && had.id === id ? 1 : 0; else mine = (role === 'h' || host) && (!had || had.id === id || !fresh(had)) ? 1 : 0;
    if (mine) rows.set(key, { room, role, id, data: JSON.parse(data), seen: now() });
    return reply(200, { rows: [{ mine, host, peer: fresh(other) ? other.data : null }] });
  };
  return db;
}
export async function callRoom(handler, body, { method = 'POST', type = 'application/json' } = {}) {
  const out = { status: 0, body: null }, res = { setHeader() {}, status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; } };
  await handler({ method, headers: { 'content-type': type }, body }, res); return out;
}
