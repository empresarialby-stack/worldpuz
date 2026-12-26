const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const { auth, rateLimit, requireFields } = require('../middleware');
const { refCode: mkRefCode, avatarColor, badRequest, isEmail, isUsername, token: mkToken } = require('../lib/util');
const { ensureWallet } = require('../lib/ledger');
const { getUserFull, getWallet } = require('../lib/users');
const { onRegister } = require('../lib/referrals');
const { logActivity, notify } = require('../lib/activity');
const { accrueUser } = require('../lib/profit');
const { remainingToday, dailyQuota, puzzlesToday } = require('../lib/game');

const router = express.Router();

function signUser(user) {
  return jwt.sign({ sub: user.id, role: 'user' }, cfg.jwtSecret, { expiresIn: cfg.jwtExpires });
}

router.post('/register', rateLimit(), async (req, res) => {
  const { username, email, password, ref } = req.body || {};
  requireFields({ username, email, password }, ['username', 'email', 'password']);
  if (!isUsername(username)) throw badRequest('El nombre de usuario debe tener 3-20 caracteres (letras, números o _)');
  if (!isEmail(email)) throw badRequest('Correo electrónico inválido (usa tu Gmail)');
  if (String(password).length < 8) throw badRequest('La contraseña debe tener al menos 8 caracteres');

  const dup = await db.get('SELECT id FROM users WHERE lower(username) = lower(?) OR (email IS NOT NULL AND lower(email) = lower(?))', [username, email]);
  if (dup) throw badRequest('El nombre de usuario o el correo ya están registrados');

  let referrer = null;
  let ipMatch = false;
  if (ref) {
    referrer = await db.get("SELECT id, status FROM users WHERE ref_code = ? AND status = 'active'", [String(ref).trim()]);
    if (!referrer) throw badRequest('El código de invitación no es válido');
    const r = await db.get('SELECT register_ip FROM users WHERE id = ?', [referrer.id]);
    ipMatch = (req.ip || '') === ((r && r.register_ip) || '');
  }

  let code = mkRefCode();
  while (await db.get('SELECT id FROM users WHERE ref_code = ?', [code])) code = mkRefCode();

  const userId = await db.tx(async () => {
    const r = await db.run(`
      INSERT INTO users (username, email, password_hash, avatar_color, ref_code, referred_by, register_ip)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [username, email, bcrypt.hashSync(password, 10), avatarColor(username), code, referrer ? referrer.id : null, req.ip || '']);
    await ensureWallet(r.lastInsertRowid);
    if (referrer) await onRegister(r.lastInsertRowid, referrer.id, ipMatch);
    await notify(r.lastInsertRowid, '¡Bienvenido a Worldpuz!', 'Completa desafíos de criptomonedas, consigue recompensas e invita amigos.');
    return r.lastInsertRowid;
  });

  const user = await getUserFull(userId);
  await logActivity('register', { id: user.id, username: user.username }, 'se unió a Worldpuz');
  res.json({ token: signUser(user), user });
});

// Verificación del ID token de Google (Google Identity Services).
// La app de cliente entrega el credential JWT; aquí se valida contra Google.
async function verifyGoogleToken(credential) {
  if (!credential || typeof credential !== 'string') return null;
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!res.ok) return null;
    const info = await res.json();
    if (!info || !info.sub || !info.email) return null;
    if (info.email_verified !== 'true' && info.email_verified !== true) return null;
    if (Number(info.exp) * 1000 < Date.now()) return null;
    if (cfg.googleClientId && info.aud !== cfg.googleClientId) return null;
    return info;
  } catch {
    return null;
  }
}

// Acceso con Google: valida el ID token y entra o crea la cuenta vinculada.
router.post('/google', rateLimit(), async (req, res) => {
  const { credential, ref } = req.body || {};
  const info = await verifyGoogleToken(credential);
  if (!info) throw badRequest('No se pudo validar el acceso con Google. Inténtalo de nuevo.', 'GOOGLE_INVALID');

  const email = String(info.email).toLowerCase();
  let user = await db.get('SELECT id FROM users WHERE google_sub = ?', [info.sub]);
  if (!user) user = await db.get('SELECT id FROM users WHERE email IS NOT NULL AND lower(email) = ?', [email]);

  if (user) {
    await db.run('UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL', [info.sub, user.id]);
    if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
    await accrueUser(user.id);
    const full = await getUserFull(user.id);
    return res.json({ token: signUser(full), user: full, created: false });
  }

  // Cuenta nueva vinculada a Google: nombre derivado del correo (único).
  let username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14) || 'user';
  if (!isUsername(username)) username = `user_${username}`.slice(0, 20);
  while (await db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) {
    username = `${username.slice(0, 14)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 20);
  }
  let code = mkRefCode();
  while (await db.get('SELECT id FROM users WHERE ref_code = ?', [code])) code = mkRefCode();

  let referrer = null;
  if (ref) {
    referrer = await db.get("SELECT id, status FROM users WHERE ref_code = ? AND status = 'active'", [String(ref).trim()]);
  }

  const userId = await db.tx(async () => {
    const r = await db.run(`
      INSERT INTO users (username, email, password_hash, avatar_color, ref_code, referred_by, register_ip, google_sub)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [username, email, null, avatarColor(username), code, referrer ? referrer.id : null, req.ip || '', info.sub]);
    await ensureWallet(r.lastInsertRowid);
    if (referrer) await onRegister(r.lastInsertRowid, referrer.id, false);
    await notify(r.lastInsertRowid, '¡Bienvenido a Worldpuz!', 'Tu cuenta de Google está vinculada. Completa desafíos de criptomonedas, consigue recompensas e invita amigos.');
    return r.lastInsertRowid;
  });

  const full = await getUserFull(userId);
  await logActivity('register', { id: full.id, username: full.username }, 'se unió a Worldpuz con Google');
  res.json({ token: signUser(full), user: full, created: true });
});

router.post('/login', rateLimit(), async (req, res) => {
  const { identifier, password } = req.body || {};
  requireFields({ identifier, password }, ['identifier', 'password']);
  const user = await db.get('SELECT id, password_hash, status FROM users WHERE lower(username) = lower(?) OR (email IS NOT NULL AND lower(email) = ?)',
    [String(identifier).trim(), String(identifier).trim().toLowerCase()]);
  if (!user || !user.password_hash || !bcrypt.compareSync(String(password), user.password_hash)) {
    throw badRequest('Credenciales incorrectas');
  }
  if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
  await accrueUser(user.id); // devengo diferido de ganancias diarias al entrar
  const full = await getUserFull(user.id);
  res.json({ token: signUser(full), user: full });
});

router.get('/me', auth, async (req, res) => {
  await accrueUser(req.userId);
  const user = await getUserFull(req.userId);
  const unread = await db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', [req.userId]);
  res.json({
    user,
    wallet: await getWallet(req.userId),
    unread: Number(unread.c),
    game: { ...(await dailyQuota(req.userId)), completedToday: await puzzlesToday(req.userId) }
  });
});

module.exports = router;
