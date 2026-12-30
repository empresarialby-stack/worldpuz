const db = require('../db');
const { n2u, u2n, dayKey, token: mkToken, shuffle, badRequest } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { activePlan } = require('./plans');
const { logActivity, notify } = require('./activity');
const { onPuzzleReward } = require('./referrals');
const { computeRanking } = require('./ranking');
const { broadcast } = require('../ws');

// Núcleo del juego:
//  · Tablero 3×3: 6 piezas ya colocadas y 3 en la bandeja.
//  · El pago es el del plan activo; sin plan, el ajuste de puzzles gratuitos.
//  · Con plan se acredita al terminar. Sin plan queda pendiente hasta ver un anuncio.
//  · Tiempo, cupo diario y colocaciones se validan aquí, no en el navegador.
const GRID = 9;
const MISSING = 3;

// Cupo, pago y partidas de hoy, todo a partir de la misma lectura del plan.
async function dailyState(userId) {
  const plan = await activePlan(userId);
  const key = dayKey(await getNumber('daily_reset_hour_utc'));
  const done = await db.get('SELECT COUNT(*) AS c FROM game_results WHERE user_id = ? AND day_key = ?', [userId, key]);
  const quota = plan ? plan.puzzles_per_day : await getNumber('free_daily_puzzles');
  const completedToday = Number(done.c);
  return {
    plan: plan ? { id: plan.id, level: plan.level, name: plan.name } : null,
    source: plan ? 'plan' : 'free',
    dayKey: key,
    quota, completedToday,
    remaining: Math.max(0, quota - completedToday),
    rewardU: plan ? Number(plan.reward_coins) : n2u(await getNumber('free_puzzle_reward_coins')),
    bonusU: n2u(await getNumber('puzzle_bonus_coins'))
  };
}

function limitError(state) {
  return badRequest(state.plan
    ? 'Has completado todos los puzzles de tu plan por hoy'
    : 'Has completado tus puzzles gratuitos de hoy. Con un plan tendrás más', 'DAILY_LIMIT');
}

async function startSession(userId, requestedPuzzleId) {
  let puzzle;
  if (requestedPuzzleId) {
    puzzle = await db.get('SELECT * FROM puzzles WHERE id = ? AND active = 1', [requestedPuzzleId]);
    if (!puzzle) throw badRequest('El puzzle no está disponible', 'PUZZLE_INACTIVE');
  } else {
    puzzle = await db.get('SELECT * FROM puzzles WHERE active = 1 ORDER BY random() LIMIT 1');
    if (!puzzle) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
  }

  const state = await dailyState(userId);
  if (state.remaining <= 0) throw limitError(state);

  // Solo una partida abierta por usuario: empezar otra cierra la anterior.
  await db.run("UPDATE game_sessions SET status = 'expired' WHERE user_id = ? AND status = 'active'", [userId]);

  const timeSeconds = await getNumber('puzzle_time_seconds');
  const grace = await getNumber('game_time_grace_seconds');
  const all = shuffle(Array.from({ length: GRID }, (_, i) => i));
  const tray = all.slice(0, MISSING);   // tray[i] es el hueco de la pieza i de la bandeja
  const pre = all.slice(MISSING);
  const now = Date.now();
  const token = mkToken(16);
  const info = await db.run(`
    INSERT INTO game_sessions (user_id, puzzle_id, layout_json, token, started_at, expires_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'active') RETURNING id`,
    [userId, puzzle.id, JSON.stringify({ pre, tray }), token,
      new Date(now).toISOString(), new Date(now + (timeSeconds + grace) * 1000).toISOString()]);

  return {
    sessionId: info.lastInsertRowid, token,
    puzzleId: puzzle.id, coin: puzzle.name, symbol: puzzle.coin, image: puzzle.image_path,
    grid: 3, missingCount: MISSING, preSlots: pre, trayOrder: tray, timeSeconds,
    reward: u2n(state.rewardU), bonus: u2n(state.bonusU), plan: state.plan
  };
}

async function finishSession(userId, { sessionId, token, placements, timedOut }) {
  const minMs = await getNumber('min_game_seconds') * 1000;

  // La transacción devuelve el error en vez de lanzarlo para que el cierre de la
  // partida quede guardado aunque no haya recompensa.
  const out = await db.tx(async () => {
    const user = await lockUser(userId);
    const s = await db.get('SELECT * FROM game_sessions WHERE id = ? AND user_id = ? FOR UPDATE', [sessionId, userId]);
    if (!s) return { error: badRequest('Partida no encontrada', 'SESSION_NOT_FOUND') };
    if (s.token !== token) return { error: badRequest('Token de partida inválido', 'SESSION_TOKEN') };
    if (s.status !== 'active') return { error: badRequest('La partida ya fue cerrada', 'SESSION_CLOSED') };
    const close = (status) => db.run('UPDATE game_sessions SET status = ? WHERE id = ?', [status, s.id]);

    const elapsedMs = Date.now() - Date.parse(s.started_at);
    if (timedOut || new Date().toISOString() > s.expires_at) {
      await close('expired');
      return { timedOut: true };
    }
    const { tray } = JSON.parse(s.layout_json);
    const valid = Array.isArray(placements) && placements.length === tray.length &&
      placements.every((p, i) => Number(p) === tray[i]);
    if (!valid) {
      await close('rejected');
      return { error: badRequest('Colocación de piezas inválida', 'INVALID_PLACEMENT') };
    }
    if (elapsedMs < minMs) {
      await close('rejected');
      return { error: badRequest('Partida demasiado rápida: posible manipulación detectada', 'TOO_FAST') };
    }
    const state = await dailyState(userId);
    if (state.remaining <= 0) {
      await close('rejected');
      return { error: limitError(state) };
    }

    const puzzle = await db.get('SELECT name FROM puzzles WHERE id = ?', [s.puzzle_id]);
    const totalU = state.rewardU + state.bonusU;
    const needsAd = !state.plan && totalU > 0;
    await close('completed');
    const r = await db.run(`
      INSERT INTO game_results (session_id, user_id, puzzle_id, duration_ms, reward_usdt, total_usdt, reward_coins, claim_status, day_key)
      VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?) RETURNING id`,
      [s.id, userId, s.puzzle_id, elapsedMs, totalU, needsAd ? 'pending' : 'claimed', state.dayKey]);
    if (!needsAd && totalU > 0) await payPuzzle(userId, r.lastInsertRowid, puzzle.name, totalU);
    return { user, puzzle, state, totalU, needsAd, resultId: r.lastInsertRowid, elapsedMs };
  });

  if (out.error) throw out.error;
  if (out.timedOut) return { timedOut: true };

  const { user, puzzle, state, totalU, needsAd } = out;
  if (state.plan) await logActivity('puzzle', user, `completó el puzzle de ${puzzle.name}`, totalU);
  if (!needsAd) await afterPayout(userId, 'Puzzle completado', `+${u2n(totalU).toFixed(2)} CPZ por ${puzzle.name}`);

  return {
    timedOut: false,
    result: {
      resultId: out.resultId, coin: puzzle.name, total: u2n(totalU), durationMs: out.elapsedMs,
      needsAd, remaining: state.remaining - 1
    }
  };
}

// Abona un puzzle y la comisión de quien invitó. Usar dentro de db.tx().
async function payPuzzle(userId, resultId, puzzleName, totalU) {
  await credit(userId, 'puzzle_reward', totalU, { currency: 'CPZ', refType: 'game_result', refId: resultId, description: `Puzzle de ${puzzleName}` });
  await onPuzzleReward(userId, totalU);
}

async function afterPayout(userId, title, body) {
  await notify(userId, title, body, 'prize');
  broadcast('ranking', await computeRanking(10));
}

module.exports = { dailyState, startSession, finishSession, payPuzzle, afterPayout };
