const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../db');
const cfg = require('../../config');
const { adminAuth, rateLimit } = require('../../middleware');
const { badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');

const router = express.Router();

router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }), async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) throw badRequest('Usuario y contraseña obligatorios');
  const admin = await db.get('SELECT * FROM admin_users WHERE lower(username) = lower(?)', [String(username).trim()]);
  if (!admin || !bcrypt.compareSync(String(password), admin.password_hash)) {
    throw badRequest('Credenciales administrativas incorrectas');
  }
  await audit(admin.id, admin.username, 'login', 'session', admin.id, 'Inicio de sesión administrativo');
  const token = jwt.sign({ sub: admin.id, role: 'admin' }, cfg.jwtSecret, { expiresIn: '12h' });
  res.json({
    token, admin: { id: admin.id, username: admin.username, role: admin.role },
    defaultPassword: password === cfg.defaultAdminPassword
  });
});

// Cambiar la contraseña propia. ADMIN_PASSWORD solo se usa al crear la cuenta.
router.post('/password', adminAuth, rateLimit({ max: 10 }), async (req, res) => {
  const { current, next } = req.body || {};
  const admin = await db.get('SELECT password_hash FROM admin_users WHERE id = ?', [req.adminId]);
  if (!bcrypt.compareSync(String(current || ''), admin.password_hash)) throw badRequest('La contraseña actual no es correcta');
  if (String(next || '').length < 10) throw badRequest('La nueva contraseña debe tener al menos 10 caracteres');
  if (next === cfg.defaultAdminPassword) throw badRequest('Esa contraseña es pública. Elige otra');
  await db.run('UPDATE admin_users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(String(next), 10), req.adminId]);
  await audit(req.adminId, req.adminName, 'change_password', 'admin', req.adminId, '');
  res.json({ ok: true });
});

router.use('/users', require('./users'));
router.use('/plans', require('./plans'));
router.use('/library', require('./library'));
router.use('/finance', require('./finance'));
router.use('/referrals', require('./referrals'));
router.use('/roulette', require('./roulette'));
router.use('/stats', require('./stats'));
router.use('/settings', adminAuth, require('./settings'));
router.use('/tickets', require('./tickets'));

// Registro de auditoría consultable.
router.get('/audit-logs', adminAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 300);
  const rows = await db.all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);
  res.json(rows.map(r => ({
    id: r.id, adminName: r.admin_name, action: r.action, entity: r.entity,
    entityId: r.entity_id, details: r.details, createdAt: r.created_at
  })));
});

module.exports = router;
