// Esquema PostgreSQL (motor: PostgreSQL 13+, driver pg).
// Idempotente: CREATE TABLE IF NOT EXISTS. El servidor lo ejecuta al arrancar.
// Convenciones:
//  · Dinero en ENTEROS de 1e4 unidades (1.00 USDT = 10000) → BIGINT.
//  · Timestamps en TEXTO ISO-8601 UTC (por defecto: to_char(now() at UTC)).
//  · Unicidad de username/email en minúsculas mediante índices únicos funcionales.
const NOW_ISO = `to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const DDL = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  email         TEXT,
  password_hash TEXT,
  google_sub    TEXT UNIQUE,
  avatar_color  TEXT NOT NULL DEFAULT '#22e06b',
  ref_code      TEXT NOT NULL UNIQUE,
  referred_by   INTEGER REFERENCES users(id),
  register_ip   TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at    TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lc ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lc    ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS plans (
  id                     INTEGER PRIMARY KEY,
  level                  INTEGER NOT NULL UNIQUE,
  name                   TEXT NOT NULL,
  price_usdt             BIGINT NOT NULL,
  daily_profit_usdt      BIGINT NOT NULL,
  reward_per_puzzle_usdt BIGINT NOT NULL DEFAULT 0,
  puzzles_per_day        INTEGER NOT NULL,
  duration_days          INTEGER NOT NULL DEFAULT 30,
  active                 SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS user_plans (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  plan_id          INTEGER NOT NULL REFERENCES plans(id),
  started_at       TEXT NOT NULL,
  expires_at       TEXT NOT NULL,
  last_accrual_day TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','replaced'))
);
CREATE INDEX IF NOT EXISTS idx_uplan_user ON user_plans(user_id, status);

CREATE TABLE IF NOT EXISTS puzzles (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  coin       TEXT NOT NULL DEFAULT '',
  image_path TEXT NOT NULL,
  active     SMALLINT NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  puzzle_id   INTEGER NOT NULL REFERENCES puzzles(id),
  layout_json TEXT NOT NULL,
  token       TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','expired','rejected'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_usr ON game_sessions(user_id, status);

CREATE TABLE IF NOT EXISTS game_results (
  id           SERIAL PRIMARY KEY,
  session_id   INTEGER NOT NULL UNIQUE REFERENCES game_sessions(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  puzzle_id    INTEGER NOT NULL REFERENCES puzzles(id),
  duration_ms  INTEGER NOT NULL,
  reward_usdt  BIGINT NOT NULL,
  bonus_usdt   BIGINT NOT NULL DEFAULT 0,
  total_usdt   BIGINT NOT NULL,
  day_key      TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_results_user ON game_results(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_results_pz   ON game_results(puzzle_id);

CREATE TABLE IF NOT EXISTS wallets (
  user_id                 INTEGER PRIMARY KEY REFERENCES users(id),
  available_usdt          BIGINT NOT NULL DEFAULT 0,
  pending_usdt            BIGINT NOT NULL DEFAULT 0,
  total_earned_usdt       BIGINT NOT NULL DEFAULT 0,
  total_deposited_usdt    BIGINT NOT NULL DEFAULT 0,
  total_withdrawn_usdt    BIGINT NOT NULL DEFAULT 0,
  total_bonus_usdt        BIGINT NOT NULL DEFAULT 0,
  updated_at              TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS transactions (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL REFERENCES users(id),
  type               TEXT NOT NULL,
  amount_usdt        BIGINT NOT NULL,
  balance_after_usdt BIGINT NOT NULL,
  reference_type     TEXT,
  reference_id       INTEGER,
  description        TEXT NOT NULL DEFAULT '',
  day_key            TEXT NOT NULL,
  created_at         TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);

CREATE TABLE IF NOT EXISTS deposits (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  amount_usdt BIGINT NOT NULL,
  network     TEXT NOT NULL,
  txid        TEXT,
  proof_path  TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by INTEGER,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW_ISO},
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_dep_status ON deposits(status);

CREATE TABLE IF NOT EXISTS withdrawals (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  amount_usdt BIGINT NOT NULL,
  fee_usdt    BIGINT NOT NULL,
  net_usdt    BIGINT NOT NULL,
  network     TEXT NOT NULL,
  address     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','approved','processing','completed','rejected')),
  reviewed_by INTEGER,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW_ISO},
  reviewed_at TEXT,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wdr_status ON withdrawals(status);
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS txid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_txid ON withdrawals (txid) WHERE txid IS NOT NULL;

CREATE TABLE IF NOT EXISTS referrals (
  id         SERIAL PRIMARY KEY,
  referrer_id INTEGER NOT NULL REFERENCES users(id),
  referee_id  INTEGER NOT NULL UNIQUE REFERENCES users(id),
  ip_match    SMALLINT NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS referral_bonuses (
  id          SERIAL PRIMARY KEY,
  referrer_id INTEGER NOT NULL REFERENCES users(id),
  referee_id  INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('registration','first_plan','commission')),
  amount_usdt BIGINT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','credited')),
  created_at  TEXT NOT NULL DEFAULT ${NOW_ISO},
  credited_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  read       SMALLINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);

CREATE TABLE IF NOT EXISTS support_tickets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  subject    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO},
  updated_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS support_messages (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES support_tickets(id),
  sender     TEXT NOT NULL CHECK (sender IN ('user','admin')),
  body       TEXT NOT NULL DEFAULT '',
  image_path TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS announcements (
  id         SERIAL PRIMARY KEY,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'news' CHECK (kind IN ('news','announcement','update','official')),
  active     SMALLINT NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS admin_users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'admin',
  created_at    TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         SERIAL PRIMARY KEY,
  admin_id   INTEGER,
  admin_name TEXT,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL DEFAULT '',
  entity_id  INTEGER,
  details    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);

CREATE TABLE IF NOT EXISTS activity_log (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER,
  kind       TEXT NOT NULL,
  username   TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL,
  amount_usdt BIGINT,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_activity ON activity_log(created_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

// Ampliaciones de la versión CoinsPuzz (idempotentes, no borran datos).
//  · CPZ usa las mismas unidades enteras de 1e4 que USDT.
//  · En transactions / activity_log / referral_bonuses la columna «amount_usdt»
//    guarda el importe en la moneda que indique «currency».
const DDL_COINS = `
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS available_coins    BIGINT NOT NULL DEFAULT 0;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS total_earned_coins BIGINT NOT NULL DEFAULT 0;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS total_bonus_coins  BIGINT NOT NULL DEFAULT 0;
ALTER TABLE transactions     ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USDT';
ALTER TABLE activity_log     ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USDT';
ALTER TABLE referral_bonuses ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USDT';
ALTER TABLE plans ADD COLUMN IF NOT EXISTS reward_coins BIGINT;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS daily_coins  BIGINT;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS archived     SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_level_key;
CREATE UNIQUE INDEX IF NOT EXISTS plans_level_live ON plans(level) WHERE archived = 0;
ALTER TABLE withdrawals  ADD COLUMN IF NOT EXISTS reserved     SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE game_results ADD COLUMN IF NOT EXISTS reward_coins BIGINT NOT NULL DEFAULT 0;
ALTER TABLE game_results ADD COLUMN IF NOT EXISTS claim_status TEXT NOT NULL DEFAULT 'claimed';

CREATE TABLE IF NOT EXISTS roulette_prizes (
  id     SERIAL PRIMARY KEY,
  label  TEXT NOT NULL,
  coins  BIGINT NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 1,
  active SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS roulette_spins (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  prize_id   INTEGER,
  label      TEXT NOT NULL,
  coins      BIGINT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','claimed')),
  day_key    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO},
  claimed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_spins_user ON roulette_spins(user_id, day_key);

CREATE TABLE IF NOT EXISTS ad_views (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('puzzle','spin')),
  ref_id       INTEGER NOT NULL,
  token        TEXT NOT NULL,
  started_ms   BIGINT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ads_user ON ad_views(user_id);

CREATE TABLE IF NOT EXISTS swaps (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  coins      BIGINT NOT NULL,
  rate       NUMERIC NOT NULL,
  fee_usdt   BIGINT NOT NULL DEFAULT 0,
  net_usdt   BIGINT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_swaps_user ON swaps(user_id);

-- Tipo de aviso: deposit, withdrawal, payment, news, support, account, prize o general.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'general';
ALTER TABLE user_plans    ADD COLUMN IF NOT EXISTS expiry_warned SMALLINT NOT NULL DEFAULT 0;
-- Condiciones con las que se compró: cambiar un plan no afecta a quien ya lo tiene.
ALTER TABLE user_plans    ADD COLUMN IF NOT EXISTS puzzles_per_day INTEGER;
ALTER TABLE user_plans    ADD COLUMN IF NOT EXISTS reward_coins BIGINT;
ALTER TABLE user_plans    ADD COLUMN IF NOT EXISTS daily_coins BIGINT;
ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_kind_check;

-- Invitados que juegan varios días: dan giros extra que se guardan hasta usarlos.
ALTER TABLE users          ADD COLUMN IF NOT EXISTS bonus_spins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE roulette_spins ADD COLUMN IF NOT EXISTS bonus       SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE referrals      ADD COLUMN IF NOT EXISTS validated_at TEXT;
-- day_done_at: completó todos sus puzzles de un día. Con eso y Google es un invitado válido:
-- approved_at (cobra quien lo invitó) y ranked_at (suma en el ranking).
ALTER TABLE referrals      ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE referrals      ADD COLUMN IF NOT EXISTS ranked_at TEXT;
ALTER TABLE referrals      ADD COLUMN IF NOT EXISTS day_done_at TEXT;
ALTER TABLE game_results   ADD COLUMN IF NOT EXISTS with_plan SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE referral_bonuses DROP CONSTRAINT IF EXISTS referral_bonuses_kind_check;

-- Equipo de administración: role es owner, admin o moderator.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS permissions   TEXT NOT NULL DEFAULT '[]';
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS active        SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS deposit_proofs (
  deposit_id INTEGER PRIMARY KEY REFERENCES deposits(id) ON DELETE CASCADE,
  data       BYTEA NOT NULL
);

-- Eventos: se juegan aparte de los puzzles diarios y solo cobran los 10 primeros.
-- prizes: lista JSON de 10 importes en CPZ (unidades de 1e4), del puesto 1 al 10.
CREATE TABLE IF NOT EXISTS events (
  id               SERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  prizes           TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','active','finished','cancelled')),
  starts_at        TEXT,
  ends_at          TEXT,
  created_at       TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE UNIQUE INDEX IF NOT EXISTS events_one_active ON events(status) WHERE status = 'active';

ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS event_id INTEGER REFERENCES events(id);

CREATE TABLE IF NOT EXISTS event_results (
  id           SERIAL PRIMARY KEY,
  event_id     INTEGER NOT NULL REFERENCES events(id),
  session_id   INTEGER NOT NULL UNIQUE REFERENCES game_sessions(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  puzzle_id    INTEGER NOT NULL REFERENCES puzzles(id),
  duration_ms  INTEGER NOT NULL,
  completed_at TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_event_results ON event_results(event_id, user_id);

CREATE TABLE IF NOT EXISTS event_winners (
  event_id INTEGER NOT NULL REFERENCES events(id),
  position INTEGER NOT NULL,
  user_id  INTEGER NOT NULL REFERENCES users(id),
  solved   INTEGER NOT NULL,
  coins    BIGINT NOT NULL,
  paid_at  TEXT,
  PRIMARY KEY (event_id, position)
);

-- Tipo de evento. 'race': premios por puesto. 'pool': una bolsa de puzzles para todos y cada uno paga.
ALTER TABLE events ADD COLUMN IF NOT EXISTS kind      TEXT NOT NULL DEFAULT 'race';
ALTER TABLE events ADD COLUMN IF NOT EXISTS pool_size INTEGER;

-- Rankings: cada ronda cuenta desde cero entre starts_at y ends_at. Solo hay una abierta.
CREATE TABLE IF NOT EXISTS ranking_rounds (
  id        SERIAL PRIMARY KEY,
  starts_at TEXT NOT NULL,
  ends_at   TEXT NOT NULL,
  closed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ranking_one_open ON ranking_rounds((closed_at IS NULL)) WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS ranking_winners (
  round_id INTEGER NOT NULL REFERENCES ranking_rounds(id),
  board    TEXT NOT NULL CHECK (board IN ('puzzles','invites')),
  position INTEGER NOT NULL,
  user_id  INTEGER NOT NULL REFERENCES users(id),
  score    INTEGER NOT NULL,
  coins    BIGINT NOT NULL,
  paid_at  TEXT,
  PRIMARY KEY (round_id, board, position)
);
CREATE INDEX IF NOT EXISTS idx_results_at       ON game_results(completed_at);
CREATE INDEX IF NOT EXISTS idx_event_results_at ON event_results(completed_at);

-- Cambiar la contraseña sube la versión y cierra las sesiones abiertas.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active','suspended','deleted'));

-- Cambio de plan que decide la administración: se avisa al usuario y se aplica en change_at.
-- change: JSON { action: 'remove' | 'adjust', planId, puzzlesPerDay, rewardU, dailyU, expiresAt, refundU, reason }.
ALTER TABLE user_plans ADD COLUMN IF NOT EXISTS change        TEXT;
ALTER TABLE user_plans ADD COLUMN IF NOT EXISTS change_at     TEXT;
ALTER TABLE user_plans ADD COLUMN IF NOT EXISTS change_warned SMALLINT NOT NULL DEFAULT 0;
-- assigned: lo puso la administración, sin compra.
ALTER TABLE user_plans ADD COLUMN IF NOT EXISTS assigned      SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE user_plans DROP CONSTRAINT IF EXISTS user_plans_status_check;
ALTER TABLE user_plans ADD CONSTRAINT user_plans_status_check CHECK (status IN ('active','expired','replaced','removed'));

-- Eventos 'duel': batallas 1 contra 1. Gana la batalla quien resuelve más; en un empate, quien llegó antes.
ALTER TABLE events        ADD COLUMN IF NOT EXISTS battle_seconds INTEGER;
ALTER TABLE event_winners ADD COLUMN IF NOT EXISTS wins           INTEGER;
CREATE TABLE IF NOT EXISTS duels (
  id        SERIAL PRIMARY KEY,
  event_id  INTEGER NOT NULL REFERENCES events(id),
  a_id      INTEGER NOT NULL REFERENCES users(id),
  b_id      INTEGER NOT NULL REFERENCES users(id),
  a_solved  INTEGER NOT NULL DEFAULT 0,
  b_solved  INTEGER NOT NULL DEFAULT 0,
  a_last    TEXT,
  b_last    TEXT,
  starts_at TEXT NOT NULL,
  ends_at   TEXT NOT NULL,
  status    TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','finished','cancelled')),
  winner_id INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_duels_event ON duels(event_id, status);
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS duel_id INTEGER REFERENCES duels(id);

-- Foto de perfil, guardada en la base para que no se pierda al publicar.
CREATE TABLE IF NOT EXISTS user_photos (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  mime    TEXT NOT NULL,
  data    BYTEA NOT NULL
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_version TEXT;

-- Teléfonos y navegadores en los que entra cada cuenta (lib/devices.js).
CREATE TABLE IF NOT EXISTS user_devices (
  user_id   INTEGER NOT NULL REFERENCES users(id),
  device_id TEXT NOT NULL,
  traits    TEXT NOT NULL DEFAULT '',
  ip        TEXT NOT NULL DEFAULT '',
  first_at  TEXT NOT NULL,
  last_at   TEXT NOT NULL,
  PRIMARY KEY (user_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_devices_id     ON user_devices(device_id);
CREATE INDEX IF NOT EXISTS idx_devices_traits ON user_devices(traits, ip);
-- device_free: administración le deja compartir teléfono con otras cuentas.
ALTER TABLE users ADD COLUMN IF NOT EXISTS device_free BOOLEAN NOT NULL DEFAULT FALSE;

-- Códigos enviados al correo (lib/codes.js). Del ticket y del código solo se guarda su huella.
CREATE TABLE IF NOT EXISTS email_codes (
  ticket     TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,
  email      TEXT NOT NULL,
  payload    TEXT NOT NULL,
  code       TEXT NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  sent_at    TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS email_sends (
  email TEXT NOT NULL,
  at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_sends ON email_sends(email, at);
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS username_changed_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_telegram ON users (telegram_id) WHERE telegram_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS login_passes (
  pass       TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  target     TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- Tareas confirmadas por la red de anuncios (lib/adwall.js). Cada una desbloquea un premio: used_kind y used_ref.
CREATE TABLE IF NOT EXISTS ad_tasks (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  transaction_id TEXT NOT NULL UNIQUE,
  offer          TEXT NOT NULL DEFAULT '',
  coins          BIGINT NOT NULL,
  revenue_usd    NUMERIC NOT NULL,
  used_kind      TEXT,
  used_ref       INTEGER,
  created_at     TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE INDEX IF NOT EXISTS idx_ad_tasks_user ON ad_tasks(user_id) WHERE used_kind IS NULL;
ALTER TABLE ad_tasks ADD COLUMN IF NOT EXISTS reversed_at TEXT; -- la red la anuló
-- provider: 'own' es el anuncio de la web; 'wall', la visita al muro de la red.
ALTER TABLE ad_views ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'own';

-- Tareas que pone la administración y racha diaria (lib/tasks.js).
CREATE TABLE IF NOT EXISTS tasks (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  url         TEXT NOT NULL DEFAULT '',
  coins       BIGINT NOT NULL,
  seconds     INTEGER NOT NULL DEFAULT 0,
  review      SMALLINT NOT NULL DEFAULT 0,
  daily_limit INTEGER NOT NULL DEFAULT 0,
  active      SMALLINT NOT NULL DEFAULT 1,
  archived    SMALLINT NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT ${NOW_ISO}
);
CREATE TABLE IF NOT EXISTS task_claims (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  task_id     INTEGER NOT NULL REFERENCES tasks(id),
  coins       BIGINT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('started','review','paid','rejected')),
  day_key     TEXT NOT NULL,
  started_ms  BIGINT NOT NULL,
  answer      TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_task_claims_user ON task_claims(user_id, task_id);
CREATE INDEX IF NOT EXISTS idx_task_claims_task ON task_claims(task_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS task_claims_one_open ON task_claims(user_id, task_id) WHERE status IN ('started','review');
CREATE TABLE IF NOT EXISTS streak_days (
  user_id INTEGER NOT NULL REFERENCES users(id),
  day_key TEXT NOT NULL,
  day     INTEGER NOT NULL,
  coins   BIGINT NOT NULL,
  PRIMARY KEY (user_id, day_key)
);
ALTER TABLE ad_views DROP CONSTRAINT IF EXISTS ad_views_kind_check; -- también hay anuncios de tareas

CREATE TABLE IF NOT EXISTS app_secrets (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const TABLES = ['users', 'plans', 'user_plans', 'puzzles', 'game_sessions', 'game_results', 'wallets',
  'transactions', 'deposits', 'withdrawals', 'referrals', 'referral_bonuses', 'notifications',
  'support_tickets', 'support_messages', 'announcements', 'admin_users', 'audit_logs', 'activity_log',
  'settings', 'roulette_prizes', 'roulette_spins', 'ad_views', 'swaps', 'deposit_proofs', 'app_secrets',
  'events', 'event_results', 'event_winners', 'ranking_rounds', 'ranking_winners', 'duels', 'user_photos', 'user_devices', 'email_codes', 'email_sends', 'ad_tasks', 'tasks', 'task_claims', 'streak_days'];

async function ensureSchema(execFn) {
  await execFn(DDL);
  await execFn(DDL_COINS);
  // La API es la única que lee la base: con RLS activo y sin políticas, la clave
  // pública de Supabase no puede ver nada. El propietario (este servidor) no se ve afectado.
  await execFn(TABLES.map(t => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`).join('\n'));
}

module.exports = { ensureSchema };
