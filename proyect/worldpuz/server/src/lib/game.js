const db = require('../db');
const { n2u, u2n, dayKey, nextDayStart, token: mkToken, shuffle, badRequest } = require('./util');
const { getNumber, isOn } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { activePlan } = require('./plans');
const { logActivity, notify } = require('./activity');
const { onPuzzleReward, onPuzzleDay } = require('./referrals');
const { publishRankings } = require('./ranking');

// Núcleo del juego:
//  · Tablero 3×3: 6 piezas ya colocadas y 3 en la bandeja.
//  · El pago es el del plan activo; sin plan, el ajuste de puzzles gratuitos.
//  · Con plan se acredita al terminar. Sin plan queda pendiente hasta ver un anuncio.
//    Con el ajuste puzzle_ad_for_plans, con plan también.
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
    : 'Has completado tus puzzles gratuitos de hoy', 'DAILY_LIMIT');
}

// El puzzle que toca ahora. El orden es al azar pero fijo para cada usuario y día, así
// que recargar la página no sirve para elegir. No se repite ninguno hasta hacerlos todos.
async function nextPuzzle(userId, day) {
  return db.get(`SELECT p.* FROM puzzles p WHERE p.active = 1
    ORDER BY (SELECT COUNT(*) FROM game_results r WHERE r.user_id = ? AND r.day_key = ? AND r.puzzle_id = p.id),
             md5(? || p.id::text) LIMIT 1`, [userId, day, `${userId}:${day}:`]);
}

// Todo lo que enseña la pantalla de Jugar.
async function today(userId) {
  const state = await dailyState(userId);
  const next = await nextPuzzle(userId, state.dayKey);
  const done = await db.all(`SELECT r.id, r.reward_coins, r.claim_status, p.name, p.image_path FROM game_results r
    JOIN puzzles p ON p.id = r.puzzle_id WHERE r.user_id = ? AND r.day_key = ? ORDER BY r.id`, [userId, state.dayKey]);
  return {
    state,
    puzzle: next && state.remaining > 0 ? { id: next.id, name: next.name, image: next.image_path } : null,
    empty: !next,
    done: done.map(r => ({ id: r.id, name: r.name, image: r.image_path, coins: u2n(r.reward_coins), claimed: r.claim_status === 'claimed' })),
    resetsInMs: nextDayStart(await getNumber('daily_reset_hour_utc')) - Date.now()
  };
}

async function startSession(userId) {
  const state = await dailyState(userId);
  if (state.remaining <= 0) throw limitError(state);
  const puzzle = await nextPuzzle(userId, state.dayKey);
  if (!puzzle) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');

  return { ...await openSession(userId, puzzle), reward: u2n(state.rewardU), bonus: u2n(state.bonusU), plan: state.plan };
}

// Abre una partida, diaria o de un evento. Solo puede haber una por usuario: cierra la anterior.
// En una batalla (`duel`) el tiempo de cada puzzle es el que le queda a la batalla.
async function openSession(userId, puzzle, eventId = null, duel = null) {
  await db.run("UPDATE game_sessions SET status = 'expired' WHERE user_id = ? AND status = 'active'", [userId]);

  const timeSeconds = duel ? Math.max(1, Math.ceil((Date.parse(duel.ends_at) - Date.now()) / 1000)) : await getNumber('puzzle_time_seconds');
  const grace = await getNumber('game_time_grace_seconds');
  const all = shuffle(Array.from({ length: GRID }, (_, i) => i));
  const tray = all.slice(0, MISSING);   // tray[i] es el hueco de la pieza i de la bandeja
  const pre = all.slice(MISSING);
  const now = Date.now();
  const token = mkToken(16);
  const info = await db.run(`
    INSERT INTO game_sessions (user_id, puzzle_id, layout_json, token, started_at, expires_at, status, event_id, duel_id)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?) RETURNING id`,
    [userId, puzzle.id, JSON.stringify({ pre, tray }), token,
      new Date(now).toISOString(), new Date(now + (timeSeconds + grace) * 1000).toISOString(), eventId, duel?.id || null]);

  return {
    sessionId: info.lastInsertRowid, token,
    puzzleId: puzzle.id, coin: puzzle.name, symbol: puzzle.coin, image: puzzle.image_path,
    grid: 3, missingCount: MISSING, preSlots: pre, trayOrder: tray, timeSeconds
  };
}

// Comprueba una partida al terminar. Cierra la que no vale y devuelve { s, close, elapsedMs },
// { timedOut } o { error }. Usar dentro de db.tx(), con el usuario ya bloqueado.
async function checkSession(userId, { sessionId, token, placements, timedOut }, eventId = null) {
  const s = await db.get('SELECT * FROM game_sessions WHERE id = ? AND user_id = ? AND event_id IS NOT DISTINCT FROM ? FOR UPDATE', [sessionId, userId, eventId]);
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
  if (elapsedMs < await getNumber('min_game_seconds') * 1000) {
    await close('rejected');
    return { error: badRequest('Partida demasiado rápida: posible manipulación detectada', 'TOO_FAST') };
  }
  return { s, close, elapsedMs };
}

async function finishSession(userId, body) {
  // La transacción devuelve el error en vez de lanzarlo para que el cierre de la
  // partida quede guardado aunque no haya recompensa.
  const out = await db.tx(async () => {
    const user = await lockUser(userId);
    const checked = await checkSession(userId, body);
    if (!checked.s) return checked;
    const { s, close, elapsedMs } = checked;
    const state = await dailyState(userId);
    if (state.remaining <= 0) {
      await close('rejected');
      return { error: limitError(state) };
    }

    const puzzle = await db.get('SELECT name FROM puzzles WHERE id = ?', [s.puzzle_id]);
    const totalU = state.rewardU + state.bonusU;
    const needsAd = totalU > 0 && (!state.plan || await isOn('puzzle_ad_for_plans'));
    await close('completed');
    const r = await db.run(`
      INSERT INTO game_results (session_id, user_id, puzzle_id, duration_ms, reward_usdt, total_usdt, reward_coins, claim_status, day_key, with_plan)
      VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, ?) RETURNING id`,
      [s.id, userId, s.puzzle_id, elapsedMs, totalU, needsAd ? 'pending' : 'claimed', state.dayKey, state.plan ? 1 : 0]);
    await onPuzzleDay(userId, state.remaining === 1);
    if (!needsAd && totalU > 0) await payPuzzle(userId, r.lastInsertRowid, puzzle.name, totalU);
    return { user, puzzle, state, totalU, needsAd, resultId: r.lastInsertRowid, elapsedMs };
  });

  if (out.error) throw out.error;
  if (out.timedOut) return { timedOut: true };

  const { user, puzzle, state, totalU, needsAd } = out;
  await publishRankings();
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

// Abona un puzzle y la comisión de quien invitó, si se resolvió con plan. Usar dentro de db.tx().
async function payPuzzle(userId, resultId, puzzleName, totalU) {
  await credit(userId, 'puzzle_reward', totalU, { currency: 'CPZ', refType: 'game_result', refId: resultId, description: `Puzzle de ${puzzleName}` });
  const { with_plan: withPlan } = await db.get('SELECT with_plan FROM game_results WHERE id = ?', [resultId]);
  if (withPlan) await onPuzzleReward(userId, totalU);
}

async function afterPayout(userId, title, body) {
  await notify(userId, title, body, 'prize');
}

module.exports = { openSession, checkSession, dailyState, today, startSession, finishSession, payPuzzle, afterPayout };
