// Netcode logic without a browser: codes, links, QR, clock, snapshots, result agreement, and the optional relay function with its database stubbed.
import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm';
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { fakeNeon, callRoom } from './relay-stub.mjs';
const file = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not within ${e} of ${b}`);

function load(extra = {}) {                                 // js/net.js in a bare sandbox: just enough page to start
  const requests = [], box = { console, URL, URLSearchParams, crypto, performance, setTimeout, clearTimeout, setInterval, clearInterval, Event, TextEncoder,
    location: { href: 'https://play.example/', search: '', pathname: '/' }, addEventListener() {}, fetch: (...a) => { requests.push(a); return Promise.reject(new Error('offline')); },
    document: { currentScript: { src: 'https://play.example/js/net.js' }, head: { appendChild() {} }, createElement: () => ({}), addEventListener() {}, hidden: false },
    GAME: { finish() {} }, on() {}, state: 'title', ...extra };
  box.window = box; vm.createContext(box); vm.runInContext(file('vendor/qrcode.min.js') + ';' + file('js/net.js') + ';this.NET = NET;', box); return { NET: box.NET, x: box.NET.x, box, requests };
}
const { x, requests } = load();

test('loading the page starts no requests', () => assert.equal(requests.length, 0));
test('room codes: four letters, none that look alike', () => {
  for (let i = 0; i < 400; i++) assert.match(x.code(), /^[BCDFGHJKMNPRSTWXYZ]{4}$/);
  assert.equal(x.cleanCode(' bc-df '), 'BCDF'); assert.equal(x.cleanCode('https://a.b/games/tt/?mute=1&join=wxyz#q'), 'WXYZ'); assert.equal(x.cleanCode(null), ''); assert.equal(x.cleanCode('<b>1'), 'B');
});
test('links keep the folder and drop the query and hash', () => {
  assert.equal(x.linkFor('BCDF', 'https://a.b/games/tongue-twister/?mute=1&join=ZZZZ#top'), 'https://a.b/games/tongue-twister/?join=BCDF');
  assert.equal(x.linkFor('BCDF', 'https://a.b/tt/index.html?x=1'), 'https://a.b/tt/index.html?join=BCDF'); assert.equal(x.linkFor('BCDF', 'https://a.b/'), 'https://a.b/?join=BCDF'); assert.equal(x.linkFor('BCDF', ''), '');
});
test('colours always differ, and the guest is the one who shifts', () => {
  const p = (...a) => [...x.pair(...a)]; assert.deepEqual(p(undefined, undefined), [0, 1]); assert.deepEqual(p(3, 3), [3, 4]); assert.deepEqual(p(5, 5), [5, 0]); assert.deepEqual(p(2, 4), [2, 4]); assert.deepEqual(p(1, undefined), [1, 0]); assert.deepEqual(p('<x>', 99), [0, 1]);
});
test('the QR code decodes back to the link', () => {
  for (const url of ['https://a.b/?join=BCDF', 'https://vibersleague.example/games/tongue-twister/?join=WXYZ']) {
    const { n, d } = x.qrPath(url), m = Array.from({ length: n }, () => new Uint8Array(n));
    for (const [, a, b, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < +w; i++) m[+b][+a + i] = 1;
    assert.equal(decodeQr(m), url);
  }
});
test('clock: the quickest round trip wins, old samples fade, and a reset starts over', () => {
  const c = new x.Clock(); assert.equal(c.ready, false);
  for (let i = 0; i < 12; i++) { const up = 20 + (i % 4) * 30, down = 20 + (i % 3) * 25, t0 = i * 200; c.add(t0, t0 + up + 5000, t0 + up + down); }
  near(c.off, 5000, 1, 'offset'); near(c.rtt, 40, 1); c.reset(); assert.ok(c.ready, 'still usable until fresh news'); c.add(5000, 5000 + 30 + 900, 5060); near(c.off, 900, 1); c.add(1, NaN, 2); near(c.off, 900, 1);
});

const G = 62, arc = ms => { const s = ms / 1000; return { x: 10 + 8 * s, y: 100 + 45 * s - G * s * s / 2, vx: 8, vy: 45 - G * s }; };
function play({ latency = 30, jitter = 0, loss = 0, seed = 1 }) {         // a sling sent at 20 Hz over a bad line, drawn at 60 Hz: worst error against the truth
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, T = new x.Track(), wire = [], seen = [];
  for (let n = 1; n <= 24; n++) { const c = n * 50; if (rnd() >= loss) wire.push({ at: c + latency + rnd() * jitter, s: { n, c, p: 'air', f: 0, a: 0, ...arc(c) } }); }
  wire.sort((a, b) => a.at - b.at); let worst = 0, step = 0, prev = null;
  for (let t = 60; t < 1250; t += 1000 / 60) { while (wire.length && wire[0].at <= t) T.push(wire.shift().s, t); const at = t - T.tune(1 / 60), q = T.at(at, s => seen.push(s.n)); if (!q || at < 150) continue; const e = arc(at); worst = Math.max(worst, Math.hypot(q.x - e.x, q.y - e.y)); if (prev) step = Math.max(step, Math.hypot(q.x - prev.x, q.y - prev.y)); prev = q; }
  return { worst, step, seen, delay: T.delay };
}
test('snapshots: smooth and accurate on a good line, a late one and a lossy one', () => {
  const good = play({}); assert.ok(good.worst < 0.05, 'good ' + good.worst); near(good.delay, 100, 1);
  const bad = play({ latency: 90, jitter: 60, loss: 0.15, seed: 7 }); assert.ok(bad.worst < 1.5, 'bad ' + bad.worst); assert.ok(bad.step < 2.5, 'jump ' + bad.step); assert.ok(bad.delay < 260);
  assert.deepEqual(bad.seen, [...bad.seen].sort((a, b) => a - b), 'events in order'); assert.equal(new Set(bad.seen).size, bad.seen.length, 'each event once');
});
test('snapshots: with no news it carries on briefly, stops at the branch, then holds', () => {
  const T = new x.Track(); for (let n = 1; n < 5; n++) T.push({ n, c: n * 50, p: 'air', a: 0, f: 0, ...arc(n * 50) }, n * 50 + 20);
  near(T.at(300).y, arc(300).y, 0.3, 'follows the arc'); assert.equal(T.at(300).ahead, true); assert.equal(T.at(5000).y, T.at(450).y, 'holds after a quarter second');
  const R = new x.Track(); R.push({ n: 1, c: 0, p: 'yank', a: [0, 10], f: 0, x: 0, y: 0, vx: 0, vy: 90 }, 0); near(R.at(240).y, 11.2, 0.01, 'stops at the branch');
  const S = new x.Track(); S.push({ n: 1, c: 0, p: '', a: 0, f: 0, x: 3, y: 4, vx: 9, vy: 9 }, 0); assert.equal(S.at(200).x, 3, 'sitting stays put'); assert.equal(new x.Track().at(0), null);
});

const Room = createRequire(import.meta.url)('../api/room.js');
test('relay: refuses bad requests and never says why it failed', async t => {
  const db = fakeNeon(), post = (b, o) => callRoom(Room, b, o), ok = { op: 'open', room: 'BCDF', id: 'host00000001', data: { n: 'a' } }; t.after(() => db.stop());
  delete process.env.DATABASE_URL; assert.deepEqual(await post(ok), { status: 503, body: { error: 'no_relay' } });
  process.env.DATABASE_URL = 'postgres://user:hunter2@db.example/x';
  assert.equal((await post(ok, { method: 'GET' })).status, 405); assert.equal((await post(ok, { type: 'text/plain' })).status, 415); assert.equal((await post('{nope')).status, 400); assert.equal((await post([1])).status, 400);
  for (const bad of [{ room: 'BC' }, { room: 'bcdf' }, { room: ['BCDF'] }, { room: "B'--" }, { id: 'x' }, { id: 'a'.repeat(40) }, { id: 5 }, { op: 'drop' }, { op: '__proto__' }, { data: 'text' }, { data: null }, { op: 'sync', role: 'x' }]) assert.equal((await post({ ...ok, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await post({ ...ok, data: { n: 'x'.repeat(9000) } })).status, 413); assert.equal(db.queries.length, 0, 'nothing bad reached the database');
  db.fail = 'password authentication failed for user "hunter2"'; const log = console.error; console.error = () => {}; const r = await post(ok); console.error = log; assert.deepEqual(r, { status: 502, body: { error: 'relay' } });
});
test('relay: rooms, seats, expiry, and a table made on first use', async t => {
  process.env.DATABASE_URL = 'postgres://user:pw@db.example/x'; const db = fakeNeon({ noTable: true }), post = async b => (await callRoom(Room, b)).body; t.after(() => { db.stop(); delete process.env.DATABASE_URL; });
  const host = { op: 'open', room: 'BCDF', id: 'host00000001', data: { n: 'h' } }, guest = { op: 'join', room: 'BCDF', id: 'guest0000001', data: { n: 'g' } };
  assert.equal((await post(guest)).host, false, 'no such room'); assert.equal((await post(host)).mine, true); assert.ok(db.queries.some(q => q.startsWith('create unlogged table')));
  assert.equal((await post({ ...host, id: 'other0000001' })).mine, false, 'code taken'); const j = await post(guest); assert.equal(j.mine, true); assert.deepEqual(j.peer, { n: 'h' });
  const third = await post({ ...guest, id: 'third0000001' }); assert.equal(third.mine, false); assert.equal(third.host, true, 'full');
  assert.deepEqual((await post({ ...host, op: 'sync', role: 'h', data: { n: 'h2' } })).peer, { n: 'g' }); db.age(13); assert.equal((await post({ ...host, op: 'sync', role: 'h' })).peer, null, 'a silent guest is gone');
  await post({ op: 'leave', room: 'BCDF', id: host.id }); assert.equal(db.rows.size, 1); db.age(130); await post({ ...host, room: 'GHJK' }); assert.deepEqual([...db.rows.keys()], ['GHJKh'], 'old rows deleted');
  assert.equal(file('api/room.sql').replace(/^--.*\n/gm, '').trim(), Room.TABLE + ';', 'room.sql matches the function');
});

// A small QR reader (versions 1 to 10, level M, bytes, no error correction): enough to prove the drawn squares say what they should.
function decodeQr(m) {
  const n = m.length, ver = (n - 17) / 4, fmt = [0, 1, 2, 3, 4, 5, 7, 8].map(i => m[8][i]).concat([7, 5, 4, 3, 2, 1, 0].map(i => m[i][8])).reduce((a, b) => a << 1 | b, 0) ^ 0x5412, mask = fmt >> 10 & 7; assert.equal(fmt >> 13, 0, 'level M');
  const al = ver === 1 ? [] : [[18], [22], [26], [30], [34], [22, 38], [24, 42], [26, 46], [28, 50]][ver - 2].concat(), pos = [6, ...al], fixed = (y, z) => (y < 9 && z < 9) || (y < 9 && z >= n - 8) || (y >= n - 8 && z < 9) || y === 6 || z === 6 || (ver > 6 && ((y < 6 && z >= n - 11) || (z < 6 && y >= n - 11)))
    || (ver > 1 && pos.some(a => pos.some(b => Math.abs(a - y) < 3 && Math.abs(b - z) < 3 && !(a === 6 && b === 6) && !(a === 6 && b === pos.at(-1)) && !(b === 6 && a === pos.at(-1)))));
  const M = [(y, z) => (y + z) % 2, y => y % 2, (y, z) => z % 3, (y, z) => (y + z) % 3, (y, z) => ((y >> 1) + (z / 3 | 0)) % 2, (y, z) => (y * z) % 2 + (y * z) % 3, (y, z) => ((y * z) % 2 + (y * z) % 3) % 2, (y, z) => ((y + z) % 2 + (y * z) % 3) % 2][mask], bits = []; let up = true;
  for (let z = n - 1; z > 0; z -= 2) { if (z === 6) z--; for (let i = 0; i < n; i++) { const y = up ? n - 1 - i : i; for (const c of [z, z - 1]) if (!fixed(y, c)) bits.push(m[y][c] ^ (M(y, c) === 0 ? 1 : 0)); } up = !up; }
  const words = []; for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  const blocks = [[16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37], [43, 43, 43, 43, 44]][ver - 1], out = blocks.map(() => []); let w = 0;
  for (let i = 0; i < Math.max(...blocks); i++) blocks.forEach((len, b) => { if (i < len) out[b].push(words[w++]); });
  const data = out.flat().map(v => v.toString(2).padStart(8, '0')).join(''), lb = ver < 10 ? 8 : 16, len = parseInt(data.slice(4, 4 + lb), 2); assert.equal(data.slice(0, 4), '0100', 'byte mode');
  return Buffer.from(Array.from({ length: len }, (_, i) => parseInt(data.slice(4 + lb + i * 8, 12 + lb + i * 8), 2))).toString();
}

test('nothing a stranger sends can leave the range of a real climb', () => {
  const bad = [NaN, Infinity, -1.7e308, 1.7e308, 'air', null, undefined, {}, [], '<img src=x>'];
  for (const v of bad) for (const k of ['n', 'c', 'g', 'w', 'x', 'y', 'vx', 'vy', 'p', 'a', 'd', 'i', 'f']) {
    const s = x.clean({ n: 1, c: 1, g: 1, w: 1, x: 1, y: 1, vx: 1, vy: 1, p: 'air', a: [1, 1], d: 1, i: 1, f: 1, [k]: v });
    for (const q of ['n', 'c', 'x', 'y', 'vx', 'vy', 'd', 'i', 'f']) assert.ok(Number.isFinite(s[q]) && Math.abs(s[q]) <= 1e12, `${q} is ${s[q]} for ${k}=${v}`);
    assert.ok(Math.abs(s.x) <= 80 && Math.abs(s.y) <= 1200 && (s.g === null || s.g <= 80) && (s.w === null || s.w <= 1200));
  }
  assert.equal(x.clean({ p: 'constructor' }).p, ''); assert.equal(x.runTime(-5), 10); assert.equal(x.runTime(1e9), 80); assert.equal(x.runTime(NaN), null);
  const t = new x.Track(); for (const [n, y] of [[1, 1.7e308], [2, -1.7e308], [3, 40]]) t.push(x.clean({ n, c: n * 50, x: 0, y, vx: 1.7e308, vy: -1.7e308, p: 'air' }), n * 50);
  for (let c = 0; c < 600; c += 20) { const q = t.at(c); assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y), 'at ' + c); }
});
