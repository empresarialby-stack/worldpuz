-- ============================================================
-- Worldpuz — Esquema equivalente para PostgreSQL
-- (SQLite es la base embebida incluida; este archivo permite migrar)
--
-- Las columnas monetarias usan BIGINT en unidades de 1e4 (0.0001 USDT)
-- para garantizar contabilidad exacta sin coma flotante.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id             BIGSERIAL PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  avatar_color   TEXT NOT NULL DEFAULT '#22e06b',
  ref_code       TEXT NOT NULL UNIQUE,
  referred_by    BIGINT REFERENCES users(id),
  register_ip    TEXT,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plans (
  id                      INTEGER PRIMARY KEY,
  level                   INTEGER NOT NULL UNIQUE,
  name                    TEXT NOT NULL,
  price_usdt              BIGINT NOT NULL,
  daily_profit_usdt       BIGINT NOT NULL,
  reward_per_puzzle_usdt  BIGINT NOT NULL DEFAULT 0,
  puzzles_per_day         INTEGER NOT NULL,
  duration_days           INTEGER NOT NULL DEFAULT 30,
  active                  SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS user_plans (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(id),
  plan_id           BIGINT NOT NULL REFERENCES plans(id),
  started_at        TIMESTAMPTZ NOT NULL,
  expires_at        TIMESTAMPTZ NOT NULL,
  last_accrual_day  DATE NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','replaced'))
);
CREATE INDEX IF NOT EXISTS idx_uplan_user ON user_plans(user_id, status);

CREATE TABLE IF NOT EXISTS puzzles (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  coin        TEXT NOT NULL DEFAULT '',
  image_path  TEXT NOT NULL,
  active      SMALLINT NOT NULL DEFAULT 1,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS puzzle_levels (
  id                   BIGSERIAL PRIMARY KEY,
  puzzle_id            BIGINT NOT NULL REFERENCES puzzles(id),
  level_number         INTEGER NOT NULL,
  difficulty           TEXT NOT NULL DEFAULT 'Fácil',
  reward_usdt          BIGINT NOT NULL,
  bonus_usdt           BIGINT NOT NULL DEFAULT 0,
  time_seconds         INTEGER NOT NULL DEFAULT 60,
  required_plan_level  INTEGER NOT NULL DEFAULT 0,
  active               SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id),
  level_id     BIGINT NOT NULL REFERENCES puzzle_levels(id),
  pieces_json  TEXT NOT NULL,
  token        TEXT NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','expired','rejected'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_usr ON game_sessions(user_id, status);

CREATE TABLE IF NOT EXISTS game_results (
  id            BIGSERIAL PRIMARY KEY,
  session_id    BIGINT NOT NULL UNIQUE REFERENCES game_sessions(id),
  user_id       BIGINT NOT NULL REFERENCES users(id),
  level_id      BIGINT NOT NULL REFERENCES puzzle_levels(id),
  duration_ms   BIGINT NOT NULL,
  reward_usdt   BIGINT NOT NULL,
  bonus_usdt    BIGINT NOT NULL,
  total_usdt    BIGINT NOT NULL,
  day_key       DATE NOT NULL,
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_results_user ON game_results(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_results_lvl  ON game_results(level_id);

CREATE TABLE IF NOT EXISTS wallets (
  user_id                 BIGINT PRIMARY KEY REFERENCES users(id),
  available_usdt          BIGINT NOT NULL DEFAULT 0,
  pending_usdt            BIGINT NOT NULL DEFAULT 0,
  total_earned_usdt       BIGINT NOT NULL DEFAULT 0,
  total_deposited_usdt    BIGINT NOT NULL DEFAULT 0,
  total_withdrawn_usdt    BIGINT NOT NULL DEFAULT 0,
  total_bonus_usdt        BIGINT NOT NULL DEFAULT 0,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id                   BIGSERIAL PRIMARY KEY,
  user_id              BIGINT NOT NULL REFERENCES users(id),
  type                 TEXT NOT NULL,
  amount_usdt          BIGINT NOT NULL,
  balance_after_usdt   BIGINT NOT NULL,
  reference_type       TEXT,
  reference_id         BIGINT,
  description          TEXT NOT NULL DEFAULT '',
  day_key              DATE NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);

CREATE TABLE IF NOT EXISTS deposits (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id),
  amount_usdt  BIGINT NOT NULL,
  network      TEXT NOT NULL,
  txid         TEXT,
  proof_path   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by  BIGINT,
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_dep_status ON deposits(status);

CREATE TABLE IF NOT EXISTS withdrawals (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  amount_usdt   BIGINT NOT NULL,
  fee_usdt      BIGINT NOT NULL,
  net_usdt      BIGINT NOT NULL,
  network       TEXT NOT NULL,
  address       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','reviewing','approved','processing','completed','rejected')),
  reviewed_by   BIGINT,
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at   TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wdr_status ON withdrawals(status);

CREATE TABLE IF NOT EXISTS referrals (
  id           BIGSERIAL PRIMARY KEY,
  referrer_id  BIGINT NOT NULL REFERENCES users(id),
  referee_id   BIGINT NOT NULL UNIQUE REFERENCES users(id),
  ip_match     SMALLINT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS referral_bonuses (
  id           BIGSERIAL PRIMARY KEY,
  referrer_id  BIGINT NOT NULL REFERENCES users(id),
  referee_id   BIGINT NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('registration','first_plan','commission')),
  amount_usdt  BIGINT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','credited')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  credited_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  read        SMALLINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);

CREATE TABLE IF NOT EXISTS support_tickets (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  subject     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_messages (
  id           BIGSERIAL PRIMARY KEY,
  ticket_id    BIGINT NOT NULL REFERENCES support_tickets(id),
  sender       TEXT NOT NULL CHECK (sender IN ('user','admin')),
  body         TEXT NOT NULL DEFAULT '',
  image_path   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS announcements (
  id          BIGSERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'news' CHECK (kind IN ('news','announcement','update','official')),
  active      SMALLINT NOT NULL DEFAULT 1,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id             BIGSERIAL PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'admin',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  admin_id    BIGINT,
  admin_name  TEXT,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL DEFAULT '',
  entity_id   BIGINT,
  details     TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_log (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT,
  kind         TEXT NOT NULL,
  username     TEXT NOT NULL DEFAULT '',
  message      TEXT NOT NULL,
  amount_usdt  BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activity ON activity_log(created_at);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
