// Motor local de Worldpuz (modo demo sin backend).
// Replica la lógica y el contrato del servidor Node (server/src) usando el
// localStorage del navegador. Se activa automáticamente cuando /api no responde.
// NOTA: en este modo los datos viven SOLO en este navegador (por dispositivo).

const U = 10000;
export const n2u = (n) => Math.round(Number(n || 0) * U);
export const u2n = (u) => Math.round(Number(u || 0)) / U;

export function dayKey(resetHour = 0) {
  const d = new Date(Date.now() - Number(resetHour || 0) * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function dayDiff(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CRYPTORANDOM = (bytes) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
};

export const hexToken = (bytes = 16) => CRYPTORANDOM(bytes);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function refCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''));
export const isUsername = (s) => /^[a-zA-Z0-9_]{3,20}$/.test(String(s || ''));
export const isUrlSafeAddress = {
  TRC20: (s) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(s || '').trim()),
  BEP20: (s) => /^0x[a-fA-F0-9]{40}$/.test(String(s || '').trim()),
  ERC20: (s) => /^0x[a-fA-F0-9]{40}$/.test(String(s || '').trim())
};

export function maskUsername(name) {
  const s = String(name || '');
  if (s.length <= 3) return s + '***';
  return s.slice(0, 3) + '***';
}

const PALETTE = ['#22e06b', '#ffb347', '#4aa8ff', '#ff5f8f', '#b07cff', '#35d0c8', '#ffd166', '#ff7a59'];
export function avatarColor(seed) {
  let h = 0;
  for (const c of String(seed || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function badRequest(msg, code) {
  const e = new Error(msg);
  e.status = 400;
  if (code) e.code = code;
  return e;
}

// Hash de contraseñas del motor local con js-sha256 (SHA-256 estándar en
// JavaScript puro). crypto.subtle solo existe en contextos seguros (HTTPS o
// localhost); los previews servidos por HTTP no lo tienen y el arranque del
// motor local fallaba con «Cannot read properties of undefined (reading
// 'digest')». js-sha256 produce exactamente el mismo digest que crypto.subtle,
// por lo que los hashes ya guardados en localStorage siguen siendo válidos.
import { sha256 } from 'js-sha256';

export async function hashPassword(password, salt) {
  return sha256(`${salt}:${password}`);
}

// ---- Datos iniciales (espejo de server/src/db/seed.js) ----

export const PLANS = [
  [1, 'Explorador', 5, 0.10, 2, 0.05],
  [2, 'Iniciado', 10, 0.20, 3, 0.07],
  [3, 'Aprendiz', 15, 0.30, 3, 0.10],
  [4, 'Operador', 20, 0.40, 4, 0.10],
  [5, 'Analista', 30, 0.60, 4, 0.15],
  [6, 'Estratega', 40, 0.80, 5, 0.16],
  [7, 'Inversor', 50, 1.00, 5, 0.20],
  [8, 'Trader', 75, 1.50, 6, 0.25],
  [9, 'Especialista', 100, 2.00, 6, 0.33],
  [10, 'Profesional', 150, 3.00, 7, 0.43],
  [11, 'Experto', 200, 4.00, 7, 0.57],
  [12, 'Élite', 300, 6.00, 8, 0.75],
  [13, 'Maestro', 400, 8.00, 8, 1.00],
  [14, 'Leyenda', 500, 10.00, 9, 1.11],
  [15, 'Titán', 750, 15.00, 10, 1.50]
];

const PUZZLES = [
  ['btc', 'Bitcoin', 'BTC'], ['eth', 'Ethereum', 'ETH'], ['usdt', 'Tether USDT', 'USDT'],
  ['bnb', 'BNB', 'BNB'], ['sol', 'Solana', 'SOL'], ['xrp', 'XRP', 'XRP'],
  ['doge', 'Dogecoin', 'DOGE'], ['ada', 'Cardano', 'ADA'], ['trx', 'TRON', 'TRX'],
  ['ltc', 'Litecoin', 'LTC'], ['avax', 'Avalanche', 'AVAX'], ['dot', 'Polkadot', 'DOT'],
  ['link', 'Chainlink', 'LINK'], ['ton', 'Toncoin', 'TON'], ['xlm', 'Stellar', 'XLM'],
  ['shib', 'Shiba Inu', 'SHIB'], ['bch', 'Bitcoin Cash', 'BCH'], ['xmr', 'Monero', 'XMR'],
  ['sui', 'Sui', 'SUI'], ['pepe', 'Pepe', 'PEPE'], ['wallet', 'Billetera Digital', 'WALLET'],
  ['chain', 'Red Blockchain', 'CHAIN'], ['mining', 'Minería Cripto', 'MINING'],
  ['web3', 'Ecosistema Web3', 'WEB3'], ['defi', 'Finanzas DeFi', 'DEFI'], ['nft', 'Tokens NFT', 'NFT']
];

const ANNOUNCEMENTS = [
  ['official', 'Bienvenida a Worldpuz', 'Resuelve puzzles de criptomonedas, consigue recompensas, invita amigos y escala posiciones en la comunidad. La biblioteca de puzzles crece cada semana con nuevos proyectos cripto. Recuerda: las ganancias mostradas son parámetros ilustrativos y no constituyen rendimientos garantizados.'],
  ['news', 'Biblioteca de puzzles de criptomonedas', 'La biblioteca incluye Bitcoin, Ethereum, Tether, BNB, Solana, XRP, Dogecoin, Cardano, TRON, Litecoin y muchos más proyectos, además de temáticas de blockchain, minería, billeteras digitales y Web3. Cada nivel tiene su propia imagen, dificultad y recompensa.'],
  ['update', 'Novedades del panel de cuenta', 'Ya puedes consultar tu historial completo de movimientos, solicitar retiros con su comisión calculada automáticamente y abrir tickets de soporte con imágenes adjuntas desde el apartado Perfil.']
];

export const DEFAULTS = {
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
  bonus_registration_release: 'on_first_plan',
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
  site_url: (typeof location !== 'undefined' ? location.origin : 'https://worldpuz.com'),
  withdrawal_goal_note: 'TRC-20'
};

export const ADMIN_DEFAULT = { username: 'admin', password: 'Worldpuz2026!' };
export const DEMO_DEFAULT = { username: 'demo', password: 'Demo1234!' };

// ---- Base de datos en localStorage ----

const KEY = 'worldpuz_local_db_v1';
let db = null;

function emptyDb() {
  return {
    v: 1,
    users: [], plans: [], userPlans: [], puzzles: [], levels: [], sessions: [], results: [],
    wallets: [], transactions: [], deposits: [], withdrawals: [], referrals: [], bonuses: [],
    notifications: [], tickets: [], messages: [], announcements: [], admins: [],
    activity: [], audit: [], settings: {}, files: {}, tokens: {}, adminTokens: {}
  };
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) {
    throw badRequest('El almacenamiento del navegador está lleno (las imágenes ocupan espacio). Elimina datos antiguos o despliega el backend para operación completa.', 'STORAGE_FULL');
  }
}

function nextId(coll) {
  let max = 0;
  for (const row of db[coll]) if (row.id > max) max = row.id;
  return max + 1;
}

export function getDb() {
  if (db) return db;
  try {
    const raw = localStorage.getItem(KEY);
    db = raw ? JSON.parse(raw) : null;
    if (!db || db.v !== 1 || !Array.isArray(db.users)) db = null;
  } catch { db = null; }
  if (!db) {
    db = emptyDb();
    seed();
  }
  return db;
}

export function save() { persist(); }

async function seed() {
  const now = () => new Date().toISOString();

  for (const [level, name, price, daily, puzzles, rpp] of PLANS) {
    db.plans.push({
      id: level, level, name, price_usdt: n2u(price), daily_profit_usdt: n2u(daily),
      reward_per_puzzle_usdt: n2u(rpp), puzzles_per_day: puzzles, duration_days: 30, active: 1
    });
  }

  PUZZLES.forEach(([key, name, coin], i) => {
    db.puzzles.push({ id: i + 1, name, coin, image_path: `/puzzles/${key}.svg`, active: 1, created_at: now() });
  });

  db.settings = { ...DEFAULTS };

  ANNOUNCEMENTS.forEach(([kind, title, body], i) => {
    db.announcements.push({ id: i + 1, title, body, kind, active: 1, created_at: now() });
  });

  const salt = hexToken(8);
  db.admins.push({
    id: 1, username: ADMIN_DEFAULT.username,
    password_hash: await hashPassword(ADMIN_DEFAULT.password, salt), salt, role: 'admin', created_at: now()
  });

  const dSalt = hexToken(8);
  const demo = {
    id: 1, username: DEMO_DEFAULT.username, email: 'demo@worldpuz.app',
    password_hash: await hashPassword(DEMO_DEFAULT.password, dSalt), salt: dSalt,
    avatar_color: avatarColor(DEMO_DEFAULT.username), ref_code: 'DEMO0001',
    referred_by: null, register_ip: '', status: 'active', created_at: now()
  };
  db.users.push(demo);
  ensureWallet(demo.id);
  persist();
}

// ---- Ajustes ----

export function getSetting(key, fallback = undefined) {
  getDb();
  if (db.settings[key] !== undefined) return db.settings[key];
  if (fallback !== undefined) return fallback;
  return DEFAULTS[key];
}

export function getSettings() {
  getDb();
  return { ...DEFAULTS, ...db.settings };
}

export function setSetting(key, value) {
  db.settings[key] = String(value);
}

// ---- Usuarios y cartera ----

export function ensureWallet(userId) {
  if (!db.wallets.some(w => w.user_id === userId)) {
    db.wallets.push({
      user_id: userId, available_usdt: 0, pending_usdt: 0, total_earned_usdt: 0,
      total_deposited_usdt: 0, total_withdrawn_usdt: 0, total_bonus_usdt: 0, updated_at: new Date().toISOString()
    });
  }
}

export function getUserFull(userId) {
  const u = db.users.find(x => x.id === userId);
  if (!u) return null;
  const ups = activePlansOf(userId);
  const up = ups[0];
  const plan = up ? db.plans.find(p => p.id === up.plan_id) : null;
  return {
    id: u.id, username: u.username, email: u.email, avatarColor: u.avatar_color,
    refCode: u.ref_code, referredBy: u.referred_by, status: u.status, createdAt: u.created_at,
    googleLinked: !!u.google_sub,
    level: plan ? plan.level : 0,
    plan: plan ? { id: plan.id, name: plan.name, level: plan.level, expiresAt: up.expires_at, puzzlesPerDay: plan.puzzles_per_day } : null
  };
}

export function getWallet(userId) {
  ensureWallet(userId);
  const w = db.wallets.find(x => x.user_id === userId);
  return {
    available: u2n(w.available_usdt), pending: u2n(w.pending_usdt),
    totalEarned: u2n(w.total_earned_usdt), totalDeposited: u2n(w.total_deposited_usdt),
    totalWithdrawn: u2n(w.total_withdrawn_usdt), totalBonus: u2n(w.total_bonus_usdt)
  };
}

export function findUserByToken(token) {
  const t = db.tokens[token];
  if (!t) return null;
  if (t.expires && Date.parse(t.expires) < Date.now()) {
    delete db.tokens[token];
    return null;
  }
  return db.users.find(u => u.id === t.userId) || null;
}

export function findAdminByToken(token) {
  const t = db.adminTokens[token];
  if (!t) return null;
  if (t.expires && Date.parse(t.expires) < Date.now()) {
    delete db.adminTokens[token];
    return null;
  }
  return db.admins.find(a => a.id === t.adminId) || null;
}

// ---- Contabilidad (libro mayor, espejo de lib/ledger.js) ----

const AGG = {
  deposit: { totalDeposited: true }, withdrawal: { totalWithdrawn: true },
  plan_purchase: {}, puzzle_reward: { totalEarned: true }, puzzle_bonus: { totalEarned: true },
  daily_profit: { totalEarned: true }, referral_bonus: { totalBonus: true }, admin_adjustment: {}
};

const COLS = {
  totalEarned: 'total_earned_usdt', totalDeposited: 'total_deposited_usdt',
  totalWithdrawn: 'total_withdrawn_usdt', totalBonus: 'total_bonus_usdt'
};

function apply(userId, signedAmountU, type, refType, refId, description) {
  ensureWallet(userId);
  const w = db.wallets.find(x => x.user_id === userId);
  const after = w.available_usdt + signedAmountU;
  if (after < 0) {
    const e = new Error('Saldo insuficiente');
    e.code = 'INSUFFICIENT_FUNDS';
    e.status = 400;
    throw e;
  }
  w.available_usdt = after;
  w.updated_at = new Date().toISOString();
  const agg = AGG[type] || {};
  for (const [key, col] of Object.entries(COLS)) {
    if (agg[key]) w[col] += Math.abs(signedAmountU);
  }
  db.transactions.push({
    id: nextId('transactions'), user_id: userId, type, amount_usdt: signedAmountU,
    balance_after_usdt: after, reference_type: refType || null, reference_id: refId || null,
    description: description || '', day_key: dayKey(Number(getSetting('daily_reset_hour_utc', 0))),
    created_at: new Date().toISOString()
  });
  return after;
}

export const credit = (userId, type, amountU, opt = {}) =>
  apply(userId, Math.abs(amountU), type, opt.refType, opt.refId, opt.description);

export const debit = (userId, type, amountU, opt = {}) =>
  apply(userId, -Math.abs(amountU), type, opt.refType, opt.refId, opt.description);

// ---- Notificaciones, actividad y auditoría ----

export function notify(userId, title, body = '') {
  db.notifications.push({
    id: nextId('notifications'), user_id: userId, title, body, read: 0, created_at: new Date().toISOString()
  });
}

export function logActivity(kind, user, message, amountU = null) {
  const hasPlan = user ? !!db.userPlans.some(up => up.user_id === user.id && up.status === 'active') : false;
  if (!(kind === 'register' || hasPlan)) return;
  db.activity.push({
    id: nextId('activity'), user_id: user ? user.id : null, kind,
    username: maskUsername(user ? user.username : ''), message,
    amount_usdt: amountU, created_at: new Date().toISOString()
  });
}

export function audit(adminId, adminName, action, entity, entityId, details) {
  db.audit.push({
    id: nextId('audit'), admin_id: adminId || null, admin_name: adminName || '', action,
    entity: entity || '', entity_id: entityId || null,
    details: typeof details === 'string' ? details : JSON.stringify(details || {}),
    created_at: new Date().toISOString()
  });
}

// ---- Ganancia diaria diferida (espejo de lib/profit.js) ----

export function accrueUser(userId) {
  const ups = db.userPlans.filter(up => up.user_id === userId && up.status === 'active');
  for (const up of ups) {
    const plan = db.plans.find(p => p.id === up.plan_id);
    if (!plan) continue;
    const today = dayKey(Number(getSetting('daily_reset_hour_utc', 0)));
    const diff = dayDiff(up.last_accrual_day, today);
    if (diff <= 0) continue;
    const remainingDays = Math.max(0, dayDiff(today, up.expires_at.slice(0, 10)));
    const days = Math.min(diff, remainingDays);
    if (days <= 0) {
      if (up.expires_at <= new Date().toISOString()) up.status = 'expired';
      continue;
    }
    const amountU = plan.daily_profit_usdt * days;
    credit(userId, 'daily_profit', amountU, {
      refType: 'user_plan', refId: up.id,
      description: `Ganancia diaria ${plan.name} (${days} ${days === 1 ? 'día' : 'días'})`
    });
    up.last_accrual_day = today;
    notify(userId, 'Ganancia diaria acreditada', `${plan.name}: +${u2n(amountU).toFixed(2)} USDT`);
  }
}

// ---- Juego (espejo de lib/game.js) ----
// Grid 3×3: el puzzle sale aleatorio, la imagen llega casi completa (6 piezas
// pre-colocadas) y el pago por puzzle es el del plan activo.

export function activePlanOf(userId) {
  const up = db.userPlans.filter(x => x.user_id === userId && x.status === 'active')
    .sort((a, b) => b.id - a.id)[0];
  return up ? { up, plan: db.plans.find(p => p.id === up.plan_id) } : null;
}

function activePlansOf(userId) {
  return db.userPlans.filter(x => x.user_id === userId && x.status === 'active').sort((a, b) => b.id - a.id);
}

export function dailyQuota(userId) {
  const cur = activePlanOf(userId);
  if (cur) return { quota: cur.plan.puzzles_per_day, source: 'plan' };
  return { quota: Number(getSetting('free_daily_puzzles', '2')), source: 'free' };
}

// Pago por puzzle: del plan activo si hay; si no, el ajuste para usuarios sin plan.
export function puzzlePayout(userId) {
  const cur = activePlanOf(userId);
  if (cur) return { rewardU: cur.plan.reward_per_puzzle_usdt, plan: { id: cur.plan.id, level: cur.plan.level, name: cur.plan.name }, source: 'plan' };
  return { rewardU: n2u(getSetting('free_puzzle_reward_usdt', '0')), plan: null, source: 'free' };
}

// Distribución 3×3: 6 piezas pre-colocadas + 3 faltantes con bandeja barajada.
export function makeLayout() {
  const all = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const missing = all.slice(0, 3);
  return { pre: all.slice(3), missing, tray: shuffle(missing.slice()) };
}

export function puzzlesToday(userId) {
  const key = dayKey(Number(getSetting('daily_reset_hour_utc', 0)));
  return db.results.filter(r => r.user_id === userId && r.day_key === key).length;
}

export function remainingToday(userId) {
  const { quota } = dailyQuota(userId);
  return Math.max(0, quota - puzzlesToday(userId));
}

// ---- Referidos (espejo de lib/referrals.js) ----

export function creditBonus(referrerId, refereeId, kind, amountU, description) {
  db.bonuses.push({
    id: nextId('bonuses'), referrer_id: referrerId, referee_id: refereeId, kind,
    amount_usdt: amountU, status: 'credited', created_at: new Date().toISOString(),
    credited_at: new Date().toISOString()
  });
  credit(referrerId, 'referral_bonus', amountU, {
    refType: 'referral_bonus', refId: refereeId, description
  });
  notify(referrerId, 'Bonificación recibida', `${description}: +${u2n(amountU).toFixed(2)} USDT`);
}

export function onRegisterRef(refereeId, referrerId, ipMatch) {
  db.referrals.push({
    id: nextId('referrals'), referrer_id: referrerId, referee_id: refereeId,
    ip_match: ipMatch ? 1 : 0, created_at: new Date().toISOString()
  });
  const amountU = n2u(getSetting('bonus_registration_usdt', '0'));
  if (amountU > 0) {
    const release = getSetting('bonus_registration_release', 'on_first_plan');
    if (release === 'immediate') {
      creditBonus(referrerId, refereeId, 'registration', amountU, 'Bono por registro válido');
    } else {
      db.bonuses.push({
        id: nextId('bonuses'), referrer_id: referrerId, referee_id: refereeId,
        kind: 'registration', amount_usdt: amountU, status: 'pending',
        created_at: new Date().toISOString(), credited_at: null
      });
    }
  }
}

export function onFirstPlan(refereeId, plan) {
  const rel = db.referrals.find(r => r.referee_id === refereeId);
  if (!rel) return;
  const referrer = db.users.find(u => u.id === rel.referrer_id);
  if (!referrer || referrer.status !== 'active') return;

  // Liberar el bono de registro pendiente (registro válido = compró su primer plan).
  // La fila pendiente se convierte en acreditada: una sola fila y un solo abono.
  const pending = db.bonuses.find(b => b.referrer_id === referrer.id && b.referee_id === refereeId
    && b.kind === 'registration' && b.status === 'pending');
  if (pending) {
    pending.status = 'credited';
    pending.credited_at = new Date().toISOString();
    credit(referrer.id, 'referral_bonus', pending.amount_usdt, {
      refType: 'referral_bonus', refId: pending.id, description: 'Bono por registro válido (liberado)'
    });
    notify(referrer.id, 'Bonificación recibida', `Bono por registro válido (liberado): +${u2n(pending.amount_usdt).toFixed(2)} USDT`);
  }

  const pct = Number(getSetting('bonus_first_plan_pct', '0'));
  const already = db.bonuses.some(b => b.referrer_id === referrer.id && b.referee_id === refereeId && b.kind === 'first_plan');
  if (pct > 0 && !already) {
    const amountU = Math.round(plan.price_usdt * pct / 100);
    if (amountU > 0) creditBonus(referrer.id, refereeId, 'first_plan', amountU, `Bono por primer plan (nivel ${plan.level})`);
  }
}

export function onPuzzleReward(refereeId, totalU) {
  const rel = db.referrals.find(r => r.referee_id === refereeId);
  if (!rel) return;
  const referrer = db.users.find(u => u.id === rel.referrer_id);
  if (!referrer || referrer.status !== 'active') return;
  const pct = Number(getSetting('commission_puzzle_pct', '0'));
  if (pct <= 0) return;
  const amountU = Math.round(totalU * pct / 100);
  if (amountU > 0) creditBonus(referrer.id, refereeId, 'commission', amountU, 'Comisión por actividad de referido');
}

// ---- Ranking público (espejo de lib/ranking.js) ----

export function computeRanking(limit = 10) {
  return db.users
    .filter(u => u.status === 'active')
    .map(u => {
      const w = db.wallets.find(x => x.user_id === u.id);
      return {
        userId: u.id, username: u.username, avatarColor: u.avatar_color,
        earnedU: w ? w.total_earned_usdt : 0,
        puzzles: db.results.filter(r => r.user_id === u.id).length,
        level: (activePlanOf(u.id) || {}).plan?.level || 0
      };
    })
    .filter(r => r.earnedU > 0)
    .sort((a, b) => b.earnedU - a.earnedU || b.puzzles - a.puzzles)
    .slice(0, limit)
    .map((r, i) => ({
      position: i + 1, userId: r.userId, username: r.username,
      avatarColor: r.avatarColor, earned: r.earnedU / U, puzzles: r.puzzles, level: r.level
    }));
}

export function resetLocalDb() {
  localStorage.removeItem(KEY);
  db = null;
  getDb();
}
