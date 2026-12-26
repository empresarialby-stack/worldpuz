const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { u2n, dayKey, badRequest } = require('../lib/util');
const game = require('../lib/game');
const { getWallet } = require('../lib/users');
const { getSetting } = require('../lib/settings');

const router = express.Router();

// Galería de puzzles activos: sin niveles, todos disponibles; el servidor
// elige uno al azar en cada partida (o el que el usuario pida).
router.get('/puzzles', auth, async (req, res) => {
  const rows = await db.all('SELECT * FROM puzzles WHERE active = 1 ORDER BY id');
  const payout = await game.puzzlePayout(req.userId);
  const { quota, source } = await game.dailyQuota(req.userId);
  const completedToday = await game.puzzlesToday(req.userId);
  const timeSeconds = Number(await getSetting('puzzle_time_seconds', '90'));
  const bonus = Number(await getSetting('puzzle_bonus_usdt', '0'));
  return res.json({
    grid: 3,
    piecesToDrag: 3,
    quota,
    source,
    completedToday,
    remaining: Math.max(0, quota - completedToday),
    reward: u2n(payout.rewardU),
    rewardSource: payout.source,
    plan: payout.plan,
    bonus: u2n(bonus),
    timeSeconds,
    puzzles: rows.map(p => ({
      id: p.id,
      name: p.name,
      symbol: p.coin,
      image: p.image_path
    }))
  });
});

// Estado del límite diario y ganancias del día.
router.get('/status', auth, async (req, res) => {
  const { quota, source } = await game.dailyQuota(req.userId);
  const completedToday = await game.puzzlesToday(req.userId);
  const resetHour = Number(await getSetting('daily_reset_hour_utc', 0));
  const dayK = dayKey(resetHour);
  const earnedTodayU = await db.get(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM transactions WHERE user_id = ? AND day_key = ? AND type IN ('puzzle_reward','puzzle_bonus','daily_profit')`, [req.userId, dayK]);
  const nextReset = new Date();
  nextReset.setUTCHours(resetHour, 0, 0, 0);
  if (nextReset.getTime() <= Date.now()) nextReset.setUTCDate(nextReset.getUTCDate() + 1);
  res.json({
    quota,
    source,
    completedToday,
    remaining: Math.max(0, quota - completedToday),
    earnedToday: u2n(Number(earnedTodayU.c)),
    resetsAt: nextReset.toISOString()
  });
});

// Inicia una partida: puzzle aleatorio de la biblioteca (o el solicitado).
router.post('/start', auth, async (req, res) => {
  const puzzleId = Number(req.body?.puzzleId) || undefined;
  res.json({ session: await game.startSession({ id: req.userId }, puzzleId) });
});

// Finaliza la partida y valida las colocaciones (las 3 piezas faltantes).
router.post('/finish', auth, async (req, res) => {
  const { sessionId, token, placements, timedOut } = req.body || {};
  if (!sessionId || !token) throw badRequest('Datos de partida incompletos');
  const out = await game.finishSession({ id: req.userId }, { sessionId: Number(sessionId), token, placements, timedOut: !!timedOut });
  if (out.timedOut) {
    res.json({ timedOut: true, message: 'Se agotó el tiempo. La partida no otorga recompensa.', wallet: await getWallet(req.userId) });
  } else {
    res.json({ timedOut: false, result: out.result, wallet: await getWallet(req.userId) });
  }
});

module.exports = router;
