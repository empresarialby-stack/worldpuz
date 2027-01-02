const db = require('../db');
const cfg = require('../config');

// Ajustes de la plataforma (tabla settings, clave/valor, editables desde el panel).
// Los importes *_coins están en CoinsPuzz y los *_usdt en USDT.
const DEFAULTS = {
  coin_name: 'CoinsPuzz',
  coin_symbol: 'CPZ',
  coin_value_usdt: '0.01',
  swap_enabled: '1',
  swap_min_coins: '100',
  swap_fee_pct: '0',
  ad_seconds: '5',
  puzzle_ad_for_plans: '0',
  adwall_enabled: '1', // solo vale con las claves de una red en el servidor (lib/adwall.js)
  adwall_fallback_minutes: '10', // 0: sin tarea de la red no se canjea
  roulette_enabled: '0', // apagada desde que la sustituyen las tareas; se abre en el panel
  roulette_free_spins: '1',
  roulette_plan_spins: '2',
  roulette_ad_for_plans: '1',
  streak_enabled: '1',
  streak_ad: '1', // pide un anuncio o una tarea para cobrar la racha
  streak_step_coins: '1', // el día 1 paga esto, el 2 el doble… hasta siete veces el día 7
  telegram_url: '', // grupos: su botón sale en el perfil cuando hay enlace
  whatsapp_url: '',
  deposits_enabled: '0', // los abre el administrador desde Finanzas
  min_deposit_usdt: '5',
  min_withdrawal_usdt: '10',
  withdrawal_fee_pct: '2',
  daily_reset_hour_utc: '0',
  free_daily_puzzles: '2',
  free_puzzle_reward_coins: '1',
  puzzle_bonus_coins: '0',
  puzzle_time_seconds: '90',
  min_game_seconds: '2',
  game_time_grace_seconds: '2',
  bonus_registration_coins: '50',
  bonus_registration_release: 'on_first_plan', // immediate | on_first_plan
  bonus_first_plan_pct: '5',
  commission_puzzle_pct: '1', // de cada puzzle que el invitado resuelve con plan
  referral_approved_coins: '1', // para quien invita, cuando su invitado es válido
  referral_valid_days: '3', // días con algún puzzle resuelto para ganar el giro
  referral_valid_spins: '1',
  // Sin direcciones: los depósitos se activan cuando el administrador pone las suyas.
  deposit_networks: JSON.stringify([
    { key: 'TRC20', name: 'Tron (TRC-20)', address: '', feeNote: '≈ 1 USDT' },
    { key: 'BEP20', name: 'BNB Smart Chain (BEP-20)', address: '', feeNote: '≈ 0.8 USDT' },
    { key: 'ERC20', name: 'Ethereum (ERC-20)', address: '', feeNote: '≈ 5 USDT' }
  ]),
  withdraw_networks: JSON.stringify([
    { key: 'TRC20', name: 'Tron (TRC-20)' },
    { key: 'BEP20', name: 'BNB Smart Chain (BEP-20)' },
    { key: 'ERC20', name: 'Ethereum (ERC-20)' }
  ]),
  payment_methods: '[]',
  // Las tres de Google solo valen si el servidor tiene GOOGLE_CLIENT_ID.
  google_only_signup: '0',
  google_confirm: '1', // quien se registró a mano confirma su Google antes de jugar, ganar o mover dinero
  google_to_withdraw: '1',
  email_code: '1', // solo vale con el envío de correos configurado (lib/mailer.js)
  one_account_per_device: '1',
  support_email: 'soporte@worldpuzz.com',
  // Salen en las páginas de privacidad y términos. Sin correo propio se usa el de soporte.
  legal_name: '',
  legal_email: ''
};

// Límites de los ajustes numéricos: [mínimo, máximo].
const NUMERIC = {
  coin_value_usdt: [0.000001, 1000],
  swap_min_coins: [0, 1e9], swap_fee_pct: [0, 100], ad_seconds: [0, 120], adwall_fallback_minutes: [0, 1440],
  roulette_free_spins: [0, 100], roulette_plan_spins: [0, 100],
  streak_step_coins: [0.01, 1e5],
  min_deposit_usdt: [0, 1e6], min_withdrawal_usdt: [0, 1e6], withdrawal_fee_pct: [0, 100],
  daily_reset_hour_utc: [0, 23], free_daily_puzzles: [0, 1000],
  free_puzzle_reward_coins: [0, 1e6], puzzle_bonus_coins: [0, 1e6],
  puzzle_time_seconds: [10, 3600], min_game_seconds: [0, 60], game_time_grace_seconds: [0, 60],
  bonus_registration_coins: [0, 1e6], bonus_first_plan_pct: [0, 100], commission_puzzle_pct: [0, 100],
  referral_approved_coins: [0, 1e6], referral_valid_days: [1, 365], referral_valid_spins: [0, 100]
};

async function getSetting(key, fallback = undefined) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  if (row !== undefined) return row.value;
  if (DEFAULTS[key] !== undefined) return DEFAULTS[key];
  return fallback;
}

const getNumber = async (key) => Number(await getSetting(key));
const isOn = async (key) => (await getSetting(key)) === '1';

// Lo que se exige de Google ahora mismo. Sin ID de cliente no se puede exigir nada.
async function googleRules() {
  const ready = !!cfg.googleClientId;
  return { clientId: cfg.googleClientId || null, onlySignup: ready && await isOn('google_only_signup'), toWithdraw: ready && await isOn('google_to_withdraw'), toPlay: ready && await isOn('google_confirm') };
}

async function getSettings() {
  const rows = await db.all('SELECT key, value FROM settings');
  const map = { ...DEFAULTS };
  for (const r of rows) if (r.key in DEFAULTS) map[r.key] = r.value;
  return map;
}

async function setSetting(key, value) {
  await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, String(value)]);
}

// Datos públicos de la moneda de la página.
async function getCoin() {
  return { name: await getSetting('coin_name'), symbol: await getSetting('coin_symbol'), value: await getNumber('coin_value_usdt') };
}

module.exports = { getSetting, getNumber, isOn, googleRules, getSettings, setSetting, getCoin, DEFAULTS, NUMERIC };
