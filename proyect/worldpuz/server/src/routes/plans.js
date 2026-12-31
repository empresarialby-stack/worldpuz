const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { u2n, badRequest, dayKey } = require('../lib/util');
const { getNumber } = require('../lib/settings');
const { debit, lockUser } = require('../lib/ledger');
const { activePlan, planReturn, returnContext } = require('../lib/plans');
const { getUserFull, getWallet } = require('../lib/users');
const { onFirstPlan } = require('../lib/referrals');
const { logActivity, notify } = require('../lib/activity');
const { accrueUser } = require('../lib/profit');
const { tellAdmins } = require('../lib/admin-events');

const router = express.Router();

router.get('/', async (req, res) => {
  const rows = await db.all('SELECT * FROM plans WHERE active = 1 AND archived = 0 ORDER BY level');
  const ctx = await returnContext();
  res.json(rows.map(p => ({
    id: p.id, level: p.level, name: p.name, price: u2n(p.price_usdt),
    dailyCoins: u2n(p.daily_coins), rewardCoins: u2n(p.reward_coins),
    puzzlesPerDay: p.puzzles_per_day, durationDays: p.duration_days,
    returns: planReturn(p, ctx), extraSpins: ctx.extraSpins
  })));
});

// Un usuario tiene un solo plan. Comprar uno superior cierra el anterior sin
// devolución. Todo ocurre en una transacción: si falta saldo, conserva el que tenía.
router.post('/:id/purchase', auth, async (req, res) => {
  await accrueUser(req.userId);
  const { user, plan, replaced, expires } = await db.tx(async () => {
    const user = await lockUser(req.userId);
    const plan = await db.get('SELECT * FROM plans WHERE id = ? AND active = 1 AND archived = 0', [Number(req.params.id) || 0]);
    if (!plan) throw badRequest('El plan no está disponible', 'PLAN_INACTIVE');
    const current = await activePlan(req.userId);
    if (current && current.level >= plan.level) {
      throw badRequest(`Ya tienes el plan ${current.name} (nivel ${current.level}). Solo puedes cambiar a un nivel superior.`, 'PLAN_DOWNGRADE');
    }
    const isFirst = !(await db.get('SELECT 1 AS x FROM user_plans WHERE user_id = ? AND assigned = 0 LIMIT 1', [req.userId]));

    await db.run("UPDATE user_plans SET status = 'replaced' WHERE user_id = ? AND status = 'active'", [req.userId]);
    await debit(req.userId, 'plan_purchase', Number(plan.price_usdt), { refType: 'plan', refId: plan.id, description: `Plan ${plan.name} (nivel ${plan.level})` });
    const now = new Date();
    const expires = new Date(now.getTime() + plan.duration_days * 86400000).toISOString();
    await db.run(`INSERT INTO user_plans (user_id, plan_id, started_at, expires_at, last_accrual_day, status, puzzles_per_day, reward_coins, daily_coins)
                  VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [req.userId, plan.id, now.toISOString(), expires, dayKey(await getNumber('daily_reset_hour_utc')),
        plan.puzzles_per_day, plan.reward_coins, plan.daily_coins]);
    if (isFirst) await onFirstPlan(req.userId, plan);
    return { user, plan, expires, replaced: current ? current.name : null };
  });

  await logActivity('plan', user, `adquirió el plan ${plan.name} (nivel ${plan.level})`, Number(plan.price_usdt), 'USDT');
  tellAdmins('plans', 'Plan comprado', `${user.username}: ${plan.name} por ${u2n(plan.price_usdt)} USDT`);
  await notify(req.userId, 'Plan activado',
    `${plan.name} activo hasta el ${expires.slice(0, 10).split('-').reverse().join('/')}, con ${plan.puzzles_per_day} puzzles al día.${replaced ? ` Sustituye a ${replaced}.` : ''}`, 'account');
  res.json({ user: await getUserFull(req.userId), wallet: await getWallet(req.userId) });
});

module.exports = router;
