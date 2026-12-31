const db = require('../db');
const { n2u, u2n } = require('./util');
const { getNumber, isOn } = require('./settings');

// Plan vigente del usuario (como máximo uno: lo garantiza user_plans_one_active),
// con las condiciones que tenía al comprarlo.
async function activePlan(userId) {
  return db.get(`
    SELECT up.id AS user_plan_id, up.expires_at, p.id, p.level, p.name, up.puzzles_per_day, up.reward_coins, up.daily_coins, up.change, up.change_at
    FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' AND up.expires_at > ?`, [userId, new Date().toISOString()]);
}

// Cambio pendiente de un plan, tal como se le enseña a su dueño y al panel.
function changeView(up) {
  if (!up.change) return null;
  const c = JSON.parse(up.change);
  return {
    at: up.change_at, action: c.action, reason: c.reason, refund: u2n(c.refundU),
    ...(c.action === 'adjust' && { planId: c.planId, planName: c.planName, puzzlesPerDay: c.puzzlesPerDay, rewardCoins: u2n(c.rewardU), dailyCoins: u2n(c.dailyU), expiresAt: c.expiresAt })
  };
}

// Lo que influye en el total de un plan además de sus propios importes: el valor de la
// moneda, el extra por puzzle y las tiradas de ruleta que da de más, a su premio medio.
async function returnContext() {
  const { avg } = await db.get('SELECT COALESCE(SUM(coins * weight)::float / NULLIF(SUM(weight), 0), 0) AS avg FROM roulette_prizes WHERE active = 1 AND weight > 0');
  const extraSpins = await isOn('roulette_enabled')
    ? Math.max(0, await getNumber('roulette_plan_spins') - await getNumber('roulette_free_spins')) : 0;
  return { coinValue: await getNumber('coin_value_usdt'), bonus: await getNumber('puzzle_bonus_coins'), extraSpins, spinCoins: extraSpins * u2n(avg) };
}

// Un plan de 30 días toca 31 días de juego: el de la compra y el del vencimiento.
const playDays = (p) => p.duration_days + 1;

// Total que devuelve un plan completo a quien resuelve todos sus puzzles.
function planReturn(p, ctx) {
  const coins = u2n(p.daily_coins) * p.duration_days
    + ((u2n(p.reward_coins) + ctx.bonus) * p.puzzles_per_day + ctx.spinCoins) * playDays(p);
  const usdt = coins * ctx.coinValue;
  return { coins: Math.round(coins * 10) / 10, usdt: Math.round(usdt * 100) / 100, pct: Math.round(usdt / u2n(p.price_usdt) * 100) };
}

// Importes para que un plan devuelva `pct` % de su precio, sin pasarse. Conserva la
// proporción entre el pago diario y el pago por puzzle; redondea a décimas de moneda.
function amountsFor(p, ctx, pct) {
  const tenth = (n) => Math.max(0, Math.floor(n * 10 + 1e-6) / 10);
  const plays = p.puzzles_per_day * playDays(p);
  const own = u2n(p.price_usdt) * pct / 100 / ctx.coinValue - ctx.bonus * plays - ctx.spinCoins * playDays(p);
  const now = u2n(p.daily_coins) * p.duration_days + u2n(p.reward_coins) * plays;
  const reward = now > 0 ? tenth(u2n(p.reward_coins) * own / now) : 0;
  return { rewardU: n2u(reward), dailyU: n2u(tenth((own - reward * plays) / p.duration_days)) };
}

module.exports = { activePlan, changeView, returnContext, planReturn, amountsFor };
