const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./index');
const cfg = require('../config');
const { getSetting, setSetting, DEFAULTS } = require('../lib/settings');
const { returnContext, amountsFor } = require('../lib/plans');
const { permissionsOf } = require('../lib/team');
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

// Reinicios pedidos por Robert: borran usuarios y actividad, cada uno una sola vez. Conservan
// administradores, puzzles, tareas, ruleta, avisos públicos, ajustes y los eventos sin terminar. El segundo
// borra también los planes en venta (`extra`): los pone él desde el panel.
// Antes guardan una copia de cada tabla en el esquema indicado. Los ids no se reinician, para que una
// sesión antigua nunca coincida con una cuenta nueva.
const RESET_TABLES = [
  'users', 'user_photos', 'user_devices', 'duels', 'user_plans', 'wallets', 'transactions', 'deposits', 'deposit_proofs', 'withdrawals', 'swaps',
  'game_sessions', 'game_results', 'event_results', 'event_winners', 'ranking_rounds', 'ranking_winners', 'roulette_spins', 'ad_views', 'ad_tasks',
  'task_claims', 'streak_days', 'referrals', 'referral_bonuses', 'notifications', 'support_tickets', 'support_messages', 'email_codes', 'email_sends',
  'activity_log', 'audit_logs'
];
const ENDED_EVENTS = "status IN ('finished','cancelled')";

async function resetOnce(key, backup, extra = []) {
  const tables = [...RESET_TABLES, ...extra];
  await db.tx(async () => {
    const first = await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', [key, new Date().toISOString()]);
    if (!first.changes) return;
    if (!(await db.get('SELECT 1 AS x FROM users LIMIT 1'))) return;
    await db.run(`LOCK TABLE ${tables.join(', ')}, events IN ACCESS EXCLUSIVE MODE`);
    // Con dinero de alguien por resolver no se borra nada: el arranque falla y Render conserva la versión anterior.
    const { d, w } = await db.get(`SELECT (SELECT COUNT(*) FROM deposits WHERE status = 'pending') AS d,
      (SELECT COUNT(*) FROM withdrawals WHERE status NOT IN ('completed','rejected')) AS w`);
    if (d || w) throw new Error(`Reinicio detenido, no se ha borrado nada: hay ${d} depósitos y ${w} retiros sin resolver en Finanzas`);
    await db.run(`CREATE SCHEMA ${backup}`);
    for (const t of [...tables, 'events']) await db.run(`CREATE TABLE ${backup}.${t} AS TABLE public.${t}`);
    await db.run(`TRUNCATE ${tables.join(', ')}`); // sin CASCADE: falla si algo quedara fuera
    await db.run(`DELETE FROM events WHERE ${ENDED_EVENTS}`);
    if (extra.includes('plans')) await setSetting('plans_cleared', '1'); // para que seed.js no ponga los de ejemplo
    console.log(`[worldpuz] Usuarios y actividad a cero (copia en ${backup})`);
  });
}

// El correo de soporte de ejemplo usaba un dominio que no es de la web. Solo cambia si nadie lo tocó.
const fixSupportEmail = () => db.run("UPDATE settings SET value = ? WHERE key = 'support_email' AND value = 'soporte@worldpuz.com'", [DEFAULTS.support_email]);

// Vacía las direcciones de depósito de ejemplo para que nadie envíe dinero ahí.
async function clearExampleAddresses() {
  const list = parseList(await getSetting('deposit_networks'));
  if (!list.some(n => n.address && isPlaceholder(n.address))) return;
  await setSetting('deposit_networks', JSON.stringify(list.map(n => (isPlaceholder(n.address) ? { ...n, address: '' } : n))));
}

// La cuenta de administrador más antigua es la principal: tiene todo y no se puede quitar.
async function ensureOwner() {
  await db.run(`UPDATE admin_users SET role = 'owner'
    WHERE id = (SELECT MIN(id) FROM admin_users) AND NOT EXISTS (SELECT 1 FROM admin_users WHERE role = 'owner')`);
}

// Las compras anteriores guardan las condiciones con las que se hicieron.
async function snapshotPlans() {
  await db.run(`UPDATE user_plans up SET puzzles_per_day = p.puzzles_per_day, reward_coins = p.reward_coins, daily_coins = p.daily_coins
    FROM plans p WHERE p.id = up.plan_id AND up.daily_coins IS NULL`);
}

// Ajuste pedido por Robert: cada plan devuelve el 80 % de su precio, contando los pagos
// diarios, los puzzles y las tiradas extra. Una sola vez; después manda el panel.
const PLAN_RETURN_PCT = 80;
async function adjustPlans() {
  const first = await db.run("INSERT INTO settings (key, value) VALUES ('plans_return_v1', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
  if (!first.changes) return;
  const ctx = await returnContext();
  const plans = await db.all('SELECT * FROM plans WHERE archived = 0 ORDER BY level');
  for (const p of plans) {
    const { rewardU, dailyU } = amountsFor(p, ctx, PLAN_RETURN_PCT);
    await db.run('UPDATE plans SET reward_coins = ?, daily_coins = ? WHERE id = ?', [rewardU, dailyU, p.id]);
  }
  const { c } = await db.get("SELECT COUNT(*) AS c FROM user_plans WHERE status = 'active'");
  await db.run("INSERT INTO audit_logs (admin_name, action, entity, details) VALUES ('sistema', 'adjust_plans', 'plan', ?)",
    [`${plans.length} planes ajustados al ${PLAN_RETURN_PCT} %. Compras activas que conservan sus condiciones: ${c}`]);
}

// Un permiso nuevo se da una sola vez a los administradores que ya existían y pasan el
// filtro. A los moderadores no. Después manda Equipo.
async function grantOnce(key, permission, filter = () => true) {
  const first = await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', [key, new Date().toISOString()]);
  if (!first.changes) return;
  for (const a of await db.all("SELECT * FROM admin_users WHERE role = 'admin'")) {
    const has = permissionsOf(a);
    if (filter(has)) await db.run('UPDATE admin_users SET permissions = ? WHERE id = ?', [JSON.stringify([...new Set([...has, permission])]), a.id]);
  }
}

// Los invitados de antes de estas reglas: quien ya jugó queda aprobado, sin pago con
// efecto retroactivo, y quien ya sumaba en el ranking conserva su punto. Una sola vez.
async function migrateReferralSteps() {
  await db.tx(async () => {
    const first = await db.run("INSERT INTO settings (key, value) VALUES ('referral_steps_v1', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
    if (!first.changes) return;
    await db.run(`UPDATE referrals re SET ranked_at = validated_at,
      approved_at = (SELECT MIN(completed_at) FROM game_results g WHERE g.user_id = re.referee_id)`);
  });
}

// La contraseña inicial de antes está en el repositorio, que es público. Si una cuenta aún la usa,
// se cierran sus sesiones y ya no sirve para entrar. La cuenta de ADMIN_USERNAME recibe la de ADMIN_PASSWORD.
async function retirePublicPassword() {
  for (const a of await db.all('SELECT id, username, password_hash FROM admin_users')) {
    if (!await bcrypt.compare(cfg.publicAdminPassword, a.password_hash)) continue;
    const mine = cfg.adminPassword && a.username.toLowerCase() === cfg.adminUsername.toLowerCase();
    await db.run('UPDATE admin_users SET token_version = token_version + 1, password_hash = ? WHERE id = ?',
      [mine ? await bcrypt.hash(cfg.adminPassword, 10) : a.password_hash, a.id]);
    if (mine) console.log(`[worldpuz] ${a.username} usaba la contraseña pública: ahora entra con ADMIN_PASSWORD`);
    else console.warn(`[worldpuz] AVISO: ${a.username} usa la contraseña pública y no puede entrar. ${a.username.toLowerCase() === cfg.adminUsername.toLowerCase()
      ? 'Pon ADMIN_PASSWORD (10 caracteres o más) y vuelve a publicar' : 'Ponle otra en Equipo'}`);
  }
}

// Supabase publica las tablas de `public` en su propia API, y sin RLS las lee cualquiera que tenga
// la clave pública del proyecto. Aquí nadie usa esa API: con RLS y sin reglas queda cerrada. Este
// servidor es el dueño de las tablas, así que a él no le afecta.
async function closeDataApi() {
  const open = await db.all("SELECT quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user AND NOT rowsecurity");
  for (const { t } of open) await db.run(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
}

// Las cuentas creadas antes de este momento no quedan atadas a la regla de una por teléfono.
const startDeviceRule = () => db.run("INSERT INTO settings (key, value) VALUES ('device_rule_since', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);

// Pedido por Robert: las tareas sustituyen a la ruleta. Se apaga una sola vez; después manda el panel.
async function closeRoulette() {
  const first = await db.run("INSERT INTO settings (key, value) VALUES ('roulette_to_tasks_v1', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
  if (first.changes) await setSetting('roulette_enabled', '0');
}

// Reglas de invitados del 1 de enero de 2027. Quien ya contaba sigue contando, y la comisión pasa al
// 1 % de los puzzles con plan. Una sola vez; después manda el panel.
async function migrateGuestRules() {
  await db.tx(async () => {
    const first = await db.run("INSERT INTO settings (key, value) VALUES ('guest_rules_v2', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
    if (!first.changes) return;
    await db.run('UPDATE referrals SET day_done_at = ranked_at');
    await setSetting('commission_puzzle_pct', '1');
  });
}

// La web pasó de llamarse Worldpuz a Worldpuzz: también en las noticias ya publicadas. Una sola vez.
async function renameSite() {
  const first = await db.run("INSERT INTO settings (key, value) VALUES ('site_name_v2', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
  if (!first.changes) return;
  await db.run("UPDATE announcements SET title = regexp_replace(title, '\\mWorldpuz\\M', 'Worldpuzz', 'g'), body = regexp_replace(body, '\\mWorldpuz\\M', 'Worldpuzz', 'g')");
}

// Y de Worldpuzz a WorldPuzz, con el logo nuevo: noticias y avisos ya enviados. Una sola vez.
async function renameSiteLogo() {
  const first = await db.run("INSERT INTO settings (key, value) VALUES ('site_name_v3', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
  if (!first.changes) return;
  await db.run("UPDATE activity_log SET message = replace(message, 'Worldpuzz', 'WorldPuzz') WHERE message LIKE '%Worldpuzz%'");
  for (const t of ['announcements', 'notifications']) {
    await db.run(`UPDATE ${t} SET title = replace(title, 'Worldpuzz', 'WorldPuzz'), body = replace(body, 'Worldpuzz', 'WorldPuzz') WHERE title LIKE '%Worldpuzz%' OR body LIKE '%Worldpuzz%'`);
  }
}

// Vuelve el registro a mano, además del de Google. Una sola vez; después manda el panel.
async function openManualSignup() {
  const first = await db.run("INSERT INTO settings (key, value) VALUES ('manual_signup_v1', ?) ON CONFLICT (key) DO NOTHING", [new Date().toISOString()]);
  if (first.changes) await setSetting('google_only_signup', '0');
}

// Los ajustes de Lootably pasan a valer para cualquier red de anuncios, con lo que hubiera guardado.
async function renameAdSettings() {
  for (const k of ['enabled', 'fallback_minutes']) {
    await db.run('UPDATE settings SET key = ? WHERE key = ? AND NOT EXISTS (SELECT 1 FROM settings WHERE key = ?)', [`adwall_${k}`, `lootably_${k}`, `adwall_${k}`]);
  }
}

async function migrate() {
  await renameAdSettings();
  await migrateCoins();
  await snapshotPlans();
  await enforceSinglePlan();
  await ensureJwtSecret();
  await resetOnce('launch_reset_v1', 'respaldo_lanzamiento');
  await resetOnce('domain_reset_v1', 'respaldo_dominio', ['plans']);
  await fixSupportEmail();
  await migrateReferralSteps();
  await migrateGuestRules();
  await clearExampleAddresses();
  await ensureOwner();
  await retirePublicPassword();
  await grantOnce('events_permission_v1', 'events');
  await grantOnce('accounts_permission_v1', 'accounts', (has) => has.includes('users'));
  await grantOnce('tasks_permission_v1', 'tasks', (has) => has.includes('roulette'));
  await closeRoulette();
  await startDeviceRule();
  await renameSite();
  await renameSiteLogo();
  await openManualSignup();
  await closeDataApi();
}

module.exports = { migrate, adjustPlans };
