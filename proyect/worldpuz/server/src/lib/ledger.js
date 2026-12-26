const db = require('../db');
const { dayKey } = require('./util');
const { getSetting } = require('./settings');

// Contabilidad: todo movimiento de saldo pasa por aquí.
// Cada operación actualiza la wallet, agrega los acumuladores correspondientes
// y registra una fila en `transactions` con el saldo resultante (libro mayor).
// Si se ejecutan dentro de db.tx(), usan automáticamente la misma conexión.
const AGG = {
  deposit:        { totalDeposited: true },
  withdrawal:     { totalWithdrawn: true },
  plan_purchase:  {},
  puzzle_reward:  { totalEarned: true },
  puzzle_bonus:   { totalEarned: true },
  daily_profit:   { totalEarned: true },
  referral_bonus: { totalBonus: true },
  admin_adjustment: {}
};

const COLS = {
  totalEarned: 'total_earned_usdt',
  totalDeposited: 'total_deposited_usdt',
  totalWithdrawn: 'total_withdrawn_usdt',
  totalBonus: 'total_bonus_usdt'
};

async function ensureWallet(userId) {
  await db.run('INSERT INTO wallets (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING', [userId]);
}

async function _apply(userId, signedAmountU, type, refType, refId, description) {
  await ensureWallet(userId);
  const w = await db.get('SELECT available_usdt FROM wallets WHERE user_id = ?', [userId]);
  const before = Number(w.available_usdt);
  const after = before + signedAmountU;
  if (after < 0) {
    const e = new Error('Saldo insuficiente');
    e.code = 'INSUFFICIENT_FUNDS';
    e.status = 400;
    throw e;
  }
  const agg = AGG[type] || {};
  let sql = 'UPDATE wallets SET available_usdt = ?, updated_at = ?';
  const params = [after, new Date().toISOString()];
  for (const [key, col] of Object.entries(COLS)) {
    if (agg[key]) { sql += `, ${col} = ${col} + ?`; params.push(Math.abs(signedAmountU)); }
  }
  sql += ' WHERE user_id = ?';
  params.push(userId);
  await db.run(sql, params);
  await db.run(`INSERT INTO transactions (user_id, type, amount_usdt, balance_after_usdt, reference_type, reference_id, description, day_key)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, type, signedAmountU, after, refType || null, refId || null, description || '',
      dayKey(Number(await getSetting('daily_reset_hour_utc', 0)))]);
  return after;
}

const credit = (userId, type, amountU, opt = {}) =>
  _apply(userId, Math.abs(amountU), type, opt.refType, opt.refId, opt.description);

const debit = (userId, type, amountU, opt = {}) =>
  _apply(userId, -Math.abs(amountU), type, opt.refType, opt.refId, opt.description);

module.exports = { credit, debit, ensureWallet };
