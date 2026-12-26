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

async function ensureSchema(execFn) {
  await execFn(DDL);
}

module.exports = { ensureSchema, DDL };
