const jwt = require('jsonwebtoken');
const cfg = require('../config');
const db = require('../db');
const { badRequest } = require('../lib/util');
const { permissionsOf } = require('../lib/team');
const { rateLimit } = require('../lib/guard');
const { googleRules } = require('../lib/settings');

const verifyToken = (token) => jwt.verify(token, cfg.jwtSecret, { algorithms: ['HS256'] });

// Usuario de una sesión, o null si se eliminó o se cambió su contraseña después.
async function sessionUser(payload) {
  const user = await db.get("SELECT id, status, token_version, google_sub, telegram_id FROM users WHERE id = ? AND status <> 'deleted'", [payload.sub]);
  return user && (payload.v || 0) === user.token_version ? user : null;
}

// Sin confirmar su cuenta de Google, o entrar con Telegram, se puede mirar todo, entrar, confirmarla y escribir a soporte. Nada más.
const WITHOUT_GOOGLE = ['/api/auth', '/api/support', '/api/notifications'];
const mustConfirm = async (req, user) => !user.google_sub && !user.telegram_id && req.method !== 'GET' && !WITHOUT_GOOGLE.includes(req.baseUrl) && (await googleRules()).toPlay;

// Autenticación de usuarios (JWT). Además comprueba el estado de la cuenta.
async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    const payload = verifyToken(token);
    if (payload.role === 'admin') return res.status(401).json({ error: 'Token inválido' });
    const user = await sessionUser(payload);
    if (!user) return res.status(401).json({ error: 'Tu sesión se cerró. Vuelve a entrar' });
    if (user.status === 'suspended') return res.status(403).json({ error: 'Tu cuenta está suspendida. Contacta con soporte.', code: 'SUSPENDED' });
    if (await mustConfirm(req, user)) return res.status(403).json({ error: 'Confirma primero tu cuenta de Google en tu perfil', code: 'GOOGLE_CONFIRM' });
    req.userId = user.id;
    req.loginAt = payload.iat * 1000;
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada' });
  }
}

// Cuenta de administración de un token, o null si la sesión ya no vale.
async function adminFromToken(token) {
  let payload;
  try { payload = verifyToken(token); } catch { return null; }
  if (payload.role !== 'admin') return null;
  const admin = await db.get('SELECT id, username, role, permissions, active, token_version FROM admin_users WHERE id = ?', [payload.sub]);
  if (!admin || !admin.active || (payload.v || 0) !== admin.token_version) return null;
  return { id: admin.id, username: admin.username, role: admin.role, permissions: permissionsOf(admin), version: admin.token_version };
}

// Autenticación de administradores (JWT con role=admin).
async function adminAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    const payload = verifyToken(token);
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Acceso restringido' });
    const admin = await adminFromToken(token);
    if (!admin) return res.status(401).json({ error: 'Sesión administrativa cerrada' });
    req.admin = { id: admin.id, username: admin.username, role: admin.role, permissions: admin.permissions };
    req.adminId = admin.id;
    req.adminName = admin.username;
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión administrativa inválida' });
  }
}

// Exige al menos uno de los permisos indicados. Va siempre después de adminAuth.
const allow = (...permissions) => (req, res, next) => {
  if (permissions.some(p => req.admin.permissions.includes(p))) return next();
  res.status(403).json({ error: 'Tu cuenta no tiene permiso para esto', code: 'FORBIDDEN' });
};

// El equipo lo gestionan la cuenta principal y los administradores, no los moderadores.
function teamManager(req, res, next) {
  if (['owner', 'admin'].includes(req.admin.role)) return next();
  res.status(403).json({ error: 'Los moderadores no pueden gestionar el equipo', code: 'FORBIDDEN' });
}

// Validadores de cuerpo reutilizables.
function requireFields(body, fields) {
  for (const f of fields) {
    const v = body[f];
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
      throw badRequest(`El campo "${f}" es obligatorio`);
    }
  }
}

module.exports = { verifyToken, auth, sessionUser, adminAuth, adminFromToken, allow, teamManager, rateLimit, requireFields };
