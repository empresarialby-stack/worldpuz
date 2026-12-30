const db = require('../db');
const { dayKey, dayDiff, u2n } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { notify } = require('./activity');

// Monedas diarias del plan: se acreditan por cada día transcurrido hasta el fin
// de la vigencia, al consultar la cuenta y en un ciclo interno del servidor.
async function accrueUser(userId) {
  const paid = await db.tx(async () => {
    await lockUser(userId);
    const up = await db.get(`
      SELECT up.id, up.last_accrual_day, up.expires_at, p.daily_coins, p.name
      FROM user_plans up JOIN plans p ON p.id = up.plan_id
      WHERE up.user_id = ? AND up.status = 'active'`, [userId]);
    if (!up) return null;
    const today = dayKey(await getNumber('daily_reset_hour_utc'));
    const lastDay = up.expires_at.slice(0, 10) < today ? up.expires_at.slice(0, 10) : today;
    const days = dayDiff(up.last_accrual_day, lastDay);
    const amountU = Number(up.daily_coins) * Math.max(0, days);
    if (days > 0) await db.run('UPDATE user_plans SET last_accrual_day = ? WHERE id = ?', [lastDay, up.id]);
    if (amountU > 0) {
      await credit(userId, 'daily_profit', amountU, {
        currency: 'CPZ', refType: 'user_plan', refId: up.id,
        description: `Monedas diarias de ${up.name} (${days} ${days === 1 ? 'día' : 'días'})`
      });
    }
    if (up.expires_at <= new Date().toISOString()) {
      await db.run("UPDATE user_plans SET status = 'expired' WHERE id = ?", [up.id]);
    }
    return amountU > 0 ? { name: up.name, amountU } : null;
  });
  if (paid) await notify(userId, 'Monedas diarias acreditadas', `${paid.name}: +${u2n(paid.amountU).toFixed(2)} CPZ`);
}

async function accrueAll() {
  const ids = await db.all("SELECT DISTINCT user_id AS id FROM user_plans WHERE status = 'active'");
  for (const r of ids) {
    try { await accrueUser(r.id); } catch (e) { console.error('accrue error', r.id, e.message); }
  }
}

module.exports = { accrueUser, accrueAll };
