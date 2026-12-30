const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { u2n, badRequest } = require('../lib/util');
const game = require('../lib/game');
const { getWallet } = require('../lib/users');
const { getNumber } = require('../lib/settings');

const router = express.Router();
router.use(auth);

const stateJson = (s) => ({
  quota: s.quota, source: s.source, plan: s.plan,
  completedToday: s.completedToday, remaining: s.remaining,
  reward: u2n(s.rewardU), bonus: u2n(s.bonusU)
});

// Galería de puzzles activos y estado de hoy.
router.get('/puzzles', async (req, res) => {
  const rows = await db.all('SELECT * FROM puzzles WHERE active = 1 ORDER BY id');
  res.json({
    ...stateJson(await game.dailyState(req.userId)),
    grid: 3,
    piecesToDrag: 3,
    timeSeconds: await getNumber('puzzle_time_seconds'),
    puzzles: rows.map(p => ({ id: p.id, name: p.name, symbol: p.coin, image: p.image_path }))
  });
});

router.get('/status', async (req, res) => {
  const s = await game.dailyState(req.userId);
  const earned = await db.get(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM transactions
    WHERE user_id = ? AND day_key = ? AND currency = 'CPZ' AND amount_usdt > 0 AND type <> 'admin_adjustment'`, [req.userId, s.dayKey]);
  res.json({ ...stateJson(s), earnedToday: u2n(earned.c) });
});

router.post('/start', async (req, res) => {
  res.json({ session: await game.startSession(req.userId, Number(req.body?.puzzleId) || undefined) });
});

router.post('/finish', async (req, res) => {
  const { sessionId, token, placements, timedOut } = req.body || {};
  if (!sessionId || !token) throw badRequest('Datos de partida incompletos');
  const out = await game.finishSession(req.userId, { sessionId: Number(sessionId), token, placements, timedOut: !!timedOut });
  res.json({ ...out, wallet: await getWallet(req.userId) });
});

module.exports = router;
