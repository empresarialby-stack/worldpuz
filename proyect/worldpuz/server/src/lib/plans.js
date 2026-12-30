const db = require('../db');
const { u2n } = require('./util');

// Plan vigente del usuario (como máximo uno: lo garantiza user_plans_one_active).
async function activePlan(userId) {
  return db.get(`
    SELECT up.id AS user_plan_id, up.expires_at, p.id, p.level, p.name, p.puzzles_per_day, p.reward_coins, p.daily_coins
    FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' AND up.expires_at > ?`, [userId, new Date().toISOString()]);
}

// Total que devuelve un plan completo, en USDT al valor actual de la moneda.
function planReturn(p, coinValue) {
  const coins = u2n(p.daily_coins) * p.duration_days + u2n(p.reward_coins) * p.puzzles_per_day * p.duration_days;
  return { coins, usdt: coins * coinValue, pct: Math.round(coins * coinValue / u2n(p.price_usdt) * 100) };
}

module.exports = { activePlan, planReturn };
