const db = require('../db');
const { dayKey, dayDiff, u2n } = require('./util');
const { getSetting } = require('./settings');
const { credit } = require('./ledger');
const { notify } = require('./activity');

// Ganancia diaria de los planes activos: se acredita por cada día transcurrido
// desde el último devengo, con tope a la vigencia del plan. Se ejecuta en dos
// momentos: al consultar la cuenta (devengo diferido) y en un ciclo interno del servidor.
async function accrueUser(userId) {
  const rows = await db.all(`
    SELECT up.id, up.last_accrual_day, up.expires_at, p.daily_profit_usdt, p.name, p.duration_days
    FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active'`, [userId]);
  for (const up of rows) {
    const today = dayKey(Number(await getSetting('daily_reset_hour_utc', 0)));
    const diff = dayDiff(up.last_accrual_day, today);
    if (diff <= 0) continue;
    const remainingDays = Math.max(0, dayDiff(today, up.expires_at.slice(0, 10)));
    const days = Math.min(diff, remainingDays);
    if (days <= 0) {
      await db.run("UPDATE user_plans SET status = 'expired' WHERE id = ? AND expires_at <= ?", [up.id, new Date().toISOString()]);
      continue;
    }
    const amountU = Number(up.daily_profit_usdt) * days;
    await credit(userId, 'daily_profit', amountU, {
      refType: 'user_plan',
      refId: up.id,
      description: `Ganancia diaria ${up.name} (${days} ${days === 1 ? 'día' : 'días'})`
    });
    await db.run('UPDATE user_plans SET last_accrual_day = ? WHERE id = ?', [today, up.id]);
    await notify(userId, 'Ganancia diaria acreditada', `${up.name}: +${u2n(amountU).toFixed(2)} USDT`);
  }
}

async function accrueAll() {
  const ids = await db.all("SELECT DISTINCT user_id AS id FROM user_plans WHERE status = 'active'");
  for (const r of ids) {
    try { await accrueUser(r.id); } catch (e) { console.error('accrue error', r.id, e.message); }
  }
}

module.exports = { accrueUser, accrueAll };
