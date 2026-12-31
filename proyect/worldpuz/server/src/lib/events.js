const db = require('../db');
const { u2n, badRequest } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { openSession, checkSession } = require('./game');
const { computeRanking } = require('./ranking');
const { notify, notifyAll, logActivity } = require('./activity');
const { tellAdmins } = require('./admin-events');
const { broadcast } = require('../ws');

// Eventos: mientras dura uno se resuelven puzzles sin límite, aparte de los diarios.
// Esos puzzles no pagan nada; al terminar cobran los puestos del 1 al 10.
//  · Gana quien más puzzles resuelve. En un empate, quien llegó antes a esa cantidad.
//  · Solo hay un evento en marcha (lo garantiza un índice único).
const PLACES = 10;
const SHOW_RESULTS_MS = 24 * 3600 * 1000; // cuánto se ven los ganadores al terminar

const now = () => new Date().toISOString();
const later = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60000).toISOString();
const prizesOf = (e) => JSON.parse(e.prizes);

// Clasificación. El id del último resultado decide los empates.
async function standings(eventId, limit = null) {
  const rows = await db.all(`
    SELECT u.id, u.username, COUNT(*) AS solved, MAX(r.id) AS last, AVG(r.duration_ms) AS avg_ms
    FROM event_results r JOIN users u ON u.id = r.user_id
    WHERE r.event_id = ? AND u.status = 'active'
    GROUP BY u.id ORDER BY solved DESC, last LIMIT ?`, [eventId, limit]);
  return rows.map((r, i) => ({ position: i + 1, userId: r.id, username: r.username, solved: r.solved, avgSeconds: Math.round(r.avg_ms / 100) / 10 }));
}

async function winnersOf(eventId) {
  const rows = await db.all(`SELECT w.*, u.username FROM event_winners w JOIN users u ON u.id = w.user_id
    WHERE w.event_id = ? ORDER BY w.position`, [eventId]);
  return rows.map(w => ({ position: w.position, userId: w.user_id, username: w.username, solved: w.solved, coins: u2n(w.coins), paid: !!w.paid_at }));
}

// Lo que ve todo el mundo: el evento en marcha, si no el próximo, si no el que acaba de terminar.
async function current() {
  if (await isDue()) await tick();
  const e = await db.get(`SELECT * FROM events
    WHERE status IN ('active', 'scheduled') OR (status = 'finished' AND ends_at > ?)
    ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
             CASE WHEN status = 'scheduled' THEN starts_at END, ends_at DESC LIMIT 1`,
  [new Date(Date.now() - SHOW_RESULTS_MS).toISOString()]);
  if (!e) return null;
  const ranking = e.status === 'finished' ? await winnersOf(e.id) : e.status === 'active' ? await standings(e.id, PLACES) : [];
  return {
    id: e.id, name: e.name, description: e.description, status: e.status,
    durationMinutes: e.duration_minutes, prizes: prizesOf(e).map(u2n),
    startsInMs: Date.parse(e.starts_at) - Date.now(), endsInMs: Date.parse(e.ends_at) - Date.now(),
    ranking: ranking.map(({ position, userId, username, solved }) => ({ position, userId, username, solved }))
  };
}

// Avisa a la web y al panel. Con muchas partidas seguidas, una vez cada dos segundos.
let timer = null;
async function publish() {
  clearTimeout(timer);
  timer = null;
  broadcast('event', await current());
  tellAdmins('events');
}
function publishSoon() {
  if (!timer) timer = setTimeout(() => publish().catch((e) => console.error('[worldpuz] evento', e)), 2000).unref();
}

// ---- Jugar ----
const activeEvent = () => db.get("SELECT * FROM events WHERE status = 'active' AND ends_at > ?", [now()]);
const over = () => badRequest('El evento ya no está en marcha', 'EVENT_OVER');

// Al azar y fijo para cada usuario y ronda. Ninguno se repite hasta hacerlos todos.
const nextPuzzle = (userId, eventId) => db.get(`SELECT p.*, c.n FROM puzzles p
  CROSS JOIN LATERAL (SELECT COUNT(*) AS n FROM event_results r WHERE r.event_id = ? AND r.user_id = ? AND r.puzzle_id = p.id) c
  WHERE p.active = 1 ORDER BY c.n, md5(? || c.n || ':' || p.id) LIMIT 1`, [eventId, userId, `${userId}:${eventId}:`]);

async function myPlace(userId, eventId) {
  const mine = (await standings(eventId)).find(r => r.userId === userId);
  return { solved: mine?.solved || 0, position: mine?.position || null };
}

async function playInfo(userId) {
  const e = await activeEvent();
  if (!e) throw over();
  const p = await nextPuzzle(userId, e.id);
  return {
    me: await myPlace(userId, e.id),
    puzzle: p ? { id: p.id, name: p.name, image: p.image_path } : null,
    piecesToDrag: 3, timeSeconds: await getNumber('puzzle_time_seconds')
  };
}

async function start(userId) {
  const e = await activeEvent();
  if (!e) throw over();
  const puzzle = await nextPuzzle(userId, e.id);
  if (!puzzle) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
  return openSession(userId, puzzle, e.id);
}

async function finish(userId, body) {
  const out = await db.tx(async () => {
    const ref = await db.get('SELECT event_id FROM game_sessions WHERE id = ? AND user_id = ?', [body.sessionId, userId]);
    if (!ref?.event_id) return { error: badRequest('Partida no encontrada', 'SESSION_NOT_FOUND') };
    // El evento se bloquea antes que el usuario: así no puede cerrarse con esta partida a medias.
    const e = await db.get('SELECT * FROM events WHERE id = ? FOR SHARE', [ref.event_id]);
    await lockUser(userId);
    const checked = await checkSession(userId, body, e.id);
    if (!checked.s) return checked;
    const { s, close, elapsedMs } = checked;
    if (e.status !== 'active' || e.ends_at <= now()) {
      await close('rejected');
      return { error: badRequest('El evento terminó antes de que acabaras este puzzle, así que no cuenta', 'EVENT_OVER') };
    }
    await close('completed');
    await db.run('INSERT INTO event_results (event_id, session_id, user_id, puzzle_id, duration_ms) VALUES (?, ?, ?, ?, ?)',
      [e.id, s.id, userId, s.puzzle_id, elapsedMs]);
    return { eventId: e.id, elapsedMs };
  });
  if (out.error) throw out.error;
  if (out.timedOut) return { timedOut: true };
  publishSoon();
  return { timedOut: false, result: { durationMs: out.elapsedMs, ...await myPlace(userId, out.eventId) } };
}

// ---- Ciclo de vida ----
const isDue = async () => !!(await db.get(`SELECT 1 AS x FROM events
  WHERE (status = 'active' AND ends_at <= ?) OR (status = 'scheduled' AND starts_at <= ?) LIMIT 1`, [now(), now()]));

// Pone en marcha un evento. Dura lo previsto contando desde ahora, aunque el servidor
// estuviera dormido a la hora programada. Devuelve null si ya no se podía.
async function activate(id) {
  const starts = now();
  const e = await db.tx(async () => {
    const e = await db.get("SELECT * FROM events WHERE id = ? AND status IN ('draft', 'scheduled') FOR UPDATE", [id]);
    if (!e) return null;
    const r = await db.run(`UPDATE events SET status = 'active', starts_at = ?, ends_at = ?
      WHERE id = ? AND NOT EXISTS (SELECT 1 FROM events WHERE status = 'active')`, [starts, later(starts, e.duration_minutes), id]);
    return r.changes ? e : null;
  }).catch((err) => { if (err.constraint === 'events_one_active') return null; throw err; });
  if (!e) return null;
  const prizes = prizesOf(e).filter(p => p > 0);
  await notifyAll(`Empezó el evento ${e.name}`, `Resuelve todos los puzzles que puedas. Hay premio para ${prizes.length === 1 ? 'el puesto 1' : `los ${prizes.length} primeros puestos`}: ${u2n(prizes[0])} CPZ para el primero.`, 'event');
  await publish();
  return e;
}

// Cierra el evento. Con pay = true reparte los premios; sin él queda cancelado.
async function close(id, pay) {
  const e = await db.tx(async () => {
    const e = await db.get("SELECT * FROM events WHERE id = ? AND status = 'active' FOR UPDATE", [id]);
    if (!e) return null;
    const end = now();
    await db.run('UPDATE events SET status = ?, ends_at = ? WHERE id = ?', [pay ? 'finished' : 'cancelled', e.ends_at < end ? e.ends_at : end, id]);
    if (pay) {
      const prizes = prizesOf(e);
      for (const r of await standings(id, PLACES)) {
        await db.run('INSERT INTO event_winners (event_id, position, user_id, solved, coins, paid_at) VALUES (?, ?, ?, ?, ?, ?)',
          [id, r.position, r.userId, r.solved, prizes[r.position - 1], prizes[r.position - 1] > 0 ? null : end]);
      }
    }
    return e;
  });
  if (!e) return null;
  if (pay) {
    await payPending();
    const won = await winnersOf(id);
    tellAdmins('events', 'Evento terminado', won.length ? `${e.name}: ganó ${won[0].username} con ${won[0].solved} puzzles` : `${e.name}: nadie resolvió puzzles`);
  }
  await publish();
  return e;
}

// Cada premio en su propia transacción y una sola vez. Si algo falla, el siguiente repaso lo paga.
async function payPending() {
  const rows = await db.all(`SELECT w.*, e.name, u.username FROM event_winners w JOIN events e ON e.id = w.event_id
    JOIN users u ON u.id = w.user_id WHERE w.paid_at IS NULL ORDER BY w.event_id, w.position`);
  let paid = 0;
  for (const w of rows) {
    try {
      const done = await db.tx(async () => {
        const r = await db.run('UPDATE event_winners SET paid_at = ? WHERE event_id = ? AND position = ? AND paid_at IS NULL', [now(), w.event_id, w.position]);
        if (!r.changes) return false;
        await credit(w.user_id, 'event_prize', w.coins, { currency: 'CPZ', refType: 'event', refId: w.event_id, description: `Puesto ${w.position} en ${w.name}` });
        return true;
      });
      if (!done) continue;
      paid++;
      await notify(w.user_id, `Quedaste en el puesto ${w.position} de ${w.name}`, `+${u2n(w.coins).toFixed(2)} CPZ por tus ${w.solved} puzzles`, 'event');
      await logActivity('event', { id: w.user_id, username: w.username }, `quedó en el puesto ${w.position} de ${w.name}`, w.coins);
    } catch (err) { console.error(`[worldpuz] premio de evento ${w.event_id}, puesto ${w.position}`, err); }
  }
  if (paid) broadcast('ranking', await computeRanking(10));
}

// Repaso periódico: cierra lo vencido, empieza lo programado y paga lo que quedara pendiente.
async function tick() {
  const ended = await db.get("SELECT id FROM events WHERE status = 'active' AND ends_at <= ?", [now()]);
  if (ended) await close(ended.id, true);
  else await payPending();
  const next = await db.get(`SELECT id FROM events WHERE status = 'scheduled' AND starts_at <= ?
    AND NOT EXISTS (SELECT 1 FROM events WHERE status = 'active') ORDER BY starts_at, id LIMIT 1`, [now()]);
  if (next) await activate(next.id);
}

module.exports = { PLACES, prizesOf, standings, winnersOf, current, playInfo, start, finish, activate, close, tick, publish, later };
