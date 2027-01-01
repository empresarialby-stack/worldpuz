const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../db');
const cfg = require('../../config');
const { adminAuth, allow, teamManager, rateLimit } = require('../../middleware');
const { badRequest } = require('../../lib/util');
const { loginGuard } = require('../../lib/guard');
const { audit } = require('../../lib/activity');

const router = express.Router();
const NO_HASH = bcrypt.hashSync(cfg.publicAdminPassword, 10); // un usuario que no existe tarda lo mismo

const guard = loginGuard();
const signAdmin = (id, version) => jwt.sign({ sub: id, role: 'admin', v: version }, cfg.jwtSecret, { expiresIn: '12h' });

router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }), async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) throw badRequest('Usuario y contraseña obligatorios');
  // Se rechaza sin mirar la cuenta: así no dice si alguna la sigue usando.
  if (password === cfg.publicAdminPassword) throw badRequest('Esa contraseña es pública y ya no sirve. Escribe una nueva en ADMIN_PASSWORD, en Render, y vuelve a publicar la API.', 'PUBLIC_PASSWORD');
  const name = String(username).trim().toLowerCase().slice(0, 60);
  guard.take(req.ip, name);
  const admin = await db.get('SELECT * FROM admin_users WHERE lower(username) = ?', [name]);
  if (!await bcrypt.compare(String(password), admin?.password_hash || NO_HASH) || !admin?.active) {
    await audit(admin?.id, name, 'login_failed', 'session', admin?.id, `Contraseña incorrecta desde ${req.ip}`);
    throw badRequest('Credenciales administrativas incorrectas');
  }
  guard.ok(req.ip, name);
  await audit(admin.id, admin.username, 'login', 'session', admin.id, `Inicio de sesión desde ${req.ip}`);
  res.json({
    token: signAdmin(admin.id, admin.token_version), admin: { id: admin.id, username: admin.username, role: admin.role }
  });
});

// Cambiar la contraseña propia. ADMIN_PASSWORD solo se usa al crear la cuenta.
router.post('/password', adminAuth, rateLimit({ max: 10 }), async (req, res) => {
  const { current, next } = req.body || {};
  const admin = await db.get('SELECT password_hash FROM admin_users WHERE id = ?', [req.adminId]);
  if (!await bcrypt.compare(String(current || ''), admin.password_hash)) throw badRequest('La contraseña actual no es correcta');
  if (String(next || '').length < 10) throw badRequest('La nueva contraseña debe tener al menos 10 caracteres');
  if (next === cfg.publicAdminPassword) throw badRequest('Esa contraseña es pública. Elige otra');
  // Cierra las demás sesiones de esta cuenta y devuelve una nueva para la actual.
  const saved = await db.get('UPDATE admin_users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? RETURNING token_version', [await bcrypt.hash(String(next), 10), req.adminId]);
  await audit(req.adminId, req.adminName, 'change_password', 'admin', req.adminId, '');
  res.json({ ok: true, token: signAdmin(req.adminId, saved.token_version) });
});

// Quién soy y qué puedo hacer.
router.get('/me', adminAuth, (req, res) => res.json(req.admin));

// Lo que está por atender, según los permisos de la cuenta. Alimenta los números del menú.
router.get('/pending', adminAuth, async (req, res) => {
  const can = (p) => req.admin.permissions.includes(p);
  const count = async (sql) => Number((await db.get(sql)).c);
  res.json({
    deposits: can('finance') ? await count("SELECT COUNT(*) AS c FROM deposits WHERE status = 'pending'") : 0,
    withdrawals: can('finance') ? await count("SELECT COUNT(*) AS c FROM withdrawals WHERE status IN ('pending','reviewing','processing')") : 0,
    tasks: can('tasks') ? await count("SELECT COUNT(*) AS c FROM task_claims WHERE status = 'review'") : 0,
    tickets: can('tickets') ? await count("SELECT COUNT(*) AS c FROM support_tickets WHERE status = 'open'") : 0
  });
});

// Cada sección exige su permiso. Las rutas de dentro pueden pedir otro más.
router.use('/team', adminAuth, teamManager, require('./team'));
router.use('/users', adminAuth, allow('users'), require('./users'));
router.use('/plans', adminAuth, allow('plans', 'settings'), require('./plans')); // settings solo lee
router.use('/library', adminAuth, allow('library'), require('./library'));
router.use('/finance', adminAuth, allow('finance'), require('./finance'));
router.use('/referrals', adminAuth, allow('referrals'), require('./referrals'));
router.use('/roulette', adminAuth, allow('roulette'), require('./roulette'));
router.use('/tasks', adminAuth, allow('tasks'), require('./tasks'));
router.use('/events', adminAuth, allow('events'), require('./events'));
router.use('/ranking', adminAuth, allow('events'), require('./ranking'));
router.use('/stats', adminAuth, allow('stats'), require('./stats'));
router.use('/tickets', adminAuth, allow('tickets'), require('./tickets'));
router.use('/settings/announcements', adminAuth, allow('community'), require('./announcements'));
router.use('/settings', adminAuth, allow('settings'), require('./settings'));

// Registro de auditoría consultable.
router.get('/audit-logs', adminAuth, allow('audit'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 300);
  const rows = await db.all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);
  res.json(rows.map(r => ({
    id: r.id, adminName: r.admin_name, action: r.action, entity: r.entity,
    entityId: r.entity_id, details: r.details, createdAt: r.created_at
  })));
});

module.exports = router;
