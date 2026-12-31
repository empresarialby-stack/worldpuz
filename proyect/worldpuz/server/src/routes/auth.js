const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const { auth, rateLimit, requireFields } = require('../middleware');
const { refCode: mkRefCode, avatarColor, badRequest, isEmail, isUsername, isReservedName } = require('../lib/util');
const { ensureWallet } = require('../lib/ledger');
const { getUserFull, getWallet, setPhoto } = require('../lib/users');
const { photoUpload } = require('../middleware/uploads');
const { publish } = require('../lib/events');
const { onRegister } = require('../lib/referrals');
const { logActivity, notify } = require('../lib/activity');
const { accrueUser } = require('../lib/profit');
const { touch } = require('../lib/live');
const { tellAdmins } = require('../lib/admin-events');
const { loginGuard } = require('../lib/guard');
const { disconnectUser } = require('../ws');

const router = express.Router();
const guard = loginGuard();
const NO_HASH = bcrypt.hashSync('sin cuenta', 10); // una cuenta que no existe tarda lo mismo en contestar
// Cuentas nuevas desde un mismo sitio: frena a quien las crea en masa para cobrar premios e invitaciones.
const newAccounts = rateLimit({ windowMs: 60 * 60 * 1000, max: 15, message: 'Se han creado muchas cuentas desde esta conexión. Prueba dentro de una hora.' });

// El panel se entera de cada alta, y del bono si el usuario llegó invitado.
async function tellRegister(user, referrer) {
  tellAdmins('users');
  if (!referrer) return;
  touch(referrer.id);
  const bonus = await db.get("SELECT 1 AS x FROM referral_bonuses WHERE referee_id = ? AND status = 'pending'", [user.id]);
  if (bonus) tellAdmins('referrals', 'Bono de referido pendiente', `${user.username} entró con una invitación`);
  else tellAdmins('referrals');
}

async function signUser(user) {
  const { token_version: v } = await db.get('SELECT token_version FROM users WHERE id = ?', [user.id]);
  return jwt.sign({ sub: user.id, role: 'user', v }, cfg.jwtSecret, { expiresIn: cfg.jwtExpires });
}

function checkPassword(password) {
  if (password.length < 8) throw badRequest('La contraseña debe tener al menos 8 caracteres');
  if (Buffer.byteLength(password) > 72) throw badRequest('La contraseña es demasiado larga (máximo 72 caracteres)'); // bcrypt ignora el resto
}

router.post('/register', rateLimit(), async (req, res) => {
  const { ref } = req.body || {};
  requireFields(req.body || {}, ['username', 'email', 'password']);
  const [username, email, password] = [req.body.username, req.body.email, req.body.password].map(String);
  if (!isUsername(username)) throw badRequest('El nombre de usuario debe tener 3-20 caracteres (letras, números o _)');
  if (isReservedName(username)) throw badRequest('Ese nombre está reservado para el equipo. Elige otro');
  if (!isEmail(email) || email.length > 120) throw badRequest('Correo electrónico inválido (usa tu Gmail)');
  checkPassword(password);

  const dup = await db.get('SELECT id FROM users WHERE lower(username) = lower(?) OR (email IS NOT NULL AND lower(email) = lower(?))', [username, email]);
  if (dup) throw badRequest('El nombre de usuario o el correo ya están registrados');

  let referrer = null;
  let ipMatch = false;
  if (ref) {
    referrer = await db.get("SELECT id, status FROM users WHERE ref_code = upper(?) AND status = 'active'", [String(ref).trim()]);
    if (!referrer) throw badRequest('El código de invitación no es válido');
    const r = await db.get('SELECT register_ip FROM users WHERE id = ?', [referrer.id]);
    ipMatch = (req.ip || '') === ((r && r.register_ip) || '');
  }

  newAccounts.check(req); // solo cuentan las altas con datos correctos
  let code = mkRefCode();
  while (await db.get('SELECT id FROM users WHERE ref_code = ?', [code])) code = mkRefCode();

  const hash = await bcrypt.hash(password, 10);
  const userId = await db.tx(async () => {
    const r = await db.run(`
      INSERT INTO users (username, email, password_hash, avatar_color, ref_code, referred_by, register_ip)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [username, email, hash, avatarColor(username), code, referrer ? referrer.id : null, req.ip || '']);
    await ensureWallet(r.lastInsertRowid);
    if (referrer) await onRegister(r.lastInsertRowid, referrer.id, ipMatch);
    await notify(r.lastInsertRowid, '¡Bienvenido a Worldpuz!', 'Completa desafíos de criptomonedas, consigue recompensas e invita amigos.', 'account');
    return r.lastInsertRowid;
  });

  const user = await getUserFull(userId);
  await logActivity('register', { id: user.id, username: user.username }, 'se unió a Worldpuz');
  await tellRegister(user, referrer);
  res.json({ token: await signUser(user), user });
});

// Verificación del ID token de Google (Google Identity Services).
// La app de cliente entrega el credential JWT; aquí se valida contra Google.
async function verifyGoogleToken(credential) {
  // Sin nuestro ID de cliente no se puede saber si el token se emitió para esta web.
  if (!cfg.googleClientId || !credential || typeof credential !== 'string') return null;
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!res.ok) return null;
    const info = await res.json();
    if (!info || !info.sub || !info.email) return null;
    if (info.email_verified !== 'true' && info.email_verified !== true) return null;
    if (Number(info.exp) * 1000 < Date.now()) return null;
    if (info.aud !== cfg.googleClientId) return null;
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
  let user = await db.get('SELECT id, status FROM users WHERE google_sub = ?', [info.sub]);
  if (!user) user = await db.get('SELECT id, status FROM users WHERE email IS NOT NULL AND lower(email) = ?', [email]);

  if (user) {
    if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
    // Al vincular por correo se quita la contraseña y se cierran las sesiones: nadie comprobó ese correo al
    // registrarse, así que otra persona pudo crear la cuenta antes para entrar después en ella.
    const linked = await db.run('UPDATE users SET google_sub = ?, password_hash = NULL, token_version = token_version + 1 WHERE id = ? AND google_sub IS NULL', [info.sub, user.id]);
    if (linked.changes) disconnectUser(user.id);
    await accrueUser(user.id);
    const full = await getUserFull(user.id);
    return res.json({ token: await signUser(full), user: full, created: false });
  }

  newAccounts.check(req);
  // Cuenta nueva vinculada a Google: nombre derivado del correo (único).
  let username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14) || 'user';
  if (!isUsername(username) || isReservedName(username)) username = `user_${username}`.slice(0, 20);
  while (await db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) {
    username = `${username.slice(0, 14)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 20);
  }
  let code = mkRefCode();
  while (await db.get('SELECT id FROM users WHERE ref_code = ?', [code])) code = mkRefCode();

  let referrer = null;
  if (ref) {
    referrer = await db.get("SELECT id, status, register_ip FROM users WHERE ref_code = upper(?) AND status = 'active'", [String(ref).trim()]);
  }

  const userId = await db.tx(async () => {
    const r = await db.run(`
      INSERT INTO users (username, email, password_hash, avatar_color, ref_code, referred_by, register_ip, google_sub)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [username, email, null, avatarColor(username), code, referrer ? referrer.id : null, req.ip || '', info.sub]);
    await ensureWallet(r.lastInsertRowid);
    if (referrer) await onRegister(r.lastInsertRowid, referrer.id, req.ip === referrer.register_ip);
    await notify(r.lastInsertRowid, '¡Bienvenido a Worldpuz!', 'Tu cuenta de Google está vinculada. Completa desafíos de criptomonedas, consigue recompensas e invita amigos.', 'account');
    return r.lastInsertRowid;
  });

  const full = await getUserFull(userId);
  await logActivity('register', { id: full.id, username: full.username }, 'se unió a Worldpuz con Google');
  await tellRegister(full, referrer);
  res.json({ token: await signUser(full), user: full, created: true });
});

router.post('/login', rateLimit(), async (req, res) => {
  const { identifier, password } = req.body || {};
  requireFields({ identifier, password }, ['identifier', 'password']);
  const name = String(identifier).trim().toLowerCase().slice(0, 120);
  const user = await db.get('SELECT id, password_hash, status FROM users WHERE lower(username) = ? OR (email IS NOT NULL AND lower(email) = ?)', [name, name]);
  const account = user ? `#${user.id}` : name;
  guard.take(req.ip, account);
  if (!await bcrypt.compare(String(password), user?.password_hash || NO_HASH) || !user?.password_hash) throw badRequest('Credenciales incorrectas');
  guard.ok(req.ip, account);
  if (user.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
  await accrueUser(user.id); // devengo diferido de ganancias diarias al entrar
  const full = await getUserFull(user.id);
  res.json({ token: await signUser(full), user: full });
});

router.get('/me', auth, async (req, res) => {
  await accrueUser(req.userId);
  const user = await getUserFull(req.userId);
  const unread = await db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', [req.userId]);
  res.json({
    user,
    wallet: await getWallet(req.userId),
    unread: Number(unread.c)
  });
});

// Cambiar la contraseña propia. Cierra las demás sesiones y devuelve una nueva para esta.
// Quien entra con Google y no tiene contraseña puede crear una si acaba de entrar.
const RECENT_MS = 10 * 60 * 1000;
router.post('/password', auth, async (req, res) => {
  const password = String(req.body?.next || '');
  const user = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [req.userId]);
  if (user.password_hash) {
    guard.take(req.ip, `#${user.id}`);
    if (!await bcrypt.compare(String(req.body?.current || ''), user.password_hash)) throw badRequest('La contraseña actual no es correcta');
    guard.ok(req.ip, `#${user.id}`);
  } else if (Date.now() - req.loginAt > RECENT_MS) throw badRequest('Por seguridad, sal, vuelve a entrar con Google y crea la contraseña', 'LOGIN_AGAIN');
  checkPassword(password);
  await db.run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [await bcrypt.hash(password, 10), user.id]);
  await notify(user.id, 'Contraseña cambiada', 'Se cerraron las demás sesiones. Si no fuiste tú, escribe a soporte.', 'account');
  const full = await getUserFull(user.id);
  res.json({ token: await signUser(full), user: full });
  setTimeout(() => disconnectUser(user.id), 2000).unref(); // esta pestaña ya tiene su sesión nueva cuando se corta
});

// Foto de perfil: se ve en los rankings, así que se avisa a todos.
router.post('/photo', auth, rateLimit({ max: 20, by: 'user' }), photoUpload.single('photo'), async (req, res) => {
  if (!req.file) throw badRequest('Elige una foto');
  await setPhoto(req.userId, req.file.buffer);
  await publish();
  res.json({ user: await getUserFull(req.userId) });
});

router.delete('/photo', auth, async (req, res) => {
  await setPhoto(req.userId, null);
  await publish();
  res.json({ user: await getUserFull(req.userId) });
});

module.exports = router;
