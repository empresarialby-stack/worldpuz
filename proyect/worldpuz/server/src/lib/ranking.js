const db = require('../db');
const { u2n, photoUrl } = require('./util');
const { getSetting, setSetting } = require('./settings');
const { credit } = require('./ledger');
const { notify, logActivity } = require('./activity');
const { tellAdmins } = require('./admin-events');
const { broadcast } = require('../ws');

// Dos rankings: quien más puzzles del día resuelve (los de eventos y batallas no cuentan) y quien más invitados consigue que completen los puzzles de un día.
//  · Cuentan por rondas semanales. Una ronda empieza de cero donde acaba la anterior.
//  · Al cerrar cobran los tres primeros, con los premios que ponga la administración.
//  · En un empate va delante quien llegó antes a esa cantidad.
const PLACES = 3;
const SHOWN = PLACES; // en la web solo salen los que ganan; el panel ve más
const TIME_ZONE = 'America/Havana'; // la de Robert: manda en el día y la hora de cierre
const GRACE_MS = 3000;              // deja terminar las partidas que se guardan justo al cerrar
const DEFAULTS = { puzzles: [0, 0, 0], invites: [0, 0, 0], day: 0, time: '23:59' }; // día 0: domingo

const BOARDS = {
  puzzles: {
    title: 'más puzzles resueltos',
    sql: `SELECT u.id, u.username, u.photo_version, COUNT(*) AS score, 0 AS same_ip, MAX(r.at) AS last
      FROM (SELECT user_id, completed_at AS at FROM game_results) r
      JOIN users u ON u.id = r.user_id AND u.status = 'active'`
  },
  invites: {
    title: 'más usuarios invitados',
    sql: `SELECT u.id, u.username, u.photo_version, COUNT(*) AS score, SUM(r.ip_match) AS same_ip, MAX(r.at) AS last
      FROM (SELECT referrer_id, referee_id, ip_match, ranked_at AS at FROM referrals) r
      JOIN users u ON u.id = r.referrer_id AND u.status = 'active'
      JOIN users f ON f.id = r.referee_id AND f.status = 'active'`
  }
};

// Premios (en unidades) y cierre. Sin premios puestos, el ranking funciona pero no paga.
async function getConfig() {
  return { ...DEFAULTS, ...JSON.parse(await getSetting('ranking_config', '{}')) };
}

// Minutos que hay que sumar a UTC para tener la hora local en ese momento.
function offsetAt(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
  }).formatToParts(ms).map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// El próximo cierre después de `from`, con el cambio de hora ya contado.
function nextClose({ day, time }, from) {
  const [h, m] = time.split(':').map(Number);
  const local = new Date(from + offsetAt(from));
  for (let i = 0; ; i++) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + i, h, m));
    if (d.getUTCDay() !== day) continue;
    const at = d.getTime() - offsetAt(d.getTime() - offsetAt(d.getTime()));
    if (at > from) return new Date(at).toISOString();
  }
}

async function standings(board, round, limit) {
  const rows = await db.all(`${BOARDS[board].sql} WHERE r.at >= ? AND r.at < ?
    GROUP BY u.id ORDER BY score DESC, last, u.id LIMIT ?`, [round.starts_at, round.ends_at, limit]);
  return rows.map((r, i) => ({ position: i + 1, userId: r.id, username: r.username, photo: photoUrl(r.id, r.photo_version), score: r.score, sameIp: Number(r.same_ip) }));
}

const openRound = () => db.get('SELECT * FROM ranking_rounds WHERE closed_at IS NULL');

async function winnersOf(roundId) {
  const rows = await db.all(`SELECT w.*, u.username, u.photo_version FROM ranking_winners w JOIN users u ON u.id = w.user_id
    WHERE w.round_id = ? ORDER BY w.board DESC, w.position`, [roundId]);
  return rows.map(w => ({ board: w.board, position: w.position, userId: w.user_id, username: w.username, photo: photoUrl(w.user_id, w.photo_version), score: w.score, coins: u2n(w.coins), paid: !!w.paid_at }));
}

// Lo que ve todo el mundo: los dos rankings, sus premios, cuándo cierran y quién ganó la semana pasada.
async function rankings() {
  const round = await openRound();
  if (!round) return null;
  const config = await getConfig();
  const last = await db.get('SELECT * FROM ranking_rounds WHERE closed_at IS NOT NULL ORDER BY id DESC LIMIT 1');
  const won = last ? await winnersOf(last.id) : [];
  const out = { endsInMs: Math.max(0, Date.parse(round.ends_at) - Date.now()) };
  for (const board of Object.keys(BOARDS)) {
    out[board] = {
      prizes: config[board].map(u2n),
      rows: (await standings(board, round, SHOWN)).map(({ sameIp, ...r }) => r),
      last: won.filter(w => w.board === board).map(({ position, userId, username, photo, score, coins }) => ({ position, userId, username, photo, score, coins }))
    };
  }
  return out;
}

// Avisa a la web y al panel. Con muchos cambios seguidos, una vez cada dos segundos.
let timer = null;
async function publishRankings(now = false) {
  if (!now) {
    if (!timer) timer = setTimeout(() => publishRankings(true).catch((e) => console.error('[worldpuz] ranking', e)), 2000).unref();
    return;
  }
  clearTimeout(timer);
  timer = null;
  broadcast('rankings', await rankings());
  tellAdmins('rankings');
}

async function saveConfig(config) {
  await db.tx(async () => {
    await setSetting('ranking_config', JSON.stringify(config));
    const round = await db.get('SELECT * FROM ranking_rounds WHERE closed_at IS NULL FOR UPDATE');
    // Una ronda que ya venció se cierra con su hora; el horario nuevo vale desde la siguiente.
    if (round && Date.parse(round.ends_at) > Date.now()) {
      await db.run('UPDATE ranking_rounds SET ends_at = ? WHERE id = ?', [nextClose(config, Date.now()), round.id]);
    }
  });
  await publishRankings(true);
}

// Cierra la ronda, apunta a los ganadores y abre la siguiente, todo a la vez.
async function closeRound(id) {
  return db.tx(async () => {
    const round = await db.get('SELECT * FROM ranking_rounds WHERE id = ? AND closed_at IS NULL FOR UPDATE', [id]);
    if (!round) return null;
    const config = await getConfig();
    const now = new Date().toISOString();
    for (const board of Object.keys(BOARDS)) {
      for (const r of await standings(board, round, PLACES)) {
        const coins = config[board][r.position - 1];
        await db.run('INSERT INTO ranking_winners (round_id, board, position, user_id, score, coins, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, board, r.position, r.userId, r.score, coins, coins > 0 ? null : now]);
      }
    }
    await db.run('UPDATE ranking_rounds SET closed_at = ? WHERE id = ?', [now, id]);
    await db.run('INSERT INTO ranking_rounds (starts_at, ends_at) VALUES (?, ?)', [round.ends_at, nextClose(config, Date.parse(round.ends_at))]);
    return round;
  });
}

// Cada premio en su propia transacción y una sola vez. Si algo falla, el siguiente repaso lo paga.
async function payPending() {
  const rows = await db.all(`SELECT w.*, u.username FROM ranking_winners w JOIN users u ON u.id = w.user_id
    WHERE w.paid_at IS NULL AND u.status = 'active' ORDER BY w.round_id, w.board, w.position`);
  for (const w of rows) {
    const { title } = BOARDS[w.board];
    try {
      const done = await db.tx(async () => {
        const r = await db.run('UPDATE ranking_winners SET paid_at = ? WHERE round_id = ? AND board = ? AND position = ? AND paid_at IS NULL',
          [new Date().toISOString(), w.round_id, w.board, w.position]);
        if (!r.changes) return false;
        await credit(w.user_id, 'ranking_prize', w.coins, { currency: 'CPZ', refType: 'ranking', refId: w.round_id, description: `Puesto ${w.position} del ranking: ${title}` });
        return true;
      });
      if (!done) continue;
      await notify(w.user_id, `Puesto ${w.position} del ranking semanal`, `+${u2n(w.coins).toFixed(2)} CPZ por quedar entre los tres con ${title}`, 'event');
      await logActivity('event', { id: w.user_id, username: w.username }, `quedó en el puesto ${w.position} con ${title}`, w.coins);
    } catch (err) { console.error(`[worldpuz] premio de ranking ${w.round_id}, ${w.board} ${w.position}`, err); }
  }
}

// Repaso periódico: abre la primera ronda, cierra la que vence y paga lo pendiente.
async function tick() {
  const round = await openRound();
  if (!round) {
    const now = Date.now();
    await db.run('INSERT INTO ranking_rounds (starts_at, ends_at) VALUES (?, ?) ON CONFLICT DO NOTHING', [new Date(now).toISOString(), nextClose(await getConfig(), now)]);
    return;
  }
  const closed = Date.parse(round.ends_at) + GRACE_MS <= Date.now() && await closeRound(round.id);
  await payPending();
  if (!closed) return;
  const won = (await winnersOf(round.id)).filter(w => w.position === 1);
  tellAdmins('rankings', 'Rankings de la semana cerrados', won.length ? `Ganaron ${won.map(w => w.username).join(' y ')}` : 'Nadie sumó esta semana');
  await publishRankings(true);
}

module.exports = { PLACES, TIME_ZONE, BOARDS, getConfig, saveConfig, standings, openRound, winnersOf, rankings, publishRankings, nextClose, tick };
