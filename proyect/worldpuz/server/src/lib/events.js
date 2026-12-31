const db = require('../db');
const { n2u, u2n, photoUrl, badRequest } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { openSession, checkSession } = require('./game');
const { publishRankings } = require('./ranking');
const duels = require('./duels');
const { notify, notifyAll, logActivity } = require('./activity');
const { tellAdmins } = require('./admin-events');
const { broadcast } = require('../ws');

// Eventos: mientras dura uno se resuelven puzzles sin límite, aparte de los diarios.
// Hay tres tipos:
//  · 'race': los puzzles no pagan nada; al terminar cobran los puestos del 1 al 10.
//  · 'pool': una bolsa de puzzles para todos. Cada uno resuelto vale POOL_REWARD CPZ, que
//    se abona al terminar: cuando se acaba la bolsa o el tiempo, lo que llegue antes.
//  · 'duel': batallas 1 contra 1 (lib/duels.js). Cobran los tres que más ganan.
//  · Gana quien más puzzles resuelve. En un empate, quien llegó antes a esa cantidad.
//  · Solo hay un evento en marcha (lo garantiza un índice único).
const PLACES = 10;
const POOL_REWARD = 1; // CPZ por puzzle
const SHOW_RESULTS_MS = 24 * 3600 * 1000; // cuánto se ven los ganadores al terminar

const now = () => new Date().toISOString();
const later = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60000).toISOString();
const prizesOf = (e) => JSON.parse(e.prizes);
const isPool = (e) => e.kind === 'pool';
const isDuel = (e) => e.kind === 'duel';
const placesOf = (e) => (isPool(e) ? null : isDuel(e) ? duels.PLACES : PLACES);
const solvedIn = async (id) => Number((await db.get('SELECT COUNT(*) AS c FROM event_results WHERE event_id = ?', [id])).c);
const battles = (n) => `${n} ${n === 1 ? 'batalla ganada' : 'batallas ganadas'}`;
const plural = (n) => `${n} ${n === 1 ? 'puzzle' : 'puzzles'}`;

// Clasificación. El id del último resultado decide los empates.
async function standings(eventId, limit = null) {
  const e = await db.get('SELECT kind FROM events WHERE id = ?', [eventId]);
  if (e && isDuel(e)) return duels.standings(eventId, limit);
  const rows = await db.all(`
    SELECT u.id, u.username, u.photo_version, COUNT(*) AS solved, MAX(r.id) AS last, AVG(r.duration_ms) AS avg_ms
    FROM event_results r JOIN users u ON u.id = r.user_id
    WHERE r.event_id = ? AND u.status = 'active'
    GROUP BY u.id ORDER BY solved DESC, last LIMIT ?`, [eventId, limit]);
  return rows.map((r, i) => ({ position: i + 1, userId: r.id, username: r.username, photo: photoUrl(r.id, r.photo_version), solved: r.solved, avgSeconds: Math.round(r.avg_ms / 100) / 10 }));
}

async function winnersOf(eventId) {
  const rows = await db.all(`SELECT w.*, u.username, u.photo_version FROM event_winners w JOIN users u ON u.id = w.user_id
    WHERE w.event_id = ? ORDER BY w.position`, [eventId]);
  return rows.map(w => ({ position: w.position, userId: w.user_id, username: w.username, photo: photoUrl(w.user_id, w.photo_version), solved: w.solved, wins: w.wins, coins: u2n(w.coins), paid: !!w.paid_at }));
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
  const ranking = e.status === 'finished' ? (await winnersOf(e.id)).slice(0, PLACES) : e.status === 'active' ? await standings(e.id, PLACES) : [];
  return {
    id: e.id, kind: e.kind, name: e.name, description: e.description, status: e.status,
    pool: isPool(e) ? { size: e.pool_size, left: Math.max(0, e.pool_size - await solvedIn(e.id)), reward: POOL_REWARD } : null,
    battleSeconds: e.battle_seconds, durationMinutes: e.duration_minutes, prizes: prizesOf(e).map(u2n),
    startsInMs: Date.parse(e.starts_at) - Date.now(), endsInMs: Date.parse(e.ends_at) - Date.now(),
    ranking: ranking.map(({ position, userId, username, photo, solved, wins }) => ({ position, userId, username, photo, solved, wins }))
  };
}

// Avisa a la web y al panel. Con muchas partidas seguidas, una vez cada dos segundos.
let timer = null;
async function publish() {
  clearTimeout(timer);
  timer = null;
  broadcast('event', await current());
  await publishRankings();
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
  return { solved: mine?.solved || 0, wins: mine?.wins || 0, battles: mine?.battles || 0, position: mine?.position || null };
}

async function playInfo(userId) {
  const e = await activeEvent();
  if (!e) throw over();
  const p = isDuel(e) ? null : await nextPuzzle(userId, e.id);
  return {
    me: await myPlace(userId, e.id),
    puzzle: p ? { id: p.id, name: p.name, image: p.image_path } : null,
    piecesToDrag: 3, timeSeconds: await getNumber('puzzle_time_seconds')
  };
}

async function start(userId) {
  const e = await activeEvent();
  if (!e || isDuel(e)) throw over();
  const puzzle = await nextPuzzle(userId, e.id);
  if (!puzzle) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
  return openSession(userId, puzzle, e.id);
}

async function finish(userId, body) {
  const out = await db.tx(async () => {
    const ref = await db.get('SELECT event_id, duel_id FROM game_sessions WHERE id = ? AND user_id = ?', [body.sessionId, userId]);
    if (!ref?.event_id || ref.duel_id) return { error: badRequest('Partida no encontrada', 'SESSION_NOT_FOUND') };
    // El evento se bloquea antes que el usuario: así no puede cerrarse con esta partida a medias.
    // En un pool, además, de uno en uno: nunca se resuelven más puzzles que los de la bolsa.
    const kind = await db.get('SELECT kind FROM events WHERE id = ?', [ref.event_id]);
    const e = await db.get(`SELECT * FROM events WHERE id = ? FOR ${isPool(kind) ? 'UPDATE' : 'SHARE'}`, [ref.event_id]);
    await lockUser(userId);
    const checked = await checkSession(userId, body, e.id);
    if (!checked.s) return checked;
    const { s, close, elapsedMs } = checked;
    if (e.status !== 'active' || e.ends_at <= now()) {
      await close('rejected');
      return { error: badRequest('El evento terminó antes de que acabaras este puzzle, así que no cuenta', 'EVENT_OVER') };
    }
    const left = isPool(e) ? e.pool_size - await solvedIn(e.id) : null;
    if (left !== null && left <= 0) {
      await close('rejected');
      return { error: badRequest('Se acabaron los puzzles del pool antes de que terminaras este, así que no cuenta', 'EVENT_OVER') };
    }
    await close('completed');
    await db.run('INSERT INTO event_results (event_id, session_id, user_id, puzzle_id, duration_ms) VALUES (?, ?, ?, ?, ?)',
      [e.id, s.id, userId, s.puzzle_id, elapsedMs]);
    return { eventId: e.id, elapsedMs, poolLeft: left === null ? null : left - 1 };
  });
  if (out.error) throw out.error;
  if (out.timedOut) return { timedOut: true };
  const place = await myPlace(userId, out.eventId);
  if (out.poolLeft === 0) await close(out.eventId, true); // era el último del pool
  else publishSoon();
  return { timedOut: false, result: { durationMs: out.elapsedMs, poolLeft: out.poolLeft, ...place } };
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
  if (isPool(e)) await notifyAll(`Empezó el pool ${e.name}`, `Hay ${plural(e.pool_size)} para todos. Cada uno que resuelvas vale ${POOL_REWARD} CPZ, que recibes al terminar el evento.`, 'event');
  else if (isDuel(e)) await notifyAll(`Empezaron las batallas ${e.name}`, `Entra en Jugar y busca rival. Gana quien más puzzles resuelva en cada batalla, y hay premio para ${prizes.length === 1 ? 'el puesto 1' : `los ${prizes.length} que más ganen`}: ${u2n(prizes[0])} CPZ para el primero.`, 'event');
  else await notifyAll(`Empezó el evento ${e.name}`, `Resuelve todos los puzzles que puedas. Hay premio para ${prizes.length === 1 ? 'el puesto 1' : `los ${prizes.length} primeros puestos`}: ${u2n(prizes[0])} CPZ para el primero.`, 'event');
  await publish();
  return e;
}

// Cierra el evento. Con pay = true reparte los premios; sin él queda cancelado.
// En un pool cobran todos los que resolvieron alguno.
async function close(id, pay) {
  const e = await db.tx(async () => {
    const e = await db.get("SELECT * FROM events WHERE id = ? AND status = 'active' FOR UPDATE", [id]);
    if (!e) return null;
    const end = now();
    await db.run('UPDATE events SET status = ?, ends_at = ? WHERE id = ?', [pay ? 'finished' : 'cancelled', e.ends_at < end ? e.ends_at : end, id]);
    if (isDuel(e)) await duels.cancelOpen(id, end);
    if (pay) {
      const prizes = prizesOf(e);
      for (const r of await standings(id, placesOf(e))) {
        if (isDuel(e) && !r.wins) continue; // sin ganar ninguna batalla no hay premio
        const coins = isPool(e) ? n2u(r.solved * POOL_REWARD) : prizes[r.position - 1];
        await db.run('INSERT INTO event_winners (event_id, position, user_id, solved, wins, coins, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, r.position, r.userId, r.solved, r.wins ?? null, coins, coins > 0 ? null : end]);
      }
    }
    return e;
  });
  if (!e) return null;
  if (isDuel(e)) await duels.closed(id);
  if (pay) {
    await payPending();
    const won = await winnersOf(id);
    tellAdmins('events', 'Evento terminado', !won.length ? `${e.name}: ${isDuel(e) ? 'nadie ganó batallas' : 'nadie resolvió puzzles'}` : isDuel(e) ? `${e.name}: ganó ${won[0].username} con ${battles(won[0].wins)}` : isPool(e) ? `${e.name}: ${u2n(won.reduce((n, w) => n + n2u(w.coins), 0))} CPZ repartidos entre ${won.length} ${won.length === 1 ? 'jugador' : 'jugadores'}` : `${e.name}: ganó ${won[0].username} con ${plural(won[0].solved)}`);
  }
  await publish();
  return e;
}

// Cada premio en su propia transacción y una sola vez. Si algo falla, el siguiente repaso lo paga.
async function payPending() {
  const rows = await db.all(`SELECT w.*, e.name, e.kind, u.username FROM event_winners w JOIN events e ON e.id = w.event_id
    JOIN users u ON u.id = w.user_id WHERE w.paid_at IS NULL AND u.status <> 'deleted' ORDER BY w.event_id, w.position`);
  for (const w of rows) {
    try {
      const done = await db.tx(async () => {
        const r = await db.run('UPDATE event_winners SET paid_at = ? WHERE event_id = ? AND position = ? AND paid_at IS NULL', [now(), w.event_id, w.position]);
        if (!r.changes) return false;
        await credit(w.user_id, 'event_prize', w.coins, { currency: 'CPZ', refType: 'event', refId: w.event_id, description: isPool(w) ? `Pool ${w.name}: ${plural(w.solved)}` : `Puesto ${w.position} en ${w.name}` });
        return true;
      });
      if (!done) continue;
      if (isPool(w)) {
        await notify(w.user_id, `Terminó el pool ${w.name}`, `+${u2n(w.coins).toFixed(2)} CPZ por ${w.solved === 1 ? 'tu puzzle' : `tus ${w.solved} puzzles`}`, 'event');
        await logActivity('event', { id: w.user_id, username: w.username }, `resolvió ${plural(w.solved)} del pool ${w.name}`, w.coins);
        continue;
      }
      await notify(w.user_id, `Quedaste en el puesto ${w.position} de ${w.name}`, `+${u2n(w.coins).toFixed(2)} CPZ por ${isDuel(w) ? `tus ${battles(w.wins)}` : w.solved === 1 ? 'tu puzzle' : `tus ${w.solved} puzzles`}`.replace('tus 1 ', 'tu '), 'event');
      await logActivity('event', { id: w.user_id, username: w.username }, `quedó en el puesto ${w.position} de ${w.name}`, w.coins);
    } catch (err) { console.error(`[worldpuz] premio de evento ${w.event_id}, puesto ${w.position}`, err); }
  }
}

// Repaso periódico: cierra lo vencido, empieza lo programado y paga lo que quedara pendiente.
async function tick() {
  await duels.settleDue();
  const ended = await db.get("SELECT id FROM events WHERE status = 'active' AND ends_at <= ?", [now()]);
  if (ended) await close(ended.id, true);
  else await payPending();
  const next = await db.get(`SELECT id FROM events WHERE status = 'scheduled' AND starts_at <= ?
    AND NOT EXISTS (SELECT 1 FROM events WHERE status = 'active') ORDER BY starts_at, id LIMIT 1`, [now()]);
  if (next) await activate(next.id);
}

duels.onChange(publishSoon);

module.exports = { PLACES, isDuel, placesOf, isPool, prizesOf, standings, winnersOf, current, playInfo, start, finish, activate, close, tick, publish, later };
