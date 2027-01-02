const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const { auth, rateLimit, requireFields } = require('../middleware');
const { refCode: mkRefCode, avatarColor, badRequest, maskUsername, isEmail, isUsername, isReservedName } = require('../lib/util');
const { ensureWallet } = require('../lib/ledger');
const { getUserFull, getWallet, setPhoto, nameChangeFrom } = require('../lib/users');
const { photoUpload } = require('../middleware/uploads');
const { publish } = require('../lib/events');
const { publishRankings } = require('../lib/ranking');
const { onRegister, checkGuest } = require('../lib/referrals');
const { logActivity, notify } = require('../lib/activity');
const { accrueUser } = require('../lib/profit');
const { touch } = require('../lib/live');
const { tellAdmins } = require('../lib/admin-events');
const { loginGuard } = require('../lib/guard');
const { googleRules } = require('../lib/settings');
const { verifyGoogle } = require('../lib/google');
const { claimDevice, checkDevice, rememberDevice, enterDevice } = require('../lib/devices');
const { codeNeeded, askCode, resendCode, useCode } = require('../lib/codes');
const { disconnectUser } = require('../ws');

const router = express.Router();
const RECENT_MS = 10 * 60 * 1000;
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

async function findReferrer(ref) {
  if (!ref) return null;
  const referrer = await db.get("SELECT id, register_ip FROM users WHERE ref_code = upper(?) AND status = 'active'", [String(ref).trim()]);
  if (!referrer) throw badRequest('El código de invitación no es válido', 'BAD_REF');
  return referrer;
}

function checkUsername(username) {
  if (!isUsername(username)) throw badRequest('El nombre de usuario debe tener 3-20 caracteres (letras, números o _)');
  if (isReservedName(username)) throw badRequest('Ese nombre está reservado para el equipo. Elige otro');
}

// Guarda la cuenta nueva con su billetera, su teléfono y quien la invitó.
async function createUser(req, { username, email, hash = null, sub = null, referrer, verified, welcome }) {
  let code = mkRefCode();
  while (await db.get('SELECT id FROM users WHERE ref_code = ?', [code])) code = mkRefCode();
  return db.tx(async () => {
    await claimDevice(req, null);
    const { lastInsertRowid: id } = await db.run(`
      INSERT INTO users (username, email, password_hash, avatar_color, ref_code, referred_by, register_ip, google_sub, email_verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [username, email, hash, avatarColor(username), code, referrer ? referrer.id : null, req.ip || '', sub, verified ? new Date().toISOString() : null]);
    await rememberDevice(req, id);
    await ensureWallet(id);
    if (referrer) await onRegister(id, referrer.id, (req.ip || '') === (referrer.register_ip || ''));
    await notify(id, '¡Bienvenido a WorldPuzz!', welcome, 'account');
    return id;
  });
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
  const google = await googleRules();
  if (google.onlySignup) throw badRequest('Las cuentas nuevas se crean con Google. Usa el botón «Continuar con Google».', 'GOOGLE_ONLY');
  const { ref } = req.body || {};
  requireFields(req.body || {}, ['username', 'email', 'password']);
  const [username, email, password] = [req.body.username, req.body.email, req.body.password].map(String);
  checkUsername(username);
  if (!isEmail(email) || email.length > 120) throw badRequest('Correo electrónico inválido (usa tu Gmail)');
  checkPassword(password);

  await checkFree(username, email);
  await findReferrer(ref);
  await checkDevice(req, null);
  newAccounts.check(req); // solo cuentan las altas con datos correctos
  const data = { username, email, hash: await bcrypt.hash(password, 10), ref };
  // Si después tiene que confirmar su Google, el correo queda comprobado ahí.
  if (!google.toPlay && await codeNeeded()) return res.json(await askCode('register', email.toLowerCase(), data));
  res.json(await finishRegister(req, data, false));
});

async function checkFree(username, email) {
  const dup = await db.get('SELECT id FROM users WHERE lower(username) = lower(?) OR (email IS NOT NULL AND lower(email) = lower(?))', [username, email]);
  if (dup) throw badRequest('El nombre de usuario o el correo ya están registrados');
}

// Las funciones finish* hacen lo pedido: al momento, o después de acertar el código (`verified`).
// Vuelven a comprobar lo que pudo cambiar mientras se esperaba el código.
async function finishRegister(req, { username, email, hash, ref }, verified) {
  await checkFree(username, email);
  const referrer = await findReferrer(ref);
  const userId = await createUser(req, { username, email, hash, referrer, verified, welcome: 'Completa desafíos de criptomonedas, consigue recompensas e invita amigos.' });
  const user = await getUserFull(userId);
  await logActivity('register', { id: user.id, username: user.username }, 'se unió a WorldPuzz');
  await tellRegister(user, referrer);
  return { token: await signUser(user), user };
}

// Acceso con Google: entra, o crea la cuenta vinculada. El código se pide una vez por cuenta.
router.post('/google', rateLimit(), async (req, res) => {
  const info = await verifyGoogle(req.body);
  if (!info) throw badRequest('No se pudo validar el acceso con Google. Inténtalo de nuevo.', 'GOOGLE_INVALID');
  const user = await googleUser(info);
  if (user) {
    await checkDevice(req, user.id);
    if (!user.email_verified_at && await codeNeeded()) return res.json(await askCode('google', info.email, info));
    return res.json(await finishGoogle(req, info, false));
  }
  const data = { ...info, ref: req.body.ref, username: String(req.body.username || '').trim() };
  if (data.username) await checkName(data.username);
  await findReferrer(data.ref);
  await checkDevice(req, null);
  newAccounts.check(req);
  if (await codeNeeded()) return res.json(await askCode('google', info.email, data));
  res.json(await finishGoogle(req, data, false));
});

async function googleUser({ sub, email }) {
  const user = await db.get('SELECT id, status, email_verified_at FROM users WHERE google_sub = ?', [sub])
    || await db.get('SELECT id, status, email_verified_at FROM users WHERE email IS NOT NULL AND lower(email) = ?', [email]);
  if (user?.status === 'suspended') throw badRequest('Tu cuenta está suspendida. Contacta con soporte.', 'SUSPENDED');
  return user;
}

async function checkName(username) {
  checkUsername(username);
  if (await db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) throw badRequest('Ese nombre de usuario ya está en uso. Elige otro', 'NAME_TAKEN');
}

async function finishGoogle(req, { sub, email, ref, username }, verified) {
  const user = await googleUser({ sub, email });
  if (user) {
    await enterDevice(req, user.id);
    // Al vincular por correo se quita la contraseña y se cierran las sesiones: nadie comprobó ese correo al
    // registrarse, así que otra persona pudo crear la cuenta antes para entrar después en ella.
    const linked = await db.run('UPDATE users SET google_sub = ?, password_hash = NULL, token_version = token_version + 1 WHERE id = ? AND google_sub IS NULL', [sub, user.id]);
    if (linked.changes) { disconnectUser(user.id); await guestVerified(user.id); }
    if (verified) await markVerified(user.id);
    await accrueUser(user.id);
    const full = await getUserFull(user.id);
    return { token: await signUser(full), user: full, created: false };
  }

  const referrer = await findReferrer(ref);
  // El nombre lo elige la persona. Si no escribe ninguno, sale de su correo.
  if (username) await checkName(username);
  else {
    username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14) || 'user';
    if (!isUsername(username) || isReservedName(username)) username = `user_${username}`.slice(0, 20);
    while (await db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) {
      username = `${username.slice(0, 14)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 20);
    }
  }
  const userId = await createUser(req, {
    username, email, sub, referrer, verified,
    welcome: 'Tu cuenta de Google está vinculada. Completa desafíos de criptomonedas, consigue recompensas e invita amigos.'
  });
  const full = await getUserFull(userId);
  await logActivity('register', { id: full.id, username: full.username }, 'se unió a WorldPuzz con Google');
  await tellRegister(full, referrer);
  return { token: await signUser(full), user: full, created: true };
}

// Al verificarse con Google un invitado puede pasar a ser válido.
async function guestVerified(userId) {
  await checkGuest(userId);
  await publishRankings();
}

const markVerified = (userId) => db.run('UPDATE users SET email_verified_at = ? WHERE id = ?', [new Date().toISOString(), userId]);

// Vincular Google a la cuenta abierta. Su correo pasa a ser el de Google, que sí está comprobado.
// Pide la contraseña, salvo a quien acaba de entrar: quien encuentre un teléfono con la sesión abierta no puede quedarse la cuenta.
router.post('/google/link', auth, rateLimit({ max: 20, by: 'user' }), async (req, res) => {
  const user = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [req.userId]);
  if (Date.now() - req.loginAt > RECENT_MS) {
    if (!req.body?.password) throw badRequest('Escribe tu contraseña de WorldPuzz para confirmar que eres tú', 'PASSWORD_NEEDED');
    guard.take(req.ip, `#${user.id}`);
    if (!await bcrypt.compare(String(req.body.password), user.password_hash || NO_HASH)) throw badRequest('La contraseña no es correcta');
    guard.ok(req.ip, `#${user.id}`);
  }
  const info = await verifyGoogle(req.body);
  if (!info) throw badRequest('No se pudo validar el acceso con Google. Inténtalo de nuevo.', 'GOOGLE_INVALID');
  const data = { ...info, userId: user.id };
  await checkLink(data);
  if (await codeNeeded()) return res.json(await askCode('link', info.email, data));
  res.json(await finishLink(req, data, false));
});

async function checkLink({ userId, sub, email }) {
  const user = await db.get("SELECT google_sub FROM users WHERE id = ? AND status = 'active'", [userId]);
  if (!user) throw badRequest('Esta cuenta ya no está activa');
  if (user.google_sub) throw badRequest('Tu cuenta ya está vinculada a Google', 'ALREADY_LINKED');
  const other = await db.get('SELECT id FROM users WHERE id <> ? AND (google_sub = ? OR lower(email) = ?)', [userId, sub, email]);
  if (other) throw badRequest('Esa cuenta de Google ya se usa en otra cuenta de WorldPuzz', 'GOOGLE_USED');
}

async function finishLink(req, data, verified) {
  await checkLink(data);
  const { userId, sub, email } = data;
  await db.run('UPDATE users SET google_sub = ?, email = ? WHERE id = ? AND google_sub IS NULL', [sub, email, userId]);
  if (verified) await markVerified(userId);
  await guestVerified(userId);
  await notify(userId, 'Google vinculado', `Ya puedes entrar con ${email}.`, 'account');
  tellAdmins('users');
  return { user: await getUserFull(userId) };
}

// El código que llegó al correo. Si es correcto, se termina lo que estaba esperando.
const FINISH = { register: finishRegister, google: finishGoogle, link: finishLink };
router.post('/code', rateLimit(), async (req, res) => {
  const { kind, payload } = await useCode(req.body?.ticket, req.body?.code);
  res.json(await FINISH[kind](req, payload, true));
});
router.post('/code/resend', rateLimit({ max: 10 }), async (req, res) => res.json(await resendCode(req.body?.ticket)));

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
  await enterDevice(req, user.id);
  await accrueUser(user.id); // devengo diferido de ganancias diarias al entrar
  const full = await getUserFull(user.id);
  res.json({ token: await signUser(full), user: full });
});

router.get('/me', auth, async (req, res) => {
  await rememberDevice(req, req.userId); // también las sesiones abiertas desde antes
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

// Cambiar el nombre de usuario. Entre un cambio y otro pasan unos días, para que no se use para confundir a los demás.
router.post('/username', auth, rateLimit({ max: 20, by: 'user' }), async (req, res) => {
  const name = String(req.body?.username || '').trim();
  checkUsername(name);
  const user = await db.get('SELECT username, username_changed_at FROM users WHERE id = ?', [req.userId]);
  if (name === user.username) throw badRequest('Ese ya es tu nombre de usuario');
  const from = nameChangeFrom(user.username_changed_at);
  if (from) throw badRequest('Cambiaste tu nombre hace poco. Podrás volver a cambiarlo siete días después de ese cambio.', 'NAME_WAIT');
  const taken = () => badRequest('Ese nombre de usuario ya está en uso. Elige otro', 'NAME_TAKEN');
  if (await db.get('SELECT id FROM users WHERE lower(username) = lower(?) AND id <> ?', [name, req.userId])) throw taken();
  let done;
  try {
    // La última condición deja pasar uno solo si llegan dos cambios a la vez.
    done = await db.run('UPDATE users SET username = ?, username_changed_at = ? WHERE id = ? AND username = ?', [name, new Date().toISOString(), req.userId, user.username]);
  } catch (e) {
    if (e.code === '23505') throw taken();
    throw e;
  }
  if (!done.changes) throw badRequest('Tu nombre acaba de cambiar. Vuelve a cargar la página.');
  await db.run('UPDATE activity_log SET username = ? WHERE user_id = ?', [maskUsername(name), req.userId]);
  await notify(req.userId, 'Nombre de usuario cambiado', `Ahora te llamas ${name}. Úsalo también para entrar con tu contraseña.`, 'account');
  tellAdmins('users');
  await publish();
  await publishRankings();
  res.json({ user: await getUserFull(req.userId) });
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
