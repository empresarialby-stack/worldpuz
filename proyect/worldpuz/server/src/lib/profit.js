const db = require('../db');
const { dayKey, nextDayStart, dayDiff, u2n } = require('./util');
const { getNumber } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { notify } = require('./activity');
const { activePlan } = require('./plans');
const { tellAdmins } = require('./admin-events');

const WARN_MS = 3 * 86400000; // aviso tres días antes de que termine el plan

// Monedas diarias del plan: se acreditan por cada día transcurrido hasta el fin
// de la vigencia, al consultar la cuenta y en un ciclo interno del servidor.
async function accrueUser(userId) {
  const plan = await db.tx(async () => {
    await lockUser(userId);
    const up = await db.get(`
      SELECT up.id, up.last_accrual_day, up.expires_at, up.expiry_warned, up.daily_coins, up.change, up.change_at, up.change_warned, p.name
      FROM user_plans up JOIN plans p ON p.id = up.plan_id
      WHERE up.user_id = ? AND up.status = 'active'`, [userId]);
    if (!up) return null;
    const today = dayKey(await getNumber('daily_reset_hour_utc'));
    const now = Date.now();
    // Un cambio de la administración que ya toca: se paga hasta ese día y después se aplica.
    const change = up.change && Date.parse(up.change_at) <= now && up.change_at < up.expires_at ? JSON.parse(up.change) : null;
    const lastDay = [today, up.expires_at.slice(0, 10), ...(change ? [up.change_at.slice(0, 10)] : [])].sort()[0];
    const days = dayDiff(up.last_accrual_day, lastDay);
    const amountU = Number(up.daily_coins) * Math.max(0, days);
    if (days > 0) await db.run('UPDATE user_plans SET last_accrual_day = ? WHERE id = ?', [lastDay, up.id]);
    if (amountU > 0) {
      await credit(userId, 'daily_profit', amountU, {
        currency: 'CPZ', refType: 'user_plan', refId: up.id,
        description: `Monedas diarias de ${up.name} (${days} ${days === 1 ? 'día' : 'días'})`
      });
    }
    const ends = Date.parse(up.expires_at);
    const ended = ends <= now;
    const endsSoon = !ended && !up.expiry_warned && ends - now <= WARN_MS;
    if (change) {
      if (change.action === 'remove') {
        await db.run("UPDATE user_plans SET status = 'removed', expires_at = change_at, change = NULL WHERE id = ?", [up.id]);
        if (change.refundU > 0) await credit(userId, 'admin_adjustment', change.refundU, { currency: 'USDT', refType: 'user_plan', refId: up.id, description: `Devolución del plan ${up.name}` });
      } else {
        await db.run(`UPDATE user_plans SET plan_id = ?, puzzles_per_day = ?, reward_coins = ?, daily_coins = ?, expires_at = ?,
          expiry_warned = 0, change = NULL, change_at = NULL, change_warned = 0 WHERE id = ?`,
        [change.planId, change.puzzlesPerDay, change.rewardU, change.dailyU, change.expiresAt, up.id]);
      }
      return { name: up.name, amountU, change };
    }
    const changeSoon = up.change && !up.change_warned && Date.parse(up.change_at) - now <= 86400000 ? JSON.parse(up.change) : null;
    if (changeSoon) await db.run('UPDATE user_plans SET change_warned = 1 WHERE id = ?', [up.id]);
    if (ended) await db.run("UPDATE user_plans SET status = 'expired' WHERE id = ?", [up.id]);
    if (endsSoon) await db.run('UPDATE user_plans SET expiry_warned = 1 WHERE id = ?', [up.id]);
    return { name: up.name, amountU, changeSoon, ended, endsSoon, date: up.expires_at.slice(0, 10).split('-').reverse().join('/') };
  });
  if (!plan) return;
  if (plan.amountU > 0) await notify(userId, 'Pago diario de tu plan', `+${u2n(plan.amountU)} CPZ del plan ${plan.name}`, 'payment');
  if (plan.change?.action === 'remove') await notify(userId, 'Tu plan se ha retirado', `${plan.name} ya no está activo.${plan.change.refundU > 0 ? ` Recibiste ${u2n(plan.change.refundU).toFixed(2)} USDT de devolución.` : ''}`, 'payment');
  if (plan.change?.action === 'adjust') await notify(userId, 'Tu plan ha cambiado', `Ahora tienes ${plan.change.planName}: ${describe(plan.change)}.`, 'payment');
  if (plan.change) tellAdmins('plans');
  if (plan.changeSoon) await notify(userId, plan.changeSoon.action === 'remove' ? 'Mañana se retira tu plan' : 'Mañana cambia tu plan', `Es el cambio de ${plan.name} que te avisamos. Lo ves en Planes.`, 'payment');
  if (plan.endsSoon) await notify(userId, 'Tu plan termina pronto', `${plan.name} termina el ${plan.date}. Después puedes elegir otro plan.`, 'payment');
  if (plan.ended) await notify(userId, 'Tu plan ha terminado', `${plan.name} terminó el ${plan.date}. Puedes elegir otro cuando quieras.`, 'payment');
}

const date = (iso) => iso.slice(0, 10).split('-').reverse().join('/');
const describe = (c) => `${c.puzzlesPerDay} puzzles al día, ${u2n(c.rewardU)} CPZ por puzzle y ${u2n(c.dailyU)} CPZ diarios, hasta el ${date(c.expiresAt)}`;

// Aplica a su hora los cambios de plan, aunque el usuario no entre.
async function applyChanges() {
  const soon = new Date(Date.now() + 86400000).toISOString();
  const rows = await db.all(`SELECT user_id AS id FROM user_plans WHERE status = 'active' AND change IS NOT NULL
    AND (change_at <= ? OR (change_warned = 0 AND change_at <= ?))`, [new Date().toISOString(), soon]);
  for (const r of rows) {
    try { await accrueUser(r.id); } catch (e) { console.error('[worldpuz] cambio de plan', r.id, e); }
  }
}

// Cuándo llega el próximo pago diario del plan, o null si no queda ninguno.
async function nextPayment(userId) {
  const plan = await activePlan(userId);
  if (!plan || !Number(plan.daily_coins)) return null;
  const hour = await getNumber('daily_reset_hour_utc');
  const at = new Date(nextDayStart(hour));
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

module.exports = { applyChanges, describe, date, accrueUser, accrueAll, nextPayment };
