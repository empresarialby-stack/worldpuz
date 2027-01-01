const db = require('../db');
const { dayKey } = require('./util');
const { getNumber } = require('./settings');
const { sendToUser } = require('../ws');

// Contabilidad: todo movimiento de saldo pasa por aquí y deja una fila en
// `transactions`. Hay dos saldos: USDT (depósitos, planes, retiros) y CPZ
// (la moneda de la página). La fila de la billetera se bloquea mientras se
// actualiza, así dos movimientos simultáneos no se pisan.
const BALANCE = { USDT: 'available_usdt', CPZ: 'available_coins' };

// Acumuladores que suma cada tipo de movimiento.
const TOTALS = {
  deposit: ['total_deposited_usdt'],
  withdrawal: ['total_withdrawn_usdt'],
  puzzle_reward: ['total_earned_coins'],
  puzzle_bonus: ['total_earned_coins'],
  daily_profit: ['total_earned_coins'],
  roulette: ['total_earned_coins'],
  task: ['total_earned_coins'],
  streak: ['total_earned_coins'],
  ad_task: ['total_earned_coins'],
  event_prize: ['total_earned_coins'],
  ranking_prize: ['total_earned_coins'],
  referral_bonus: ['total_earned_coins', 'total_bonus_coins']
};

async function ensureWallet(userId) {
  await db.run('INSERT INTO wallets (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING', [userId]);
}

// Serializa las operaciones de un mismo usuario. Usar dentro de db.tx().
async function lockUser(userId) {
  return db.get('SELECT id, username, status FROM users WHERE id = ? FOR UPDATE', [userId]);
}

function apply(userId, signedU, type, { currency = 'USDT', refType, refId, description } = {}) {
  return db.tx(async () => {
    const col = BALANCE[currency];
    await ensureWallet(userId);
    const w = await db.get(`SELECT ${col} AS balance FROM wallets WHERE user_id = ? FOR UPDATE`, [userId]);
    const after = Number(w.balance) + signedU;
    if (after < 0) {
      throw Object.assign(new Error('Saldo insuficiente'), { code: 'INSUFFICIENT_FUNDS', status: 400 });
    }
    const totals = (TOTALS[type] || []).filter(t => t.endsWith(currency === 'CPZ' ? '_coins' : '_usdt'));
    await db.run(
      `UPDATE wallets SET ${col} = ?, updated_at = ?${totals.map(t => `, ${t} = ${t} + ?`).join('')} WHERE user_id = ?`,
      [after, new Date().toISOString(), ...totals.map(() => Math.abs(signedU)), userId]);
    await db.run(`INSERT INTO transactions (user_id, type, amount_usdt, balance_after_usdt, currency, reference_type, reference_id, description, day_key)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, type, signedU, after, currency, refType || null, refId || null, description || '',
        dayKey(await getNumber('daily_reset_hour_utc'))]);
    db.afterCommit(() => sendToUser(userId, 'changed', { topic: 'me' })); // su saldo se ve al momento
    return after;
  });
}

const credit = (userId, type, amountU, opt) => apply(userId, Math.abs(amountU), type, opt);
const debit = (userId, type, amountU, opt) => apply(userId, -Math.abs(amountU), type, opt);

module.exports = { credit, debit, ensureWallet, lockUser };
