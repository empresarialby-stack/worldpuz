const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { u2n, badRequest, dayKey } = require('../lib/util');
const { getSetting } = require('../lib/settings');
const { debit } = require('../lib/ledger');
const { getUserFull, getWallet } = require('../lib/users');
const { onFirstPlan } = require('../lib/referrals');
const { logActivity, notify } = require('../lib/activity');
const { accrueUser } = require('../lib/profit');

const router = express.Router();

function planJson(p) {
  return {
    id: p.id,
    level: p.level,
    name: p.name,
    price: u2n(Number(p.price_usdt)),
    dailyProfit: u2n(Number(p.daily_profit_usdt)),
    rewardPerPuzzle: u2n(Number(p.reward_per_puzzle_usdt)),
    puzzlesPerDay: p.puzzles_per_day,
    durationDays: p.duration_days,
    potential: u2n(Number(p.daily_profit_usdt) * p.duration_days)
  };
}

router.get('/', async (req, res) => {
  const rows = await db.all('SELECT * FROM plans WHERE active = 1 ORDER BY level');
  res.json(rows.map(planJson));
});

router.post('/:id/purchase', auth, async (req, res) => {
  await accrueUser(req.userId);
  const plan = await db.get('SELECT * FROM plans WHERE id = ? AND active = 1', [req.params.id]);
  if (!plan) throw badRequest('El plan no está disponible', 'PLAN_INACTIVE');

  const user = await getUserFull(req.userId);
  const current = user.plan;
  if (current) {
    if (current.level >= plan.level) {
      throw badRequest(`Ya tienes el plan ${current.name} (nivel ${current.level}). Solo puedes subir a un nivel superior.`, 'PLAN_DOWNGRADE');
    }
    await db.run("UPDATE user_plans SET status = 'replaced' WHERE id = ?", [current.id]);
  }

  const expires = new Date(Date.now() + plan.duration_days * 86400000).toISOString();
  const dayKeyNow = dayKey(Number(await getSetting('daily_reset_hour_utc', 0)));

  await db.tx(async () => {
    await debit(req.userId, 'plan_purchase', Number(plan.price_usdt), { refType: 'plan', refId: plan.id, description: `Compra del plan ${plan.name} (nivel ${plan.level})` });
    await db.run(`INSERT INTO user_plans (user_id, plan_id, started_at, expires_at, last_accrual_day, status) VALUES (?, ?, ?, ?, ?, 'active')`,
      [req.userId, plan.id, new Date().toISOString(), expires, dayKeyNow]);
  });

  const firstEver = !(await db.get("SELECT id FROM user_plans WHERE user_id = ? AND id != (SELECT MAX(id) FROM user_plans WHERE user_id = ?)", [req.userId, req.userId]));
  if (firstEver) await onFirstPlan(req.userId, plan);

  await logActivity('plan', user, `adquirió el plan ${plan.name} (Nivel ${plan.level})`, Number(plan.price_usdt));
  await notify(req.userId, 'Plan activado', `${plan.name} activo hasta ${expires.slice(0, 10)}. ${plan.puzzles_per_day} puzzles diarios disponibles.`);

  res.json({ user: await getUserFull(req.userId), wallet: await getWallet(req.userId) });
});

module.exports = router;
