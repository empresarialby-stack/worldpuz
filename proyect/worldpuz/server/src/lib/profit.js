const db = require('../db');
const { dayKey, dayDiff, u2n } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { notify } = require('./activity');
const { activePlan } = require('./plans');

const WARN_MS = 3 * 86400000; // aviso tres días antes de que termine el plan

// Monedas diarias del plan: se acreditan por cada día transcurrido hasta el fin
// de la vigencia, al consultar la cuenta y en un ciclo interno del servidor.
async function accrueUser(userId) {
  const plan = await db.tx(async () => {
    await lockUser(userId);
    const up = await db.get(`
      SELECT up.id, up.last_accrual_day, up.expires_at, up.expiry_warned, p.daily_coins, p.name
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
    const now = Date.now();
    const ends = Date.parse(up.expires_at);
    const ended = ends <= now;
    const endsSoon = !ended && !up.expiry_warned && ends - now <= WARN_MS;
    if (ended) await db.run("UPDATE user_plans SET status = 'expired' WHERE id = ?", [up.id]);
    if (endsSoon) await db.run('UPDATE user_plans SET expiry_warned = 1 WHERE id = ?', [up.id]);
    return { name: up.name, amountU, ended, endsSoon, date: up.expires_at.slice(0, 10).split('-').reverse().join('/') };
  });
  if (!plan) return;
  if (plan.amountU > 0) await notify(userId, 'Pago diario de tu plan', `+${u2n(plan.amountU)} CPZ del plan ${plan.name}`, 'payment');
  if (plan.endsSoon) await notify(userId, 'Tu plan termina pronto', `${plan.name} termina el ${plan.date}. Después puedes elegir otro plan.`, 'payment');
  if (plan.ended) await notify(userId, 'Tu plan ha terminado', `${plan.name} terminó el ${plan.date}. Puedes elegir otro cuando quieras.`, 'payment');
}

// Cuándo llega el próximo pago diario del plan, o null si no queda ninguno.
async function nextPayment(userId) {
  const plan = await activePlan(userId);
  if (!plan || !Number(plan.daily_coins)) return null;
  const hour = await getNumber('daily_reset_hour_utc');
  const at = new Date(Date.parse(`${dayKey(hour)}T00:00:00Z`) + (24 + hour) * 3600 * 1000);
  const payDay = new Date(at.getTime() - hour * 3600 * 1000).toISOString().slice(0, 10);
  if (payDay > plan.expires_at.slice(0, 10)) return null;
  return { coins: u2n(plan.daily_coins), at: at.toISOString(), plan: plan.name, endsAt: plan.expires_at };
}

async function accrueAll() {
  const ids = await db.all("SELECT DISTINCT user_id AS id FROM user_plans WHERE status = 'active'");
  for (const r of ids) {
    try { await accrueUser(r.id); } catch (e) { console.error('accrue error', r.id, e.message); }
  }
}

module.exports = { accrueUser, accrueAll, nextPayment };
