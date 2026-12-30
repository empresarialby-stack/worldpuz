const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { u2n, dayKey } = require('../../lib/util');
const { getSetting, getNumber } = require('../../lib/settings');

const router = express.Router();
router.use(adminAuth);

router.get('/overview', async (req, res) => {
  const q = (sql, p = []) => db.get(sql, p);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const rewardsCredited = await q(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM transactions WHERE currency = 'CPZ' AND amount_usdt > 0 AND type NOT IN ('swap','admin_adjustment')`);
  const depositsApproved = await q(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM deposits WHERE status = 'approved'`);
  const withdrawalsCompleted = await q(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM withdrawals WHERE status IN ('processing','completed')`);
  const depositsPending = await q(`SELECT COUNT(*) AS c FROM deposits WHERE status = 'pending'`);
  const withdrawalsPending = await q(`SELECT COUNT(*) AS c FROM withdrawals WHERE status IN ('pending','reviewing')`);
  const balances = await q('SELECT COALESCE(SUM(available_coins),0) AS coins, COALESCE(SUM(available_usdt + pending_usdt),0) AS usdt FROM wallets');
  const spins = await q('SELECT COUNT(*) AS c FROM roulette_spins');
  const usersNew7d = await q('SELECT COUNT(*) AS c FROM users WHERE created_at >= ?', [weekAgo]);
  const openTickets = await q(`SELECT COUNT(*) AS c FROM support_tickets WHERE status != 'closed'`);
  res.json({
    users: Number((await q('SELECT COUNT(*) AS c FROM users')).c),
    usersActive: Number((await q(`SELECT COUNT(*) AS c FROM users WHERE status = 'active'`)).c),
    usersNew7d: Number(usersNew7d.c),
    activePlans: Number((await q(`SELECT COUNT(*) AS c FROM user_plans WHERE status = 'active'`)).c),
    puzzlesCompleted: Number((await q('SELECT COUNT(*) AS c FROM game_results')).c),
    rewardsCredited: u2n(Number(rewardsCredited.c)),
    depositsApproved: u2n(Number(depositsApproved.c)),
    depositsPending: Number(depositsPending.c),
    withdrawalsCompleted: u2n(Number(withdrawalsCompleted.c)),
    withdrawalsPending: Number(withdrawalsPending.c),
    referrals: Number((await q('SELECT COUNT(*) AS c FROM referrals')).c),
    openTickets: Number(openTickets.c),
    spins: Number(spins.c),
    coinsHeld: u2n(balances.coins),
    // Lo que habría que pagar si todos canjearan y retiraran hoy.
    owedUsdt: u2n(Number(balances.usdt) + Number(balances.coins) * await getNumber('coin_value_usdt'))
  });
});

// Serie diaria (últimos N días, clave de día según hora de reinicio configurada).
router.get('/daily', async (req, res) => {
  const days = Math.min(Number(req.query.days) || 14, 60);
  const resetHour = Number(await getSetting('daily_reset_hour_utc', 0));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(resetHour + i * 24);
    const registrations = await db.get('SELECT COUNT(*) AS c FROM users WHERE substr(created_at, 1, 10) = ?', [key]);
    const puzzles = await db.get('SELECT COUNT(*) AS c FROM game_results WHERE day_key = ?', [key]);
    const rewards = await db.get(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM transactions WHERE day_key = ? AND currency = 'CPZ' AND amount_usdt > 0 AND type NOT IN ('swap','admin_adjustment')`, [key]);
    const deposits = await db.get(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM deposits WHERE status = 'approved' AND substr(reviewed_at,1,10) = ?`, [key]);
    const withdrawals = await db.get(`SELECT COALESCE(SUM(amount_usdt),0) AS c FROM withdrawals WHERE status IN ('processing','completed') AND substr(reviewed_at,1,10) = ?`, [key]);
    out.push({
      day: key,
      registrations: Number(registrations.c),
      puzzles: Number(puzzles.c),
      rewards: u2n(Number(rewards.c)),
      deposits: u2n(Number(deposits.c)),
      withdrawals: u2n(Number(withdrawals.c))
    });
  }
  res.json(out);
});

module.exports = router;
