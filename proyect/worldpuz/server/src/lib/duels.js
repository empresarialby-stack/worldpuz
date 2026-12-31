const db = require('../db');
const { photoUrl, badRequest } = require('./util');
const { lockUser } = require('./ledger');
const { openSession, checkSession } = require('./game');
const { sendToUser } = require('../ws');

// Batallas 1 contra 1 de los eventos 'duel'.
//  · Quien quiere jugar entra en la cola y su página pregunta cada pocos segundos. Solo se
//    empareja a quien ha preguntado hace nada: los dos están de verdad dentro de la página.
//  · Los dos resuelven los mismos puzzles, en el mismo orden, hasta que acaba el tiempo.
//  · Gana quien resuelve más. Con los mismos, quien llegó antes a esa cantidad. Si nadie
//    resuelve ninguno, no gana nadie.
//  · Clasificación del evento: batallas ganadas y, en un empate, puzzles resueltos en ellas.
const PLACES = 3;
const SEARCH_MS = 30000;  // cuánto se busca antes de decir que no hay nadie
const SEEN_MS = 8000;     // sin noticias durante este tiempo, ya no está en la página
const COUNTDOWN_MS = 4000;
const GRACE_MS = 1500;    // deja llegar el puzzle que se acaba justo al final

const iso = (ms = Date.now()) => new Date(ms).toISOString();
let changed = () => {};
const onChange = (fn) => { changed = fn; };
const tell = (d) => [d.a_id, d.b_id].forEach(id => sendToUser(id, 'changed', { topic: 'duel' }));

const activeEvent = () => db.get("SELECT * FROM events WHERE status = 'active' AND kind = 'duel' AND ends_at > ?", [iso()]);
const over = () => badRequest('El evento ya no está en marcha', 'EVENT_OVER');
const fits = (e) => Date.parse(e.ends_at) - Date.now() > e.battle_seconds * 1000 + COUNTDOWN_MS + GRACE_MS;
const openDuel = (userId) => db.get("SELECT * FROM duels WHERE status = 'active' AND (a_id = ? OR b_id = ?) ORDER BY id DESC LIMIT 1", [userId, userId]);

async function standings(eventId, limit = null) {
  const rows = await db.all(`
    SELECT u.id, u.username, u.photo_version, COUNT(*) AS battles, SUM(d.solved) AS solved,
           COUNT(*) FILTER (WHERE d.winner_id = u.id) AS wins, MAX(d.ends_at) FILTER (WHERE d.winner_id = u.id) AS last
    FROM (SELECT a_id AS user_id, a_solved AS solved, winner_id, ends_at FROM duels WHERE event_id = ? AND status = 'finished'
          UNION ALL SELECT b_id, b_solved, winner_id, ends_at FROM duels WHERE event_id = ? AND status = 'finished') d
    JOIN users u ON u.id = d.user_id AND u.status = 'active'
    GROUP BY u.id ORDER BY wins DESC, solved DESC, last, u.id LIMIT ?`, [eventId, eventId, limit]);
  return rows.map((r, i) => ({ position: i + 1, userId: r.id, username: r.username, photo: photoUrl(r.id, r.photo_version), wins: r.wins, battles: r.battles, solved: Number(r.solved) }));
}

// ---- Buscar rival ----
const queue = new Map(); // userId -> { since, seen, pairing }
const leave = (userId) => { if (!queue.get(userId)?.pairing) queue.delete(userId); };
const here = (q) => Date.now() - q.seen < SEEN_MS && Date.now() - q.since < SEARCH_MS;

async function search(userId) {
  const e = await activeEvent();
  if (!e) throw over();
  if (!await db.get('SELECT 1 AS x FROM puzzles WHERE active = 1 LIMIT 1')) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
  if (!await openDuel(userId)) {
    if (!fits(e)) throw badRequest('El evento está a punto de terminar y ya no da tiempo a otra batalla', 'TOO_LATE');
    if (!queue.get(userId)?.pairing) queue.set(userId, { since: Date.now(), seen: Date.now(), pairing: false });
    await pair(userId, e);
  }
  return state(userId);
}

// Empareja con quien menos veces se ha enfrentado y, entre ellos, con quien más lleva esperando.
async function pair(userId, e) {
  const me = queue.get(userId);
  const free = () => [...queue].filter(([id, q]) => id !== userId && !q.pairing && here(q)).map(([id]) => id);
  if (!me || me.pairing || !free().length) return;
  const met = new Map((await db.all(`SELECT CASE WHEN a_id = ? THEN b_id ELSE a_id END AS id, COUNT(*) AS c FROM duels
    WHERE event_id = ? AND (a_id = ? OR b_id = ?) GROUP BY 1`, [userId, e.id, userId, userId])).map(r => [r.id, r.c]));
  // Desde aquí hasta marcar a los dos no hay esperas: nadie puede quedar en dos parejas.
  if (queue.get(userId) !== me || me.pairing) return;
  const rival = free().sort((x, y) => (met.get(x) || 0) - (met.get(y) || 0) || queue.get(x).since - queue.get(y).since)[0];
  if (!rival) return;
  const other = queue.get(rival);
  me.pairing = other.pairing = true;
  try {
    const starts = Date.now() + COUNTDOWN_MS;
    const d = await db.tx(async () => {
      const event = await db.get("SELECT status FROM events WHERE id = ? FOR SHARE", [e.id]);
      if (event.status !== 'active') return null;
      const [a, b] = [userId, rival].sort((x, y) => x - y);
      for (const id of [a, b]) if ((await lockUser(id)).status !== 'active' || await openDuel(id)) return null;
      const r = await db.run('INSERT INTO duels (event_id, a_id, b_id, starts_at, ends_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
        [e.id, a, b, iso(starts), iso(starts + e.battle_seconds * 1000)]);
      return { id: r.lastInsertRowid, a_id: a, b_id: b };
    });
    queue.delete(userId);
    queue.delete(rival);
    if (d) { tell(d); watch(d.id, starts + e.battle_seconds * 1000); }
  } catch (err) {
    me.pairing = other.pairing = false;
    throw err;
  }
}

// ---- Jugar ----
async function state(userId, id = null) {
  let d = await openDuel(userId);
  if (d && Date.parse(d.ends_at) + GRACE_MS <= Date.now()) { await settle(d.id); id = d.id; d = null; }
  if (!d && id) d = await db.get('SELECT * FROM duels WHERE id = ? AND (a_id = ? OR b_id = ?)', [id, userId, userId]);
  if (d) return { state: d.status === 'active' ? 'battle' : 'result', duel: await view(d, userId) };
  const q = queue.get(userId);
  if (!q) return { state: 'idle' };
  if (q.pairing) return { state: 'searching' };
  if (Date.now() - q.since >= SEARCH_MS) { queue.delete(userId); return { state: 'none' }; }
  q.seen = Date.now();
  const e = await activeEvent();
  if (!e || !fits(e)) { queue.delete(userId); return { state: 'idle' }; }
  await pair(userId, e);
  return queue.has(userId) ? { state: 'searching', leftMs: SEARCH_MS - (Date.now() - q.since) } : state(userId);
}

async function view(d, userId) {
  const side = async (k) => {
    const u = await db.get('SELECT id, username, photo_version FROM users WHERE id = ?', [d[`${k}_id`]]);
    return { userId: u.id, username: u.username, photo: photoUrl(u.id, u.photo_version), solved: d[`${k}_solved`] };
  };
  const [mine, theirs] = d.a_id === userId ? ['a', 'b'] : ['b', 'a'];
  return {
    id: d.id, status: d.status, startsInMs: Date.parse(d.starts_at) - Date.now(), endsInMs: Date.parse(d.ends_at) - Date.now(),
    seconds: Math.round((Date.parse(d.ends_at) - Date.parse(d.starts_at)) / 1000),
    me: await side(mine), rival: await side(theirs), winner: d.status !== 'finished' || !d.winner_id ? null : d.winner_id === userId ? 'me' : 'rival'
  };
}

// El puzzle número n de una batalla es el mismo para los dos.
const nthPuzzle = async (d, n) => {
  const { c } = await db.get('SELECT COUNT(*) AS c FROM puzzles WHERE active = 1');
  return db.get('SELECT * FROM puzzles WHERE active = 1 ORDER BY md5(? || id::text) LIMIT 1 OFFSET ?', [`${d.id}:${Math.floor(n / Math.max(1, c))}:`, n % Math.max(1, c)]);
};

async function nextSession(d, userId, solved) {
  const puzzle = await nthPuzzle(d, solved);
  if (!puzzle) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
  return openSession(userId, puzzle, d.event_id, d);
}

async function play(userId) {
  const d = await openDuel(userId);
  if (!d || d.ends_at <= iso()) throw badRequest('La batalla ya terminó', 'DUEL_OVER');
  if (Date.parse(d.starts_at) - Date.now() > 300) throw badRequest('La batalla todavía no empezó', 'DUEL_WAIT');
  return nextSession(d, userId, d.a_id === userId ? d.a_solved : d.b_solved);
}

async function finish(userId, body) {
  const out = await db.tx(async () => {
    const ref = await db.get('SELECT event_id, duel_id FROM game_sessions WHERE id = ? AND user_id = ?', [body.sessionId, userId]);
    if (!ref?.duel_id) return { error: badRequest('Partida no encontrada', 'SESSION_NOT_FOUND') };
    // Mismo orden que el cierre del evento (evento, batalla, usuario): así no se bloquean entre sí.
    await db.get('SELECT id FROM events WHERE id = ? FOR SHARE', [ref.event_id]);
    const d = await db.get('SELECT * FROM duels WHERE id = ? FOR UPDATE', [ref.duel_id]);
    await lockUser(userId);
    const checked = await checkSession(userId, body, d.event_id);
    if (checked.timedOut) return { error: badRequest('La batalla ya terminó', 'DUEL_OVER') };
    if (!checked.s) return checked;
    const { s, close, elapsedMs } = checked;
    if (d.status !== 'active' || Date.parse(d.ends_at) + GRACE_MS <= Date.now()) {
      await close('rejected');
      return { error: badRequest('La batalla ya terminó', 'DUEL_OVER') };
    }
    await close('completed');
    await db.run('INSERT INTO event_results (event_id, session_id, user_id, puzzle_id, duration_ms) VALUES (?, ?, ?, ?, ?)',
      [d.event_id, s.id, userId, s.puzzle_id, elapsedMs]);
    const k = d.a_id === userId ? 'a' : 'b';
    d[`${k}_solved`] += 1;
    await db.run(`UPDATE duels SET ${k}_solved = ${k}_solved + 1, ${k}_last = ? WHERE id = ?`, [iso(), d.id]);
    return { d, solved: d[`${k}_solved`] };
  });
  if (out.error) throw out.error;
  tell(out.d);
  const more = out.d.ends_at > iso(Date.now() + 1000);
  return { solved: out.solved, session: more ? await nextSession(out.d, userId, out.solved) : null };
}

// ---- Terminar ----
const timers = new Map();
function watch(id, endsMs) {
  timers.set(id, setTimeout(() => {
    timers.delete(id);
    settle(id).catch((e) => console.error('[worldpuz] batalla', id, e.message)); // el repaso la recoge
  }, endsMs + GRACE_MS - Date.now()).unref());
}

async function settle(id) {
  const d = await db.tx(async () => {
    const d = await db.get("SELECT * FROM duels WHERE id = ? AND status = 'active' FOR UPDATE", [id]);
    if (!d || Date.parse(d.ends_at) + GRACE_MS > Date.now() + 50) return null;
    const winner = d.a_solved !== d.b_solved ? (d.a_solved > d.b_solved ? d.a_id : d.b_id)
      : !d.a_solved ? null : d.a_last <= d.b_last ? d.a_id : d.b_id;
    await db.run("UPDATE duels SET status = 'finished', winner_id = ? WHERE id = ?", [winner, id]);
    return d;
  });
  if (!d) return;
  tell(d);
  changed();
}

// Por si el servidor se reinició a mitad de una batalla.
async function settleDue() {
  for (const d of await db.all("SELECT id FROM duels WHERE status = 'active' AND ends_at <= ?", [iso(Date.now() - GRACE_MS)])) await settle(d.id);
}

// Al cerrar el evento, las batallas a medias no cuentan. Dentro de la transacción del cierre.
// Una que ya había acabado se decide antes, para no perderla.
async function cancelOpen(eventId, end) {
  await db.run(`UPDATE duels SET status = 'finished', winner_id = CASE
      WHEN a_solved > b_solved THEN a_id WHEN b_solved > a_solved THEN b_id
      WHEN a_solved = 0 THEN NULL WHEN a_last <= b_last THEN a_id ELSE b_id END
    WHERE event_id = ? AND status = 'active' AND ends_at <= ?`, [eventId, end]);
  await db.run("UPDATE duels SET status = 'cancelled' WHERE event_id = ? AND status = 'active'", [eventId]);
}

async function closed(eventId) {
  queue.clear();
  for (const d of await db.all('SELECT a_id, b_id FROM duels WHERE event_id = ? AND ends_at > ?', [eventId, iso(Date.now() - 120000)])) tell(d);
}

module.exports = { PLACES, onChange, standings, search, leave, state, play, finish, settleDue, cancelOpen, closed };
