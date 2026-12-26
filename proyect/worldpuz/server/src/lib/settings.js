const db = require('../db');

// Ajustes de plataforma guardados en la tabla settings (clave/valor, editables desde el panel admin).
const DEFAULTS = {
  min_deposit_usdt: '5',
  min_withdrawal_usdt: '10',
  withdrawal_fee_pct: '2',
  daily_reset_hour_utc: '0',
  free_daily_puzzles: '2',
  free_puzzle_reward_usdt: '0.01',
  puzzle_bonus_usdt: '0',
  puzzle_time_seconds: '90',
  min_game_seconds: '2',
  game_time_grace_seconds: '2',
  bonus_registration_usdt: '0.5',
  bonus_registration_release: 'on_first_plan', // immediate | on_first_plan
  bonus_first_plan_pct: '5',
  commission_puzzle_pct: '10',
  deposit_networks: JSON.stringify([
    { key: 'TRC20', name: 'Tron (TRC-20)', address: 'TWorldpuzDEMO0000000000000000000001', feeNote: '≈ 1 USDT' },
    { key: 'BEP20', name: 'BNB Smart Chain (BEP-20)', address: '0xWorldpuzDEMO0000000000000000000001', feeNote: '≈ 0.8 USDT' },
    { key: 'ERC20', name: 'Ethereum (ERC-20)', address: '0xWorldpuzDEMO0000000000000000000002', feeNote: '≈ 5 USDT' }
  ]),
  withdraw_networks: JSON.stringify([
    { key: 'TRC20', name: 'Tron (TRC-20)' },
    { key: 'BEP20', name: 'BNB Smart Chain (BEP-20)' },
    { key: 'ERC20', name: 'Ethereum (ERC-20)' }
  ]),
  payment_methods: JSON.stringify([
    { key: 'binance', name: 'Binance Pay', details: 'Transferencia interna Binance (ID: 123456789)', active: 1 },
    { key: 'tarjeta', name: 'Tarjeta de crédito/débito', details: 'Procesado por el equipo de pagos; solicita instrucciones a soporte.', active: 1 }
  ]),
  support_email: 'soporte@worldpuz.com',
  site_url: 'https://worldpuz.com',
  withdrawal_goal_note: 'TRC-20'
};

async function getSetting(key, fallback = undefined) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  if (row !== undefined) return row.value;
  if (fallback !== undefined) return fallback;
  return DEFAULTS[key];
}

async function getSettings() {
  const rows = await db.all('SELECT key, value FROM settings');
  const map = { ...DEFAULTS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

async function setSetting(key, value) {
  await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, String(value)]);
}

module.exports = { getSetting, getSettings, setSetting, DEFAULTS };
