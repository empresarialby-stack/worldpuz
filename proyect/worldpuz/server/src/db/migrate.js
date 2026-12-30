const crypto = require('crypto');
const db = require('./index');
const cfg = require('../config');
const { getSetting, setSetting } = require('../lib/settings');
const { isPlaceholder, parseList } = require('../lib/deposits');

// Migraciones de datos que se ejecutan una sola vez (o son inofensivas si se repiten).

// Pasa a CoinsPuzz los importes configurados en USDT, usando el valor de la moneda.
async function migrateCoins() {
  const value = Number(await getSetting('coin_value_usdt'));

  // Los planes nuevos ya traen sus importes en monedas; esto convierte los antiguos.
  await db.run(`UPDATE plans SET
      reward_coins = COALESCE(reward_coins, ROUND(reward_per_puzzle_usdt / ?::numeric)),
      daily_coins  = COALESCE(daily_coins,  ROUND(daily_profit_usdt / ?::numeric))
    WHERE reward_coins IS NULL OR daily_coins IS NULL`, [value, value]);

  if (await db.get("SELECT 1 AS x FROM settings WHERE key = 'migrated_coins_v1'")) return;

  const RENAMED = {
    free_puzzle_reward_usdt: 'free_puzzle_reward_coins',
    puzzle_bonus_usdt: 'puzzle_bonus_coins',
    bonus_registration_usdt: 'bonus_registration_coins'
  };
  for (const [oldKey, newKey] of Object.entries(RENAMED)) {
    const old = await db.get('SELECT value FROM settings WHERE key = ?', [oldKey]);
    if (old) {
      await setSetting(newKey, Math.round(Number(old.value) / value * 1e4) / 1e4);
      await db.run('DELETE FROM settings WHERE key = ?', [oldKey]);
    }
  }
  // Conserva el ranking: lo ganado antes en USDT cuenta como su equivalente en monedas.
  // El saldo USDT disponible no se toca.
  await db.run(`UPDATE wallets SET
    total_earned_coins = total_earned_coins + ROUND((total_earned_usdt + total_bonus_usdt) / ?::numeric),
    total_bonus_coins  = total_bonus_coins  + ROUND(total_bonus_usdt / ?::numeric)`, [value, value]);
  await setSetting('migrated_coins_v1', new Date().toISOString());
}

// Un solo plan activo por usuario: conserva el último comprado y lo garantiza la base.
async function enforceSinglePlan() {
  await db.run(`UPDATE user_plans up SET status = 'replaced'
    WHERE status = 'active' AND EXISTS (
      SELECT 1 FROM user_plans newer WHERE newer.user_id = up.user_id AND newer.status = 'active' AND newer.id > up.id)`);
  await db.run("CREATE UNIQUE INDEX IF NOT EXISTS user_plans_one_active ON user_plans(user_id) WHERE status = 'active'");
}

// Si falta JWT_SECRET (o es el de ejemplo) se genera uno propio y se guarda en la base.
async function ensureJwtSecret() {
  if (!cfg.jwtSecretIsDefault) return;
  await db.run("INSERT INTO app_secrets (key, value) VALUES ('jwt', ?) ON CONFLICT (key) DO NOTHING", [crypto.randomBytes(48).toString('hex')]);
  cfg.jwtSecret = (await db.get("SELECT value FROM app_secrets WHERE key = 'jwt'")).value;
}

// Reinicio pedido para el lanzamiento: borra usuarios y actividad una sola vez.
// Conserva administradores, planes, puzzles, ruleta, anuncios y ajustes. Antes guarda
// una copia de cada tabla en el esquema RESET_BACKUP. Los ids no se reinician, para que
// una sesión antigua nunca coincida con una cuenta nueva.
const RESET_BACKUP = 'respaldo_lanzamiento';
const RESET_TABLES = [
  'users', 'user_plans', 'wallets', 'transactions', 'deposits', 'deposit_proofs', 'withdrawals', 'swaps',
  'game_sessions', 'game_results', 'roulette_spins', 'ad_views', 'referrals', 'referral_bonuses',
  'notifications', 'support_tickets', 'support_messages', 'activity_log', 'audit_logs'
];

async function resetForLaunch() {
  await db.tx(async () => {
    const first = await db.run("INSERT INTO settings (key, value) VALUES ('launch_reset_v1', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
    if (!first.changes) return;
    if (!(await db.get('SELECT 1 AS x FROM users LIMIT 1'))) return;
    await db.run(`LOCK TABLE ${RESET_TABLES.join(', ')} IN ACCESS EXCLUSIVE MODE`);
    await db.run(`CREATE SCHEMA ${RESET_BACKUP}`);
    for (const t of RESET_TABLES) await db.run(`CREATE TABLE ${RESET_BACKUP}.${t} AS TABLE public.${t}`);
    await db.run(`TRUNCATE ${RESET_TABLES.join(', ')}`); // sin CASCADE: falla si algo quedara fuera
    console.log(`[worldpuz] Lanzamiento: usuarios y actividad a cero (copia en ${RESET_BACKUP})`);
  });
}

// Vacía las direcciones de depósito de ejemplo para que nadie envíe dinero ahí.
async function clearExampleAddresses() {
  const list = parseList(await getSetting('deposit_networks'));
  if (!list.some(n => n.address && isPlaceholder(n.address))) return;
  await setSetting('deposit_networks', JSON.stringify(list.map(n => (isPlaceholder(n.address) ? { ...n, address: '' } : n))));
}

async function migrate() {
  await migrateCoins();
  await enforceSinglePlan();
  await ensureJwtSecret();
  await resetForLaunch();
  await clearExampleAddresses();
}

module.exports = { migrate };
