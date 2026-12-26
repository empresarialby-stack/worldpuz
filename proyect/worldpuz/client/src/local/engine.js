// Motor local — rutas API replicadas del servidor (client/src/local/engine.js).
// Contrato idéntico a server/src/routes/* para que el frontend funcione sin cambios
// cuando se despliega solo como sitio estático (sin backend Node).
import {
  getDb, save, n2u, u2n, dayKey, dayDiff, shuffle, refCode, hexToken, isEmail, isUsername,
  isUrlSafeAddress, avatarColor, maskUsername, badRequest, hashPassword,
  PLANS, PUZZLES, ANNOUNCEMENTS, DEFAULTS, ADMIN_DEFAULT, DEMO_DEFAULT,
  getSetting, getSettings, setSetting, ensureWallet, getUserFull, getWallet,
  findUserByToken, findAdminByToken, credit, debit, notify, logActivity, audit,
  accrueUser, dailyQuota, puzzlesToday, remainingToday, puzzlePayout, makeLayout,
  onRegisterRef, onFirstPlan, onPuzzleReward, computeRanking, activePlanOf
} from './core.js';

const TX_LABELS = {
  deposit: 'Depósito acreditado', withdrawal: 'Retiro completado', plan_purchase: 'Compra de plan',
  puzzle_reward: 'Recompensa de puzzle', puzzle_bonus: 'Bono de puzzle', daily_profit: 'Ganancia diaria',
  referral_bonus: 'Bonificación por referido', admin_adjustment: 'Ajuste administrativo'
};

const txJson = (t) => ({
  id: t.id, type: t.type, label: TX_LABELS[t.type] || t.type,
  amount: u2n(t.amount_usdt), balanceAfter: u2n(t.balance_after_usdt),
  description: t.description, createdAt: t.created_at
});

const planJson = (p) => ({
  id: p.id, level: p.level, name: p.name, price: u2n(p.price_usdt),
  dailyProfit: u2n(p.daily_profit_usdt), rewardPerPuzzle: u2n(p.reward_per_puzzle_usdt),
  puzzlesPerDay: p.puzzles_per_day, durationDays: p.duration_days,
  potential: u2n(p.daily_profit_usdt * p.duration_days)
});

function userRow(u) {
  const db = getDb();
  const w = db.wallets.find(x => x.user_id === u.id);
  const cur = activePlanOf(u.id);
  const plan = cur ? cur.plan : null;
  const up = cur ? cur.up : null;
  const referrer = db.users.find(x => x.id === u.referred_by);
  return {
    id: u.id, username: u.username, email: u.email, refCode: u.ref_code, status: u.status,
    createdAt: u.created_at, registerIp: u.register_ip, referredBy: referrer ? referrer.username : null,
    level: plan ? plan.level : 0, plan: plan ? `${plan.name} (N${plan.level})` : null,
    planExpires: up ? up.expires_at : null,
    available: w ? u2n(w.available_usdt) : 0,
    totalEarned: w ? u2n(w.total_earned_usdt) : 0,
    totalDeposited: w ? u2n(w.total_deposited_usdt) : 0,
    totalWithdrawn: w ? u2n(w.total_withdrawn_usdt) : 0
  };
}

// ---- utilidades de archivos (FormData → dataURL) ----

async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(badRequest('No se pudo leer el archivo adjunto'));
    r.readAsDataURL(file);
  });
}

function parseForm(formData) {
  const fields = {};
  const files = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === 'string') fields[k] = v;
    else if (v && typeof v === 'object' && 'arrayBuffer' in v) files[k] = v;
  }
  return { fields, files };
}

// Almacena y devuelve la dataURL lista para usar en <img>.
async function putFile(file, folder, label) {
  const db = getDb();
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().slice(0, 5);
  const key = `${folder}/${label}-${Date.now()}-${hexToken(4)}.${ext}`;
  const dataUrl = await fileToDataUrl(file);
  db.files[key] = { dataUrl, created_at: new Date().toISOString() };
  return key;
}

const fileUrl = (key) => {
  const db = getDb();
  const f = key && db.files[key];
  return f ? (f.dataUrl || null) : null;
};

// ---- validación de token ----

function requireUser(ctx) {
  if (!ctx.user) {
    const e = new Error('Sesión no válida. Vuelve a iniciar sesión.');
    e.status = 401;
    throw e;
  }
  return ctx.user;
}

function requireAdmin(ctx) {
  if (!ctx.admin) {
    const e = new Error('Sesión administrativa no válida.');
    e.status = 401;
    throw e;
  }
  return ctx.admin;
}

const nowIso = () => new Date().toISOString();

// ---- NÚCLEO DE JUEGO (espejo de lib/game.js: puzzle aleatorio, imagen casi
// completa, pago por plan) ----

function startSession(user, requestedPuzzleId) {
  const db = getDb();
  let puzzle = null;
  if (requestedPuzzleId) {
    puzzle = db.puzzles.find(p => p.id === requestedPuzzleId && p.active === 1);
    if (!puzzle) throw badRequest('El puzzle no está disponible', 'PUZZLE_INACTIVE');
  } else {
    const actives = db.puzzles.filter(p => p.active === 1);
    if (!actives.length) throw badRequest('La biblioteca de puzzles está vacía. Vuelve más tarde.', 'NO_PUZZLES');
    puzzle = actives[Math.floor(Math.random() * actives.length)];
  }

  if (remainingToday(user.id) <= 0) {
    const { quota, source } = dailyQuota(user.id);
    throw badRequest(source === 'plan'
      ? 'Has completado todos los puzzles permitidos por tu plan hoy'
      : 'Has completado tus puzzles gratuitos de hoy. Adquiere un plan para más puzzles', 'DAILY_LIMIT');
  }

  // Expira partidas anteriores activas del usuario.
  for (const s of db.sessions) {
    if (s.user_id === user.id && s.status === 'active') s.status = 'expired';
  }

  const timeSeconds = Number(getSetting('puzzle_time_seconds', '90'));
  const bonusU = n2u(getSetting('puzzle_bonus_usdt', '0'));
  const payout = puzzlePayout(user.id);
  const layout = makeLayout();
  const grace = Number(getSetting('game_time_grace_seconds', '2'));
  const session = {
    id: db.sessions.reduce((m, s) => Math.max(m, s.id), 0) + 1,
    user_id: user.id, puzzle_id: puzzle.id, layout_json: JSON.stringify(layout),
    token: hexToken(16), started_at: nowIso(),
    expires_at: new Date(Date.now() + (timeSeconds + grace) * 1000).toISOString(),
    status: 'active'
  };
  db.sessions.push(session);

  return {
    sessionId: session.id, token: session.token, puzzleId: puzzle.id,
    coin: puzzle.name, symbol: puzzle.coin, image: puzzle.image_path,
    grid: 3, missingCount: 3,
    preSlots: layout.pre, missingSlots: layout.missing, trayOrder: layout.tray,
    timeSeconds, reward: u2n(payout.rewardU), bonus: u2n(bonusU),
    payoutSource: payout.source, plan: payout.plan,
    remaining: remainingToday(user.id) - 1
  };
}

function finishSession(user, { sessionId, token, placements, timedOut }) {
  const db = getDb();
  const s = db.sessions.find(x => x.id === sessionId);
  if (!s || s.user_id !== user.id) throw badRequest('Partida no encontrada', 'SESSION_NOT_FOUND');
  if (s.token !== token) throw badRequest('Token de partida inválido', 'SESSION_TOKEN');
  if (s.status !== 'active') throw badRequest('La partida ya fue cerrada', 'SESSION_CLOSED');

  const puzzle = db.puzzles.find(p => p.id === s.puzzle_id);

  if (timedOut || nowIso() > s.expires_at) {
    s.status = 'expired';
    return { timedOut: true };
  }

  const layout = JSON.parse(s.layout_json);
  const valid = Array.isArray(placements) && placements.length === layout.missing.length &&
    placements.every((p, i) => Number(p) === Number(layout.tray[i]));
  if (!valid) {
    s.status = 'rejected';
    throw badRequest('Colocación de piezas inválida', 'INVALID_PLACEMENT');
  }

  const elapsedMs = Date.now() - Date.parse(s.started_at);
  const minMs = Number(getSetting('min_game_seconds', '4')) * 1000;
  if (elapsedMs < minMs) {
    s.status = 'rejected';
    throw badRequest('Partida demasiado rápida: posible manipulación detectada', 'TOO_FAST');
  }

  if (remainingToday(user.id) <= 0) {
    s.status = 'rejected';
    throw badRequest('Límite diario de puzzles alcanzado', 'DAILY_LIMIT');
  }

  const dayK = dayKey(Number(getSetting('daily_reset_hour_utc', 0)));
  const payout = puzzlePayout(user.id);
  const rewardU = payout.rewardU;
  const bonusU = n2u(getSetting('puzzle_bonus_usdt', '0'));
  const totalU = rewardU + bonusU;

  s.status = 'completed';
  const resultId = db.results.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  db.results.push({
    id: resultId, session_id: s.id, user_id: user.id, puzzle_id: puzzle.id,
    duration_ms: elapsedMs, reward_usdt: rewardU, bonus_usdt: bonusU, total_usdt: totalU,
    day_key: dayK, completed_at: nowIso()
  });
  credit(user.id, 'puzzle_reward', rewardU, {
    refType: 'game_result', refId: resultId,
    description: `Recompensa puzzle ${puzzle.name}`
  });
  if (bonusU > 0) {
    credit(user.id, 'puzzle_bonus', bonusU, {
      refType: 'game_result', refId: resultId,
      description: `Bono puzzle ${puzzle.name}`
    });
  }

  onPuzzleReward(user.id, totalU);
  logActivity('puzzle', user, `resolvió el puzzle de ${puzzle.name}`, totalU);
  notify(user.id, 'Puzzle completado', `+${u2n(totalU).toFixed(2)} USDT acreditados por ${puzzle.name}`);

  return {
    timedOut: false,
    result: {
      resultId, reward: u2n(rewardU), bonus: u2n(bonusU), total: u2n(totalU),
      durationMs: elapsedMs, coin: puzzle.name, payoutSource: payout.source,
      completedToday: puzzlesToday(user.id), remaining: remainingToday(user.id)
    }
  };
}

// ---- TABLA DE RUTAS ----
// [método, patrón, flags, handler]  flags: 'auth' | 'admin' | 'admin-public'

const routes = [];
const route = (method, pattern, flags, handler) => routes.push({ method, parts: pattern.split('/'), flags, handler });

// ---------- PÚBLICO ----------
route('GET', 'config', [], async () => ({
  minDeposit: Number(getSetting('min_deposit_usdt', '5')),
  minWithdrawal: Number(getSetting('min_withdrawal_usdt', '10')),
  withdrawalFeePct: Number(getSetting('withdrawal_fee_pct', '2')),
  withdrawalGoalNote: getSetting('withdrawal_goal_note', 'TRC-20'),
  supportEmail: getSetting('support_email', ''),
  siteUrl: getSetting('site_url', '')
}));

route('GET', 'activity', [], async ({ query }) => {
  const db = getDb();
  const limit = Math.min(Number(query.limit) || 25, 50);
  return db.activity.slice(-limit).reverse().map(r => ({
    id: r.id, kind: r.kind, username: r.username, message: r.message,
    amount: r.amount_usdt != null ? u2n(r.amount_usdt) : null, createdAt: r.created_at
  }));
});

route('GET', 'ranking', [], async () => computeRanking(10));

route('GET', 'announcements', [], async () => {
  const db = getDb();
  return db.announcements.filter(a => a.active === 1)
    .sort((a, b) => b.id - a.id)
    .map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, createdAt: a.created_at }));
});

// ---------- AUTH ----------
route('POST', 'auth/register', [], async ({ body }) => {
  const db = getDb();
  const { username, email, password, ref } = body || {};
  for (const [k, v] of [['username', username], ['email', email], ['password', password]]) {
    if (!v) throw badRequest(`El campo ${k} es obligatorio`);
  }
  if (!isUsername(username)) throw badRequest('El nombre de usuario debe tener 3-20 caracteres (letras, números o _)');
  if (!isEmail(email)) throw badRequest('Correo electrónico inválido');
  if (String(password).length < 8) throw badRequest('La contraseña debe tener al menos 8 caracteres');

  const dup = db.users.find(u => u.username.toLowerCase() === String(username).toLowerCase() || u.email.toLowerCase() === String(email).toLowerCase());
  if (dup) throw badRequest('El nombre de usuario o el correo ya están registrados');

  let referrer = null;
  if (ref) {
    referrer = db.users.find(u => u.ref_code === String(ref).trim() && u.status === 'active');
    if (!referrer) throw badRequest('El código de invitación no es válido');
  }

  let code = refCode();
  while (db.users.some(u => u.ref_code === code)) code = refCode();

  const salt = hexToken(8);
  const user = {
    id: db.users.reduce((m, u) => Math.max(m, u.id), 0) + 1,
    username, email, password_hash: await hashPassword(String(password), salt), salt,
    avatar_color: avatarColor(username), ref_code: code,
    referred_by: referrer ? referrer.id : null, register_ip: 'local',
    status: 'active', created_at: nowIso()
  };
  db.users.push(user);
  ensureWallet(user.id);
  if (referrer) onRegisterRef(user.id, referrer.id, false);
  notify(user.id, '¡Bienvenido a Worldpuz!', 'Completa desafíos de criptomonedas, consigue recompensas e invita amigos.');
  logActivity('register', user, 'se unió a Worldpuz');

  const token = hexToken(24);
  db.tokens[token] = { userId: user.id, expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() };
  return { token, user: getUserFull(user.id) };
});

route('POST', 'auth/login', [], async ({ body }) => {
  const db = getDb();
  const { identifier, password } = body || {};
  if (!identifier || !password) throw badRequest('Credenciales incompletas');
  const id = String(identifier).trim().toLowerCase();
  const user = db.users.find(u => u.username.toLowerCase() === id || u.email.toLowerCase() === id);
  if (!user) throw badRequest('Credenciales incorrectas');
  const hash = await hashPassword(String(password), user.salt);
  if (hash !== user.password_hash) throw badRequest('Credenciales incorrectas');
  if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
  accrueUser(user.id);
  const token = hexToken(24);
  db.tokens[token] = { userId: user.id, expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() };
  return { token, user: getUserFull(user.id) };
});

// Decodifica el payload de un ID token de Google (solo demo local: sin
// verificación de firma; el backend real la hace vía tokeninfo de Google).
function decodeGoogleCredential(credential) {
  try {
    const payload = String(credential || '').split('.')[1];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(Array.from(atob(b64), c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    const info = JSON.parse(json);
    if (!info || !info.sub || !info.email) return null;
    return info;
  } catch {
    return null;
  }
}

// Acceso con Google en modo local: crea o vincula la cuenta por correo.
route('POST', 'auth/google', [], async ({ body }) => {
  const db = getDb();
  const info = decodeGoogleCredential(body?.credential);
  if (!info) throw badRequest('No se pudo validar el acceso con Google. Inténtalo de nuevo.', 'GOOGLE_INVALID');
  const email = String(info.email).toLowerCase();

  let user = db.users.find(u => u.google_sub === info.sub) ||
    db.users.find(u => (u.email || '').toLowerCase() === email);
  if (user) {
    if (!user.google_sub) user.google_sub = info.sub;
    if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
    accrueUser(user.id);
    const token = hexToken(24);
    db.tokens[token] = { userId: user.id, expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() };
    return { token, user: getUserFull(user.id), created: false };
  }

  let username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14) || 'user';
  while (db.users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    username = `${username.slice(0, 14)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 20);
  }
  let code = refCode();
  while (db.users.some(u => u.ref_code === code)) code = refCode();

  let referrer = null;
  if (body?.ref) {
    referrer = db.users.find(u => u.ref_code === String(body.ref).trim() && u.status === 'active');
  }

  user = {
    id: db.users.reduce((m, u) => Math.max(m, u.id), 0) + 1,
    username, email,
    password_hash: null, salt: null,
    google_sub: info.sub,
    avatar_color: avatarColor(username), ref_code: code,
    referred_by: referrer ? referrer.id : null, register_ip: 'local',
    status: 'active', created_at: nowIso()
  };
  db.users.push(user);
  ensureWallet(user.id);
  if (referrer) onRegisterRef(user.id, referrer.id, false);
  notify(user.id, '¡Bienvenido a Worldpuz!', 'Tu cuenta de Google está vinculada. Completa desafíos de criptomonedas, consigue recompensas e invita amigos.');
  logActivity('register', user, 'se unió a Worldpuz con Google');

  const token = hexToken(24);
  db.tokens[token] = { userId: user.id, expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() };
  return { token, user: getUserFull(user.id), created: true };
});

route('GET', 'auth/me', ['auth'], async ({ user }) => {
  accrueUser(user.id);
  const db = getDb();
  const unread = db.notifications.filter(n => n.user_id === user.id && n.read === 0).length;
  return {
    user: getUserFull(user.id), wallet: getWallet(user.id), unread,
    game: { ...dailyQuota(user.id), completedToday: puzzlesToday(user.id) }
  };
});

// ---------- PLANES ----------
route('GET', 'plans', [], async () => {
  const db = getDb();
  return db.plans.filter(p => p.active === 1).sort((a, b) => a.level - b.level).map(planJson);
});

route('POST', 'plans/:id/purchase', ['auth'], async ({ user, params }) => {
  const db = getDb();
  accrueUser(user.id);
  const plan = db.plans.find(p => p.id === Number(params.id) && p.active === 1);
  if (!plan) throw badRequest('El plan no está disponible', 'PLAN_INACTIVE');

  const full = getUserFull(user.id);
  const current = full.plan;
  if (current) {
    if (current.level >= plan.level) {
      throw badRequest(`Ya tienes el plan ${current.name} (nivel ${current.level}). Solo puedes subir a un nivel superior.`, 'PLAN_DOWNGRADE');
    }
    const curUp = activePlanOf(user.id);
    if (curUp) curUp.up.status = 'replaced';
  }

  const expires = new Date(Date.now() + plan.duration_days * 86400000).toISOString();
  debit(user.id, 'plan_purchase', plan.price_usdt, { refType: 'plan', refId: plan.id, description: `Compra del plan ${plan.name} (nivel ${plan.level})` });
  const upId = db.userPlans.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  db.userPlans.push({
    id: upId, user_id: user.id, plan_id: plan.id, started_at: nowIso(), expires_at: expires,
    last_accrual_day: dayKey(Number(getSetting('daily_reset_hour_utc', 0))), status: 'active'
  });

  const hadEarlierPlan = db.userPlans.some(x => x.user_id === user.id && x.id !== upId);
  if (!hadEarlierPlan) onFirstPlan(user.id, plan);

  logActivity('plan', full, `adquirió el plan ${plan.name} (Nivel ${plan.level})`, plan.price_usdt);
  notify(user.id, 'Plan activado', `${plan.name} activo hasta ${expires.slice(0, 10)}. ${plan.puzzles_per_day} puzzles diarios disponibles.`);
  return { user: getUserFull(user.id), wallet: getWallet(user.id) };
});

// ---------- JUEGO ----------
route('GET', 'game/puzzles', ['auth'], async ({ user }) => {
  const db = getDb();
  const payout = puzzlePayout(user.id);
  const { quota, source } = dailyQuota(user.id);
  const completedToday = puzzlesToday(user.id);
  const rows = db.puzzles.filter(p => p.active === 1).sort((a, b) => a.id - b.id);
  return {
    grid: 3,
    piecesToDrag: 3,
    quota,
    source,
    completedToday,
    remaining: Math.max(0, quota - completedToday),
    reward: u2n(payout.rewardU),
    rewardSource: payout.source,
    plan: payout.plan,
    bonus: u2n(Number(getSetting('puzzle_bonus_usdt', '0'))),
    timeSeconds: Number(getSetting('puzzle_time_seconds', '90')),
    puzzles: rows.map(p => ({ id: p.id, name: p.name, symbol: p.coin, image: p.image_path }))
  };
});

route('GET', 'game/status', ['auth'], async ({ user }) => {
  const { quota, source } = dailyQuota(user.id);
  const completedToday = puzzlesToday(user.id);
  const resetHour = Number(getSetting('daily_reset_hour_utc', 0));
  const dayK = dayKey(resetHour);
  const db = getDb();
  const earnedTodayU = db.transactions
    .filter(t => t.user_id === user.id && t.day_key === dayK && ['puzzle_reward', 'puzzle_bonus', 'daily_profit'].includes(t.type))
    .reduce((s, t) => s + t.amount_usdt, 0);
  const nextReset = new Date();
  nextReset.setUTCHours(resetHour, 0, 0, 0);
  if (nextReset.getTime() <= Date.now()) nextReset.setUTCDate(nextReset.getUTCDate() + 1);
  return {
    quota, source, completedToday, remaining: Math.max(0, quota - completedToday),
    earnedToday: u2n(earnedTodayU), resetsAt: nextReset.toISOString()
  };
});

route('POST', 'game/start', ['auth'], async ({ user, body }) => {
  const puzzleId = Number(body?.puzzleId) || undefined;
  return { session: startSession(user, puzzleId) };
});

route('POST', 'game/finish', ['auth'], async ({ user, body }) => {
  const { sessionId, token, placements, timedOut } = body || {};
  if (!sessionId || !token) throw badRequest('Datos de partida incompletos');
  const out = finishSession(user, { sessionId: Number(sessionId), token, placements, timedOut: !!timedOut });
  if (out.timedOut) {
    return { timedOut: true, message: 'Se agotó el tiempo. La partida no otorga recompensa.', wallet: getWallet(user.id) };
  }
  return { timedOut: false, result: out.result, wallet: getWallet(user.id) };
});

// ---------- CARTERA ----------
route('GET', 'wallet', ['auth'], async ({ user }) => {
  const db = getDb();
  const transactions = db.transactions.filter(t => t.user_id === user.id)
    .sort((a, b) => b.id - a.id).slice(0, 20).map(txJson);
  return { wallet: getWallet(user.id), transactions };
});

route('GET', 'wallet/transactions', ['auth'], async ({ user, query }) => {
  const db = getDb();
  const lim = Math.min(Number(query.limit) || 50, 200);
  const off = Number(query.offset) || 0;
  let rows = db.transactions.filter(t => t.user_id === user.id);
  if (query.type) rows = rows.filter(t => t.type === String(query.type));
  return { transactions: rows.sort((a, b) => b.id - a.id).slice(off, off + lim).map(txJson) };
});

const parseNetworks = (key, fallback = '[]') => {
  let networks = [];
  try { networks = JSON.parse(getSetting(key, fallback)); } catch { networks = []; }
  return networks;
};

route('GET', 'wallet/deposit-info', ['auth'], async () => {
  let methods = [];
  try { methods = JSON.parse(getSetting('payment_methods', '[]')); } catch { methods = []; }
  return {
    networks: parseNetworks('deposit_networks'),
    paymentMethods: methods.filter(m => m.active),
    minDeposit: Number(getSetting('min_deposit_usdt', '5')),
    supportEmail: getSetting('support_email', ''),
    instructions: [
      'Envía USDT desde tu billetera externa a la dirección de la red seleccionada.',
      'Realiza un único envío por solicitud e indica el hash (TXID) de la transacción.',
      'Adjunta el comprobante de la transferencia (captura o PDF).',
      'El equipo verificará el depósito en la red y acreditará el saldo en tu cuenta.'
    ]
  };
});

route('POST', 'wallet/deposits', ['auth'], async ({ user, fields, files }) => {
  const db = getDb();
  const min = Number(getSetting('min_deposit_usdt', '5'));
  const amount = Number(fields.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El depósito mínimo es ${min} USDT`);
  const net = parseNetworks('deposit_networks').find(n => n.key === String(fields.network || ''));
  if (!net) throw badRequest('Red de pago no válida');
  const txid = String(fields.txid || '').trim().slice(0, 120) || null;

  let proofPath = null;
  if (files.proof) proofPath = await putFile(files.proof, 'proofs', 'dep');

  const id = db.deposits.reduce((m, d) => Math.max(m, d.id), 0) + 1;
  db.deposits.push({
    id, user_id: user.id, amount_usdt: n2u(amount), network: net.key, txid, proof_path: proofPath,
    status: 'pending', reviewed_by: null, note: null, created_at: nowIso(), reviewed_at: null
  });
  return {
    deposit: { id, amount, network: net.key, status: 'pending', createdAt: nowIso() },
    message: 'Solicitud de depósito registrada. El equipo verificará la transacción en la red.'
  };
});

route('GET', 'wallet/deposits', ['auth'], async ({ user }) => {
  const db = getDb();
  return db.deposits.filter(d => d.user_id === user.id).sort((a, b) => b.id - a.id).slice(0, 50)
    .map(d => ({
      id: d.id, amount: u2n(d.amount_usdt), network: d.network, txid: d.txid,
      hasProof: !!d.proof_path, status: d.status, note: d.note,
      createdAt: d.created_at, reviewedAt: d.reviewed_at
    }));
});

route('GET', 'wallet/withdraw-info', ['auth'], async ({ user }) => ({
  networks: parseNetworks('withdraw_networks'),
  minWithdrawal: Number(getSetting('min_withdrawal_usdt', '10')),
  feePct: Number(getSetting('withdrawal_fee_pct', '2')),
  wallet: getWallet(user.id)
}));

route('POST', 'wallet/withdrawals', ['auth'], async ({ user, body }) => {
  const db = getDb();
  const min = Number(getSetting('min_withdrawal_usdt', '10'));
  const feePct = Number(getSetting('withdrawal_fee_pct', '0'));
  const networks = parseNetworks('withdraw_networks');
  const amount = Number(body?.amount);
  const network = String(body?.network || '');
  const address = String(body?.address || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El retiro mínimo es ${min} USDT`);
  if (!networks.some(n => n.key === network)) throw badRequest('Red no válida');
  const validator = isUrlSafeAddress[network];
  if (validator && !validator(address)) throw badRequest('La dirección de billetera no es válida para la red seleccionada');

  const w = getWallet(user.id);
  if (amount > w.available) throw badRequest('Saldo disponible insuficiente', 'INSUFFICIENT_FUNDS');

  const amountU = n2u(amount);
  const feeU = Math.round(amountU * feePct / 100);
  const netU = amountU - feeU;
  const id = db.withdrawals.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  db.withdrawals.push({
    id, user_id: user.id, amount_usdt: amountU, fee_usdt: feeU, net_usdt: netU,
    network, address, status: 'pending', reviewed_by: null, note: null,
    created_at: nowIso(), reviewed_at: null, completed_at: null
  });
  return {
    withdrawal: { id, amount, fee: u2n(feeU), net: u2n(netU), network, address, status: 'pending', createdAt: nowIso() },
    wallet: w,
    message: 'Solicitud de retiro registrada. Será revisada por el equipo.'
  };
});

route('GET', 'wallet/withdrawals', ['auth'], async ({ user }) => {
  const db = getDb();
  return db.withdrawals.filter(d => d.user_id === user.id).sort((a, b) => b.id - a.id).slice(0, 50)
    .map(d => ({
      id: d.id, amount: u2n(d.amount_usdt), fee: u2n(d.fee_usdt), net: u2n(d.net_usdt),
      network: d.network, address: d.address, status: d.status, note: d.note,
      createdAt: d.created_at, reviewedAt: d.reviewed_at, completedAt: d.completed_at
    }));
});

// ---------- REFERIDOS ----------
route('GET', 'referrals', ['auth'], async ({ user }) => {
  const db = getDb();
  const relations = db.referrals.filter(r => r.referrer_id === user.id);
  const guests = relations.map(re => {
    const u = db.users.find(x => x.id === re.referee_id);
    return {
      id: u.id, username: u.username, joinedAt: u.created_at, status: u.status,
      puzzles: db.results.filter(r => r.user_id === u.id).length,
      hasPlan: !!activePlanOf(u.id)
    };
  });
  const bonuses = db.bonuses.filter(b => b.referrer_id === user.id);
  const credited = bonuses.filter(b => b.status === 'credited').reduce((s, b) => s + b.amount_usdt, 0);
  const pending = bonuses.filter(b => b.status === 'pending').reduce((s, b) => s + b.amount_usdt, 0);
  const me = db.users.find(u => u.id === user.id);
  return {
    code: me.ref_code,
    link: `${getSetting('site_url', '')}/register?ref=${me.ref_code}`,
    stats: {
      total: relations.length,
      active: guests.filter(g => g.puzzles > 0).length,
      withPlan: guests.filter(g => g.hasPlan).length,
      bonusesCredited: u2n(credited), bonusesPending: u2n(pending)
    },
    config: {
      registrationBonus: Number(getSetting('bonus_registration_usdt', '0')),
      registrationRelease: getSetting('bonus_registration_release', 'on_first_plan'),
      firstPlanPct: Number(getSetting('bonus_first_plan_pct', '0')),
      commissionPct: Number(getSetting('commission_puzzle_pct', '0'))
    },
    history: bonuses.sort((a, b) => b.id - a.id).slice(0, 50).map(b => ({
      id: b.id, kind: b.kind, status: b.status, amount: u2n(b.amount_usdt),
      refereeName: (db.users.find(x => x.id === b.referee_id) || {}).username || '',
      createdAt: b.created_at, creditedAt: b.credited_at
    })),
    guests: guests.sort((a, b) => (a.joinedAt < b.joinedAt ? 1 : -1)).slice(0, 100)
  };
});

// ---------- SOPORTE ----------
route('GET', 'support/tickets', ['auth'], async ({ user }) => {
  const db = getDb();
  return db.tickets.filter(t => t.user_id === user.id).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
    .slice(0, 50)
    .map(t => {
      const msgs = db.messages.filter(m => m.ticket_id === t.id);
      return {
        id: t.id, subject: t.subject, status: t.status, messages: msgs.length,
        lastMessage: (msgs[msgs.length - 1] || {}).body || '',
        createdAt: t.created_at, updatedAt: t.updated_at
      };
    });
});

route('POST', 'support/tickets', ['auth'], async ({ user, body }) => {
  const db = getDb();
  const subject = String(body?.subject || '').trim().slice(0, 120);
  const text = String(body?.body || '').trim().slice(0, 2000);
  if (!subject) throw badRequest('Indica un asunto');
  if (!text) throw badRequest('Escribe tu consulta');
  const id = db.tickets.reduce((m, t) => Math.max(m, t.id), 0) + 1;
  db.tickets.push({ id, user_id: user.id, subject, status: 'open', created_at: nowIso(), updated_at: nowIso() });
  db.messages.push({ id: db.messages.reduce((m, x) => Math.max(m, x.id), 0) + 1, ticket_id: id, sender: 'user', body: text, image_path: null, created_at: nowIso() });
  return { ticketId: id };
});

route('GET', 'support/tickets/:id', ['auth'], async ({ user, params }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id) && x.user_id === user.id);
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  const msgs = db.messages.filter(m => m.ticket_id === t.id).sort((a, b) => a.id - b.id);
  return {
    ticket: { id: t.id, subject: t.subject, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at },
    messages: msgs.map(m => ({
      id: m.id, sender: m.sender, body: m.body,
      image: m.image_path ? fileUrl(m.image_path) : null, createdAt: m.created_at
    }))
  };
});

route('POST', 'support/tickets/:id/messages', ['auth'], async ({ user, params, fields, files }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id) && x.user_id === user.id);
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  if (t.status === 'closed') throw badRequest('El ticket está cerrado. Abre uno nuevo si necesitas más ayuda.');
  const text = String(fields.body || '').trim().slice(0, 2000);
  const image = files.image ? await putFile(files.image, 'support', 'msg') : null;
  if (!text && !image) throw badRequest('Escribe un mensaje o adjunta una imagen');
  db.messages.push({ id: db.messages.reduce((m, x) => Math.max(m, x.id), 0) + 1, ticket_id: t.id, sender: 'user', body: text, image_path: image, created_at: nowIso() });
  t.status = 'open';
  t.updated_at = nowIso();
  return { ok: true };
});

route('POST', 'support/tickets/:id/close', ['auth'], async ({ user, params }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id) && x.user_id === user.id);
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  t.status = 'closed';
  t.updated_at = nowIso();
  return { ok: true };
});

// ---------- NOTIFICACIONES ----------
route('GET', 'notifications', ['auth'], async ({ user }) => {
  const db = getDb();
  const rows = db.notifications.filter(n => n.user_id === user.id).sort((a, b) => b.id - a.id).slice(0, 40);
  const unread = db.notifications.filter(n => n.user_id === user.id && n.read === 0).length;
  return {
    unread,
    notifications: rows.map(n => ({ id: n.id, title: n.title, body: n.body, read: !!n.read, createdAt: n.created_at }))
  };
});

route('POST', 'notifications/read', ['auth'], async ({ user }) => {
  const db = getDb();
  for (const n of db.notifications) if (n.user_id === user.id) n.read = 1;
  return { ok: true };
});

// ---------- ADMIN ----------
route('POST', 'admin/login', ['admin-public'], async ({ body }) => {
  const db = getDb();
  const { username, password } = body || {};
  if (!username || !password) throw badRequest('Usuario y contraseña obligatorios');
  const admin = db.admins.find(a => a.username.toLowerCase() === String(username).trim().toLowerCase());
  if (!admin) throw badRequest('Credenciales administrativas incorrectas');
  const hash = await hashPassword(String(password), admin.salt);
  if (hash !== admin.password_hash) throw badRequest('Credenciales administrativas incorrectas');
  audit(admin.id, admin.username, 'login', 'session', admin.id, 'Inicio de sesión administrativo');
  const token = hexToken(24);
  db.adminTokens[token] = { adminId: admin.id, expires: new Date(Date.now() + 12 * 3600 * 1000).toISOString() };
  return { token, admin: { id: admin.id, username: admin.username, role: admin.role } };
});

route('GET', 'admin/users', ['admin'], async ({ query }) => {
  const db = getDb();
  const q = String(query.q || '').trim();
  const status = String(query.status || '');
  let rows = db.users.slice().sort((a, b) => b.id - a.id);
  if (q) rows = rows.filter(u => u.username.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()) || String(u.id) === q);
  else if (status) rows = rows.filter(u => u.status === status);
  return rows.slice(0, 200).map(userRow);
});

route('GET', 'admin/users/:id', ['admin'], async ({ params }) => {
  const db = getDb();
  const u = db.users.find(x => x.id === Number(params.id));
  if (!u) { const e = badRequest('Usuario no encontrado'); e.status = 404; throw e; }
  const base = userRow(u);
  base.transactions = db.transactions.filter(t => t.user_id === u.id).sort((a, b) => b.id - a.id).slice(0, 50)
    .map(t => ({ type: t.type, amount: u2n(t.amount_usdt), balanceAfter: u2n(t.balance_after_usdt), description: t.description, createdAt: t.created_at }));
  base.plans = db.userPlans.filter(x => x.user_id === u.id).sort((a, b) => b.id - a.id)
    .map(x => {
      const p = db.plans.find(pp => pp.id === x.plan_id);
      return { name: p ? p.name : '', level: p ? p.level : 0, status: x.status, started_at: x.started_at, expires_at: x.expires_at };
    });
  base.referrals = db.referrals.filter(r => r.referrer_id === u.id).length;
  base.puzzles = db.results.filter(r => r.user_id === u.id).length;
  return base;
});

const adminUserAction = (fn) => async ({ admin, params, body }) => {
  const db = getDb();
  const out = await fn(Number(params.id), body || {}, admin);
  return out;
};

route('POST', 'admin/users/:id/suspend', ['admin'], adminUserAction(async (id, _b, admin) => {
  const db = getDb();
  const u = db.users.find(x => x.id === id);
  if (!u) { const e = badRequest('Usuario no encontrado'); e.status = 404; throw e; }
  u.status = 'suspended';
  notify(u.id, 'Cuenta suspendida', 'Tu cuenta ha sido suspendida. Contacta con soporte.');
  audit(admin.id, admin.username, 'suspend_user', 'user', id, '');
  return { ok: true };
}));

route('POST', 'admin/users/:id/reactivate', ['admin'], adminUserAction(async (id, _b, admin) => {
  const db = getDb();
  const u = db.users.find(x => x.id === id);
  if (!u) { const e = badRequest('Usuario no encontrado'); e.status = 404; throw e; }
  u.status = 'active';
  notify(u.id, 'Cuenta reactivada', 'Tu cuenta vuelve a estar activa. ¡Bienvenido de nuevo!');
  audit(admin.id, admin.username, 'reactivate_user', 'user', id, '');
  return { ok: true };
}));

route('POST', 'admin/users/:id/adjust', ['admin'], adminUserAction(async (id, body, admin) => {
  const db = getDb();
  const amount = Number(body.amount);
  const reason = String(body.reason || '').trim();
  if (!Number.isFinite(amount) || amount === 0) throw badRequest('Cantidad de ajuste inválida');
  if (!reason) throw badRequest('Indica el motivo del ajuste');
  const u = db.users.find(x => x.id === id);
  if (!u) { const e = badRequest('Usuario no encontrado'); e.status = 404; throw e; }
  const amountU = n2u(amount);
  const balanceAfter = amountU > 0
    ? credit(u.id, 'admin_adjustment', amountU, { refType: 'admin', refId: admin.id, description: `Ajuste administrativo: ${reason}` })
    : debit(u.id, 'admin_adjustment', -amountU, { refType: 'admin', refId: admin.id, description: `Ajuste administrativo: ${reason}` });
  notify(u.id, 'Saldo ajustado', `${amount > 0 ? '+' : ''}${amount.toFixed(2)} USDT — ${reason}`);
  audit(admin.id, admin.username, 'adjust_balance', 'user', u.id, { amount, reason });
  return { ok: true, balanceAfter: u2n(balanceAfter) };
}));

// ---- Admin: planes ----
const adminPlanJson = (p) => ({
  id: p.id, level: p.level, name: p.name, price: u2n(p.price_usdt),
  dailyProfit: u2n(p.daily_profit_usdt), rewardPerPuzzle: u2n(p.reward_per_puzzle_usdt),
  puzzlesPerDay: p.puzzles_per_day, durationDays: p.duration_days, active: !!p.active,
  activeUsers: getDb().userPlans.filter(x => x.plan_id === p.id && x.status === 'active').length
});

route('GET', 'admin/plans', ['admin'], async () => {
  const db = getDb();
  return db.plans.slice().sort((a, b) => a.level - b.level).map(adminPlanJson);
});

function readPlanBody(body) {
  const level = Number(body.level);
  const name = String(body.name || '').trim().slice(0, 40);
  const price = Number(body.price);
  const dailyProfit = Number(body.dailyProfit);
  const rewardPerPuzzle = Number(body.rewardPerPuzzle || 0);
  const puzzlesPerDay = Number(body.puzzlesPerDay);
  const durationDays = Number(body.durationDays || 30);
  if (!Number.isInteger(level) || level < 1 || level > 99) throw badRequest('Nivel inválido');
  if (!name) throw badRequest('Nombre del plan obligatorio');
  if (!Number.isFinite(price) || price <= 0) throw badRequest('Precio inválido');
  if (!Number.isFinite(dailyProfit) || dailyProfit < 0) throw badRequest('Ganancia diaria inválida');
  if (!Number.isInteger(puzzlesPerDay) || puzzlesPerDay < 0) throw badRequest('Puzzles diarios inválidos');
  if (!Number.isInteger(durationDays) || durationDays < 1) throw badRequest('Duración inválida');
  return { level, name, price: n2u(price), dailyProfit: n2u(dailyProfit), rewardPerPuzzle: n2u(rewardPerPuzzle), puzzlesPerDay, durationDays };
}

route('POST', 'admin/plans', ['admin'], async ({ body, admin }) => {
  const db = getDb();
  const p = readPlanBody(body || {});
  if (db.plans.some(x => x.level === p.level)) throw badRequest('Ya existe un plan con ese nivel');
  const id = db.plans.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  db.plans.push({ id, ...p, active: 1 });
  audit(admin.id, admin.username, 'create_plan', 'plan', id, p);
  return { ok: true };
});

route('PUT', 'admin/plans/:id', ['admin'], async ({ body, params, admin }) => {
  const db = getDb();
  const existing = db.plans.find(x => x.id === Number(params.id));
  if (!existing) { const e = badRequest('Plan no encontrado'); e.status = 404; throw e; }
  const p = readPlanBody({ ...body, level: body.level ?? existing.level });
  Object.assign(existing, p);
  audit(admin.id, admin.username, 'update_plan', 'plan', existing.id, p);
  return { ok: true };
});

route('POST', 'admin/plans/:id/toggle', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const existing = db.plans.find(x => x.id === Number(params.id));
  if (!existing) { const e = badRequest('Plan no encontrado'); e.status = 404; throw e; }
  existing.active = existing.active ? 0 : 1;
  audit(admin.id, admin.username, existing.active ? 'enable_plan' : 'disable_plan', 'plan', existing.id, '');
  return { ok: true, active: !!existing.active };
});

// ---- Admin: biblioteca ----
route('GET', 'admin/library/puzzles', ['admin'], async () => {
  const db = getDb();
  return db.puzzles.slice().sort((a, b) => a.id - b.id).map(p => {
    const plays = db.results.filter(r => r.puzzle_id === p.id).length;
    const paid = db.results.filter(r => r.puzzle_id === p.id).reduce((s, r) => s + r.total_usdt, 0);
    return {
      id: p.id, name: p.name, coin: p.coin, image: p.image_path, active: !!p.active,
      createdAt: p.created_at, plays, paid: u2n(paid)
    };
  });
});

route('POST', 'admin/library/puzzles', ['admin'], async ({ fields, files, admin }) => {
  const db = getDb();
  const name = String(fields.name || '').trim().slice(0, 60);
  const coin = String(fields.coin || '').trim().slice(0, 12);
  if (!name) throw badRequest('Indica el nombre de la imagen');
  if (!files.image) throw badRequest('Adjunta una imagen (svg, png, jpg o webp)');
  const imagePath = await putFile(files.image, 'puzzles', 'p');
  const id = db.puzzles.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  db.puzzles.push({ id, name, coin, image_path: imagePath, active: 1, created_at: nowIso() });
  audit(admin.id, admin.username, 'upload_puzzle', 'puzzle', id, name);
  return { ok: true, id };
});

route('PUT', 'admin/library/puzzles/:id', ['admin'], async ({ fields, files, params, admin }) => {
  const db = getDb();
  const p = db.puzzles.find(x => x.id === Number(params.id));
  if (!p) { const e = badRequest('Puzzle no encontrado'); e.status = 404; throw e; }
  p.name = String(fields.name ?? p.name).trim().slice(0, 60) || p.name;
  p.coin = String(fields.coin ?? p.coin).trim().slice(0, 12) || p.coin;
  if (files.image) p.image_path = await putFile(files.image, 'puzzles', 'p');
  audit(admin.id, admin.username, 'update_puzzle', 'puzzle', p.id, p.name);
  return { ok: true };
});

route('POST', 'admin/library/puzzles/:id/toggle', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const p = db.puzzles.find(x => x.id === Number(params.id));
  if (!p) { const e = badRequest('Puzzle no encontrado'); e.status = 404; throw e; }
  p.active = p.active ? 0 : 1;
  audit(admin.id, admin.username, p.active ? 'enable_puzzle' : 'disable_puzzle', 'puzzle', p.id, '');
  return { ok: true, active: !!p.active };
});

// ---- Admin: finanzas ----
route('GET', 'admin/finance/deposits', ['admin'], async ({ query }) => {
  const db = getDb();
  let rows = db.deposits.slice().sort((a, b) => b.id - a.id);
  if (query.status) rows = rows.filter(d => d.status === String(query.status));
  return rows.slice(0, 200).map(d => {
    const u = db.users.find(x => x.id === d.user_id);
    return {
      id: d.id, username: u ? u.username : '', userId: d.user_id,
      amount: u2n(d.amount_usdt), network: d.network, txid: d.txid,
      proofUrl: d.proof_path ? fileUrl(d.proof_path) : null,
      status: d.status, note: d.note, createdAt: d.created_at, reviewedAt: d.reviewed_at
    };
  });
});

route('POST', 'admin/finance/deposits/:id/approve', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const d = db.deposits.find(x => x.id === Number(params.id));
  if (!d) { const e = badRequest('Depósito no encontrado'); e.status = 404; throw e; }
  if (d.status !== 'pending') throw badRequest('El depósito ya fue revisado');
  const u = db.users.find(x => x.id === d.user_id);
  d.status = 'approved';
  d.reviewed_by = admin.id;
  d.reviewed_at = nowIso();
  credit(u.id, 'deposit', d.amount_usdt, { refType: 'deposit', refId: d.id, description: `Depósito USDT (${d.network}) verificado` });
  notify(u.id, 'Depósito acreditado', `+${u2n(d.amount_usdt).toFixed(2)} USDT (${d.network})`);
  logActivity('deposit', u, 'completó un depósito', d.amount_usdt);
  audit(admin.id, admin.username, 'approve_deposit', 'deposit', d.id, { amount: u2n(d.amount_usdt), user: u.username });
  return { ok: true };
});

route('POST', 'admin/finance/deposits/:id/reject', ['admin'], async ({ params, body, admin }) => {
  const db = getDb();
  const d = db.deposits.find(x => x.id === Number(params.id));
  if (!d) { const e = badRequest('Depósito no encontrado'); e.status = 404; throw e; }
  if (d.status !== 'pending') throw badRequest('El depósito ya fue revisado');
  const note = String(body?.note || '').trim().slice(0, 300);
  d.status = 'rejected';
  d.reviewed_by = admin.id;
  d.reviewed_at = nowIso();
  d.note = note;
  notify(d.user_id, 'Depósito rechazado', note || 'La transacción no pudo verificarse en la red.');
  audit(admin.id, admin.username, 'reject_deposit', 'deposit', d.id, { note });
  return { ok: true };
});

route('GET', 'admin/finance/withdrawals', ['admin'], async ({ query }) => {
  const db = getDb();
  let rows = db.withdrawals.slice().sort((a, b) => b.id - a.id);
  if (query.status) rows = rows.filter(w => w.status === String(query.status));
  return rows.slice(0, 200).map(w => {
    const u = db.users.find(x => x.id === w.user_id);
    return {
      id: w.id, username: u ? u.username : '', userId: w.user_id,
      amount: u2n(w.amount_usdt), fee: u2n(w.fee_usdt), net: u2n(w.net_usdt),
      network: w.network, address: w.address, status: w.status, note: w.note,
      createdAt: w.created_at, reviewedAt: w.reviewed_at, completedAt: w.completed_at
    };
  });
});

const loadWithdrawal = (id, expected) => {
  const db = getDb();
  const w = db.withdrawals.find(x => x.id === Number(id));
  if (!w) { const e = badRequest('Retiro no encontrado'); e.status = 404; throw e; }
  if (expected && !expected.includes(w.status)) throw badRequest(`Estado actual "${w.status}" no permite esta acción`);
  return w;
};

route('POST', 'admin/finance/withdrawals/:id/review', ['admin'], async ({ params, admin }) => {
  const w = loadWithdrawal(params.id, ['pending']);
  w.status = 'reviewing';
  w.reviewed_by = admin.id;
  w.reviewed_at = nowIso();
  audit(admin.id, admin.username, 'review_withdrawal', 'withdrawal', w.id, '');
  return { ok: true };
});

route('POST', 'admin/finance/withdrawals/:id/approve', ['admin'], async ({ params, admin }) => {
  const w = loadWithdrawal(params.id, ['pending', 'reviewing']);
  const db = getDb();
  const u = db.users.find(x => x.id === w.user_id);
  w.status = 'processing';
  w.reviewed_by = admin.id;
  w.reviewed_at = nowIso();
  debit(u.id, 'withdrawal', w.amount_usdt, { refType: 'withdrawal', refId: w.id, description: `Retiro USDT (${w.network}) aprobado` });
  notify(u.id, 'Retiro aprobado', `Se debitaron ${u2n(w.amount_usdt).toFixed(2)} USDT. El pago se está procesando.`);
  audit(admin.id, admin.username, 'approve_withdrawal', 'withdrawal', w.id, { amount: u2n(w.amount_usdt), user: u.username });
  return { ok: true };
});

route('POST', 'admin/finance/withdrawals/:id/complete', ['admin'], async ({ params, admin }) => {
  const w = loadWithdrawal(params.id, ['processing']);
  const db = getDb();
  const u = db.users.find(x => x.id === w.user_id);
  w.status = 'completed';
  w.completed_at = nowIso();
  notify(u.id, 'Retiro completado', `${u2n(w.net_usdt).toFixed(2)} USDT enviados a tu billetera (${w.network}).`);
  logActivity('withdrawal', u, 'completó un retiro', w.net_usdt);
  audit(admin.id, admin.username, 'complete_withdrawal', 'withdrawal', w.id, '');
  return { ok: true };
});

route('POST', 'admin/finance/withdrawals/:id/reject', ['admin'], async ({ params, body, admin }) => {
  const w = loadWithdrawal(params.id, ['pending', 'reviewing']);
  const note = String(body?.note || '').trim().slice(0, 300);
  w.status = 'rejected';
  w.reviewed_by = admin.id;
  w.reviewed_at = nowIso();
  w.note = note;
  notify(w.user_id, 'Retiro rechazado', note || 'La solicitud no pudo procesarse. Revisa los datos e inténtalo de nuevo.');
  audit(admin.id, admin.username, 'reject_withdrawal', 'withdrawal', w.id, { note });
  return { ok: true };
});

route('GET', 'admin/finance/transactions', ['admin'], async ({ query }) => {
  const db = getDb();
  const type = String(query.type || '');
  const userId = Number(query.userId || 0);
  return db.transactions.slice().sort((a, b) => b.id - a.id)
    .filter(t => (!type || t.type === type) && (!userId || t.user_id === userId))
    .slice(0, 200)
    .map(t => {
      const u = db.users.find(x => x.id === t.user_id);
      return {
        id: t.id, username: u ? u.username : '', userId: t.user_id, type: t.type,
        amount: u2n(t.amount_usdt), balanceAfter: u2n(t.balance_after_usdt),
        description: t.description, createdAt: t.created_at
      };
    });
});

// ---- Admin: referidos ----
route('GET', 'admin/referrals', ['admin'], async () => {
  const db = getDb();
  const relations = db.referrals.slice().sort((a, b) => b.id - a.id).slice(0, 200).map(r => {
    const referrer = db.users.find(x => x.id === r.referrer_id);
    const referee = db.users.find(x => x.id === r.referee_id);
    return {
      id: r.id, referrer: referrer ? referrer.username : '', referee: referee ? referee.username : '',
      hasPlan: !!activePlanOf(r.referee_id), ipMatch: !!r.ip_match, createdAt: r.created_at,
      fraudFlag: !!r.ip_match
    };
  });
  const bonuses = db.bonuses.slice().sort((a, b) => b.id - a.id).slice(0, 200).map(b => ({
    id: b.id,
    referrer: (db.users.find(x => x.id === b.referrer_id) || {}).username || '',
    referee: (db.users.find(x => x.id === b.referee_id) || {}).username || '',
    kind: b.kind, amount: u2n(b.amount_usdt), status: b.status,
    createdAt: b.created_at, creditedAt: b.credited_at
  }));
  return {
    config: {
      bonusRegistration: Number(getSetting('bonus_registration_usdt', '0')),
      bonusRegistrationRelease: getSetting('bonus_registration_release', 'on_first_plan'),
      bonusFirstPlanPct: Number(getSetting('bonus_first_plan_pct', '0')),
      commissionPuzzlePct: Number(getSetting('commission_puzzle_pct', '0'))
    },
    relations, bonuses
  };
});

route('POST', 'admin/referrals/bonuses/:id/release', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const b = db.bonuses.find(x => x.id === Number(params.id));
  if (!b) { const e = badRequest('Bono no encontrado'); e.status = 404; throw e; }
  if (b.status !== 'pending') throw badRequest('El bono ya está acreditado');
  b.status = 'credited';
  b.credited_at = nowIso();
  credit(b.referrer_id, 'referral_bonus', b.amount_usdt, {
    refType: 'referral_bonus', refId: b.id, description: 'Bono de referido liberado por administración'
  });
  notify(b.referrer_id, 'Bonificación liberada', `+${u2n(b.amount_usdt).toFixed(2)} USDT`);
  audit(admin.id, admin.username, 'release_bonus', 'referral_bonus', b.id, '');
  return { ok: true };
});

// ---- Admin: estadísticas ----
route('GET', 'admin/stats/overview', ['admin'], async () => {
  const db = getDb();
  const rewardsU = db.transactions.filter(t => ['puzzle_reward', 'puzzle_bonus', 'daily_profit'].includes(t.type)).reduce((s, t) => s + t.amount_usdt, 0);
  const weekAgo = Date.now() - 7 * 86400000;
  return {
    users: db.users.length,
    usersActive: db.users.filter(u => u.status === 'active').length,
    usersNew7d: db.users.filter(u => Date.parse(u.created_at) >= weekAgo).length,
    activePlans: db.userPlans.filter(x => x.status === 'active').length,
    puzzlesCompleted: db.results.length,
    rewardsCredited: u2n(rewardsU),
    depositsApproved: u2n(db.deposits.filter(d => d.status === 'approved').reduce((s, d) => s + d.amount_usdt, 0)),
    depositsPending: db.deposits.filter(d => d.status === 'pending').length,
    withdrawalsCompleted: u2n(db.withdrawals.filter(w => ['processing', 'completed'].includes(w.status)).reduce((s, w) => s + w.amount_usdt, 0)),
    withdrawalsPending: db.withdrawals.filter(w => ['pending', 'reviewing'].includes(w.status)).length,
    referrals: db.referrals.length,
    openTickets: db.tickets.filter(t => t.status !== 'closed').length,
    referralBonusesPaid: u2n(db.bonuses.filter(b => b.status === 'credited').reduce((s, b) => s + b.amount_usdt, 0))
  };
});

route('GET', 'admin/stats/daily', ['admin'], async ({ query }) => {
  const db = getDb();
  const days = Math.min(Number(query.days) || 14, 60);
  const resetHour = Number(getSetting('daily_reset_hour_utc', 0));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(resetHour - i * 24);
    const rewards = db.transactions.filter(t => t.day_key === key && ['puzzle_reward', 'puzzle_bonus', 'daily_profit'].includes(t.type)).reduce((s, t) => s + t.amount_usdt, 0);
    const deps = db.deposits.filter(d => d.status === 'approved' && (d.reviewed_at || '').slice(0, 10) === key).reduce((s, d) => s + d.amount_usdt, 0);
    const wds = db.withdrawals.filter(w => ['processing', 'completed'].includes(w.status) && (w.reviewed_at || '').slice(0, 10) === key).reduce((s, w) => s + w.amount_usdt, 0);
    out.push({
      day: key,
      registrations: db.users.filter(u => u.created_at.slice(0, 10) === key).length,
      puzzles: db.results.filter(r => r.day_key === key).length,
      rewards: u2n(rewards), deposits: u2n(deps), withdrawals: u2n(wds)
    });
  }
  return out;
});

// ---- Admin: ajustes y anuncios ----
route('GET', 'admin/settings', ['admin'], async () => getSettings());

route('PUT', 'admin/settings', ['admin'], async ({ body, admin }) => {
  const editable = Object.keys(DEFAULTS).concat(['min_game_seconds', 'game_time_grace_seconds']);
  const changes = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (!editable.includes(key)) continue;
    if (key.endsWith('_networks')) JSON.parse(value);
    setSetting(key, value);
    changes[key] = value;
  }
  if (Object.keys(changes).length === 0) throw badRequest('Sin cambios válidos');
  audit(admin.id, admin.username, 'update_settings', 'settings', null, changes);
  return getSettings();
});

route('GET', 'admin/settings/announcements', ['admin'], async () => {
  const db = getDb();
  return db.announcements.slice().sort((a, b) => b.id - a.id)
    .map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, active: !!a.active, createdAt: a.created_at }));
});

route('POST', 'admin/settings/announcements', ['admin'], async ({ body, admin }) => {
  const db = getDb();
  const title = String(body?.title || '').trim().slice(0, 120);
  const text = String(body?.body || '').trim().slice(0, 4000);
  const kind = ['news', 'announcement', 'update', 'official'].includes(body?.kind) ? body.kind : 'news';
  if (!title || !text) throw badRequest('Título y contenido obligatorios');
  const id = db.announcements.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  db.announcements.push({ id, title, body: text, kind, active: 1, created_at: nowIso() });
  audit(admin.id, admin.username, 'create_announcement', 'announcement', id, title);
  return { ok: true, id };
});

route('POST', 'admin/settings/announcements/:id/toggle', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const a = db.announcements.find(x => x.id === Number(params.id));
  if (!a) { const e = badRequest('Anuncio no encontrado'); e.status = 404; throw e; }
  a.active = a.active ? 0 : 1;
  audit(admin.id, admin.username, a.active ? 'show_announcement' : 'hide_announcement', 'announcement', a.id, '');
  return { ok: true, active: !!a.active };
});

route('DELETE', 'admin/settings/announcements/:id', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const idx = db.announcements.findIndex(x => x.id === Number(params.id));
  if (idx < 0) { const e = badRequest('Anuncio no encontrado'); e.status = 404; throw e; }
  db.announcements.splice(idx, 1);
  audit(admin.id, admin.username, 'delete_announcement', 'announcement', Number(params.id), '');
  return { ok: true };
});

// ---- Admin: tickets ----
route('GET', 'admin/tickets', ['admin'], async ({ query }) => {
  const db = getDb();
  let rows = db.tickets.slice().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  if (query.status) rows = rows.filter(t => t.status === String(query.status));
  return rows.map(t => {
    const u = db.users.find(x => x.id === t.user_id);
    return {
      id: t.id, userId: t.user_id, username: u ? u.username : '', subject: t.subject,
      status: t.status, messages: db.messages.filter(m => m.ticket_id === t.id).length,
      createdAt: t.created_at, updatedAt: t.updated_at
    };
  });
});

route('GET', 'admin/tickets/:id', ['admin'], async ({ params }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id));
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  const u = db.users.find(x => x.id === t.user_id);
  const msgs = db.messages.filter(m => m.ticket_id === t.id).sort((a, b) => a.id - b.id);
  return {
    ticket: {
      id: t.id, userId: t.user_id, username: u ? u.username : '', subject: t.subject,
      status: t.status, createdAt: t.created_at, updatedAt: t.updated_at
    },
    messages: msgs.map(m => ({
      id: m.id, sender: m.sender, body: m.body,
      image: m.image_path ? fileUrl(m.image_path) : null, createdAt: m.created_at
    }))
  };
});

route('POST', 'admin/tickets/:id/reply', ['admin'], async ({ params, fields, files, admin }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id));
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  if (t.status === 'closed') throw badRequest('El ticket está cerrado');
  const text = String(fields.body || '').trim().slice(0, 2000);
  const image = files.image ? await putFile(files.image, 'support', 'msg') : null;
  if (!text && !image) throw badRequest('Escribe una respuesta o adjunta una imagen');
  db.messages.push({ id: db.messages.reduce((m, x) => Math.max(m, x.id), 0) + 1, ticket_id: t.id, sender: 'admin', body: text, image_path: image, created_at: nowIso() });
  t.status = 'answered';
  t.updated_at = nowIso();
  notify(t.user_id, 'Respuesta de soporte', 'El equipo ha respondido a tu ticket.');
  audit(admin.id, admin.username, 'reply_ticket', 'ticket', t.id, '');
  return { ok: true };
});

route('POST', 'admin/tickets/:id/close', ['admin'], async ({ params, admin }) => {
  const db = getDb();
  const t = db.tickets.find(x => x.id === Number(params.id));
  if (!t) { const e = badRequest('Ticket no encontrado'); e.status = 404; throw e; }
  t.status = 'closed';
  t.updated_at = nowIso();
  audit(admin.id, admin.username, 'close_ticket', 'ticket', t.id, '');
  return { ok: true };
});

// ---- Admin: auditoría ----
route('GET', 'admin/audit-logs', ['admin'], async ({ query }) => {
  const db = getDb();
  const limit = Math.min(Number(query.limit) || 100, 300);
  return db.audit.slice(-limit).reverse().map(r => ({
    id: r.id, adminName: r.admin_name, action: r.action, entity: r.entity,
    entityId: r.entity_id, details: r.details, createdAt: r.created_at
  }));
});

// ---- Despachador ----

function matchRoute(method, path) {
  const segs = path.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method) continue;
    if (r.parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const pat = r.parts[i];
      if (pat.startsWith(':')) params[pat.slice(1)] = decodeURIComponent(segs[i]);
      else if (pat !== segs[i]) { ok = false; break; }
    }
    if (ok) return { r, params };
  }
  return null;
}

export async function localApi(method, path, opt = {}) {
  const db = getDb();
  const cleanPath = path.split('?')[0].replace(/^\//, '');
  const query = Object.fromEntries(new URLSearchParams(path.split('?')[1] || ''));
  const found = matchRoute(method.toUpperCase(), cleanPath);
  if (!found) {
    const e = new Error(`Ruta no disponible en modo local: ${method} /${cleanPath}`);
    e.status = 404;
    throw e;
  }
  const { r, params } = found;
  const ctx = { params, query, body: opt.body, fields: {}, files: {}, user: null, admin: null };

  if (opt.formData) Object.assign(ctx, parseForm(opt.formData));

  const flags = r.flags || [];
  if (!flags.includes('admin-public')) {
    if (flags.includes('admin')) ctx.admin = requireAdmin({ admin: opt.adminToken ? findAdminByToken(opt.adminToken) : null });
    if (flags.includes('auth')) ctx.user = requireUser({ user: opt.token ? findUserByToken(opt.token) : null });
  }

  const out = await r.handler(ctx);
  save();
  return out;
}
