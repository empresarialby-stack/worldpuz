const db = require('../db');
const { n2u, u2n, dayKey, token: mkToken, shuffle, badRequest } = require('./util');
const { getSetting } = require('./settings');
const { credit } = require('./ledger');
const { logActivity, notify } = require('./activity');
const { onPuzzleReward } = require('./referrals');
const { computeRanking } = require('./ranking');
const { broadcast } = require('../ws');

// Núcleo del juego (versión final):
//  · Grid 3×3 = 9 piezas; la imagen aparece CASI COMPLETA (6 piezas ya colocadas)
//    y solo faltan 3 piezas que llegan en la bandeja, una al lado de la otra.
//  · El puzzle sale ALEATORIO de la biblioteca activa (no hay niveles).
//  · El pago por puzzle es el del PLAN activo del usuario (plans.reward_per_puzzle_usdt);
//    sin plan se usa el ajuste free_puzzle_reward_usdt.
//  · La partida se valida ÍNTEGRAMENTE en el servidor (tiempo mínimo, cupo diario,
//    colocaciones correctas, token de sesión).
const GRID = 9;          // 3×3
const MISSING = 3;       // piezas que el usuario debe arrastrar

async function dailyQuota(userId) {
  const plan = await db.get(`
    SELECT p.puzzles_per_day FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' ORDER BY up.id DESC LIMIT 1`, [userId]);
  if (plan) return { quota: Number(plan.puzzles_per_day), source: 'plan' };
  return { quota: Number(await getSetting('free_daily_puzzles', '2')), source: 'free' };
}

async function puzzlesToday(userId) {
  const key = dayKey(Number(await getSetting('daily_reset_hour_utc', 0)));
  const row = await db.get('SELECT COUNT(*) AS c FROM game_results WHERE user_id = ? AND day_key = ?', [userId, key]);
  return Number(row.c);
}

async function remainingToday(userId) {
  const { quota } = await dailyQuota(userId);
  return Math.max(0, quota - await puzzlesToday(userId));
}

async function expireStaleSessions(userId) {
  await db.run("UPDATE game_sessions SET status = 'expired' WHERE user_id = ? AND status = 'active' AND expires_at <= ?",
    [userId, new Date().toISOString()]);
}

// Pago por puzzle: del plan activo si hay; si no, el ajuste de usuarios sin plan.
async function puzzlePayout(userId) {
  const plan = await db.get(`
    SELECT p.id AS planId, p.level, p.name, p.reward_per_puzzle_usdt
    FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' ORDER BY up.id DESC LIMIT 1`, [userId]);
  if (plan) {
    return { rewardU: Number(plan.reward_per_puzzle_usdt), plan: { id: plan.planId, level: plan.level, name: plan.name }, source: 'plan' };
  }
  return { rewardU: n2u(await getSetting('free_puzzle_reward_usdt', '0')), plan: null, source: 'free' };
}

async function startSession(user, requestedPuzzleId) {
  // Puzzle aleatorio de la biblioteca activa (o el pedido explícitamente).
  let puzzle = null;
  if (requestedPuzzleId) {
    puzzle = await db.get('SELECT * FROM puzzles WHERE id = ? AND active = 1', [requestedPuzzleId]);
    if (!puzzle) throw badRequest('El puzzle no está disponible', 'PUZZLE_INACTIVE');
  } else {
    const actives = await db.all('SELECT * FROM puzzles WHERE active = 1');
    if (!actives.length) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
    puzzle = actives[Math.floor(Math.random() * actives.length)];
  }

  if (await remainingToday(user.id) <= 0) {
    const { quota, source } = await dailyQuota(user.id);
    throw badRequest(source === 'plan'
      ? 'Has completado todos los puzzles permitidos por tu plan hoy'
      : 'Has completado tus puzzles gratuitos de hoy. Adquiere un plan para más puzzles', 'DAILY_LIMIT');
  }

  await expireStaleSessions(user.id);

  const timeSeconds = Number(await getSetting('puzzle_time_seconds', '90'));
  const bonusU = n2u(await getSetting('puzzle_bonus_usdt', '0'));
  const payout = await puzzlePayout(user.id);

  // Distribución: 6 piezas ya colocadas (aleatorias) y 3 faltantes en la bandeja.
  const all = shuffle(Array.from({ length: GRID }, (_, i) => i));
  const missing = all.slice(0, MISSING);
  const pre = all.slice(MISSING);
  const tray = shuffle(missing.slice());   // orden de la bandeja; tray[i] es el hueco de la pieza i

  const grace = Number(await getSetting('game_time_grace_seconds', '2'));
  const now = Date.now();
  const info = await db.run(`
    INSERT INTO game_sessions (user_id, puzzle_id, layout_json, token, started_at, expires_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'active') RETURNING id`,
    [user.id, puzzle.id, JSON.stringify({ pre, missing, tray }), mkToken(16),
      new Date(now).toISOString(), new Date(now + (timeSeconds + grace) * 1000).toISOString()]);

  return {
    sessionId: info.lastInsertRowid,
    token: (await db.get('SELECT token FROM game_sessions WHERE id = ?', [info.lastInsertRowid])).token,
    puzzleId: puzzle.id,
    coin: puzzle.name,
    symbol: puzzle.coin,
    image: puzzle.image_path,
    grid: 3,
    missingCount: MISSING,
    preSlots: pre,
    missingSlots: missing,
    trayOrder: tray,
    timeSeconds,
    reward: u2n(payout.rewardU),
    bonus: u2n(bonusU),
    payoutSource: payout.source,
    plan: payout.plan,
    remaining: await remainingToday(user.id) - 1 // esta partida consume una del cupo al completarse
  };
}

async function finishSession(user, { sessionId, token, placements, timedOut }) {
  const s = await db.get('SELECT * FROM game_sessions WHERE id = ?', [sessionId]);
  if (!s || s.user_id !== user.id) throw badRequest('Partida no encontrada', 'SESSION_NOT_FOUND');
  if (s.token !== token) throw badRequest('Token de partida inválido', 'SESSION_TOKEN');
  if (s.status !== 'active') throw badRequest('La partida ya fue cerrada', 'SESSION_CLOSED');

  const puzzle = await db.get('SELECT * FROM puzzles WHERE id = ?', [s.puzzle_id]);

  // ¿Se agotó el tiempo? (validación desde el servidor con tolerancia configurable)
  const elapsedMs = Date.now() - Date.parse(s.started_at);
  if (timedOut || new Date().toISOString() > s.expires_at) {
    await db.run("UPDATE game_sessions SET status = 'expired' WHERE id = ?", [s.id]);
    return { timedOut: true };
  }

  // Colocaciones: la pieza i de la bandeja pertenece al hueco tray[i].
  const layout = JSON.parse(s.layout_json);
  const valid = Array.isArray(placements) && placements.length === layout.missing.length &&
    placements.every((p, i) => Number(p) === Number(layout.tray[i]));
  if (!valid) {
    await db.run("UPDATE game_sessions SET status = 'rejected' WHERE id = ?", [s.id]);
    throw badRequest('Colocación de piezas inválida', 'INVALID_PLACEMENT');
  }

  // Anti-fraude: tiempo mínimo razonable de resolución.
  const minMs = Number(await getSetting('min_game_seconds', '4')) * 1000;
  if (elapsedMs < minMs) {
    await db.run("UPDATE game_sessions SET status = 'rejected' WHERE id = ?", [s.id]);
    throw badRequest('Partida demasiado rápida: posible manipulación detectada', 'TOO_FAST');
  }

  // Límite diario re-validado en el servidor (evita recompensas extra).
  if (await remainingToday(user.id) <= 0) {
    await db.run("UPDATE game_sessions SET status = 'rejected' WHERE id = ?", [s.id]);
    throw badRequest('Límite diario de puzzles alcanzado', 'DAILY_LIMIT');
  }

  const dayK = dayKey(Number(await getSetting('daily_reset_hour_utc', 0)));
  const payout = await puzzlePayout(user.id);
  const rewardU = payout.rewardU;
  const bonusU = n2u(await getSetting('puzzle_bonus_usdt', '0'));
  const totalU = rewardU + bonusU;

  const result = await db.tx(async () => {
    await db.run("UPDATE game_sessions SET status = 'completed' WHERE id = ?", [s.id]);
    const r = await db.run(`
      INSERT INTO game_results (session_id, user_id, puzzle_id, duration_ms, reward_usdt, bonus_usdt, total_usdt, day_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [s.id, user.id, puzzle.id, elapsedMs, rewardU, bonusU, totalU, dayK]);
    await credit(user.id, 'puzzle_reward', rewardU, { refType: 'game_result', refId: r.lastInsertRowid, description: `Recompensa puzzle ${puzzle.name}` });
    if (bonusU > 0) {
      await credit(user.id, 'puzzle_bonus', bonusU, { refType: 'game_result', refId: r.lastInsertRowid, description: `Bono puzzle ${puzzle.name}` });
    }
    return r.lastInsertRowid;
  });

  // Comisiones y eventos fuera de la transacción contable principal.
  await onPuzzleReward(user.id, totalU);
  await logActivity('puzzle', user, `resolvió el puzzle de ${puzzle.name}`, totalU);
  await notify(user.id, 'Puzzle completado', `+${u2n(totalU).toFixed(2)} USDT acreditados por ${puzzle.name}`);
  broadcast('ranking', computeRanking(10));

  return {
    timedOut: false,
    result: {
      resultId: result,
      reward: u2n(rewardU),
      bonus: u2n(bonusU),
      total: u2n(totalU),
      durationMs: elapsedMs,
      coin: puzzle.name,
      payoutSource: payout.source,
      completedToday: await puzzlesToday(user.id),
      remaining: await remainingToday(user.id)
    }
  };
}

module.exports = { dailyQuota, puzzlesToday, remainingToday, puzzlePayout, startSession, finishSession, expireStaleSessions };
