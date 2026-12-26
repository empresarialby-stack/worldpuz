const jwt = require('jsonwebtoken');
const cfg = require('../config');
const db = require('../db');
const { badRequest } = require('../lib/util');

// Autenticación de usuarios (JWT). Además comprueba el estado de la cuenta.
async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    if (payload.role === 'admin') return res.status(401).json({ error: 'Token inválido' });
    const user = await db.get('SELECT id, status FROM users WHERE id = ?', [payload.sub]);
    if (!user) return res.status(401).json({ error: 'Cuenta no encontrada' });
    if (user.status === 'suspended') return res.status(403).json({ error: 'Tu cuenta está suspendida. Contacta con soporte.', code: 'SUSPENDED' });
    req.userId = user.id;
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada' });
  }
}

// Autenticación de administradores (JWT con role=admin).
async function adminAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Acceso restringido' });
    const admin = await db.get('SELECT id, username FROM admin_users WHERE id = ?', [payload.sub]);
    if (!admin) return res.status(401).json({ error: 'Administrador no encontrado' });
    req.adminId = admin.id;
    req.adminName = admin.username;
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión administrativa inválida' });
  }
}

// Limitador de solicitudes simple por IP (protege /auth contra fuerza bruta).
function rateLimit({ windowMs = 15 * 60 * 1000, max = 40 } = {}) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const rec = hits.get(key) || { count: 0, start: now };
    if (now - rec.start > windowMs) { rec.count = 0; rec.start = now; }
    rec.count += 1;
    hits.set(key, rec);
    if (rec.count > max) return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta más tarde.' });
    next();
  };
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

module.exports = { auth, adminAuth, rateLimit, requireFields };
