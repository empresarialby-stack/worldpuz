const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../../db');
const cfg = require('../../config');
const { badRequest, isUsername } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const { PERMISSIONS, ALL, permissionsOf } = require('../../lib/team');

// Cuentas del panel. Solo entra la cuenta principal, que no se puede cambiar ni quitar aquí.
const router = express.Router();

router.get('/', async (req, res) => {
  const rows = await db.all(`SELECT a.*, (SELECT MAX(created_at) FROM audit_logs l WHERE l.admin_id = a.id AND l.action = 'login') AS last_login
    FROM admin_users a ORDER BY (a.role = 'owner') DESC, a.id`);
  res.json({
    permissions: PERMISSIONS,
    members: rows.map(a => ({
      id: a.id, username: a.username, role: a.role, permissions: permissionsOf(a),
      active: !!a.active, createdAt: a.created_at, lastLogin: a.last_login
    }))
  });
});

function readAccess(body) {
  const role = body.role === 'admin' ? 'admin' : body.role === 'moderator' ? 'moderator' : null;
  if (!role) throw badRequest('Elige administrador o moderador');
  const permissions = ALL.filter(p => Array.isArray(body.permissions) && body.permissions.includes(p));
  if (!permissions.length) throw badRequest('Marca al menos un permiso');
  if (permissions.includes('balances') && !permissions.includes('users')) throw badRequest('Para ajustar saldos también hace falta el permiso de usuarios');
  return { role, permissions };
}

function readPassword(value) {
  const password = String(value || '');
  if (password.length < 10) throw badRequest('La contraseña debe tener al menos 10 caracteres');
  if (password === cfg.defaultAdminPassword) throw badRequest('Esa contraseña es pública. Elige otra');
  return bcrypt.hashSync(password, 10);
}

async function findMember(id) {
  const member = await db.get('SELECT id, username, role FROM admin_users WHERE id = ?', [Number(id) || 0]);
  if (!member) throw Object.assign(badRequest('Cuenta no encontrada'), { status: 404 });
  if (member.role === 'owner') throw badRequest('La cuenta principal no se puede cambiar ni quitar', 'OWNER_LOCKED');
  return member;
}

router.post('/', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!isUsername(username)) throw badRequest('El usuario debe tener de 3 a 20 letras, números o guiones bajos');
  const { role, permissions } = readAccess(req.body);
  const hash = readPassword(req.body.password);
  if (await db.get('SELECT 1 AS x FROM admin_users WHERE lower(username) = lower(?)', [username])) throw badRequest('Ya existe una cuenta con ese usuario');
  const r = await db.run('INSERT INTO admin_users (username, password_hash, role, permissions) VALUES (?, ?, ?, ?) RETURNING id', [username, hash, role, JSON.stringify(permissions)]);
  await audit(req.adminId, req.adminName, 'create_admin', 'admin', r.lastInsertRowid, { username, role, permissions });
  res.json({ ok: true, id: r.lastInsertRowid });
});

router.put('/:id', async (req, res) => {
  const member = await findMember(req.params.id);
  const { role, permissions } = readAccess(req.body || {});
  const active = req.body.active === false ? 0 : 1;
  await db.run('UPDATE admin_users SET role = ?, permissions = ?, active = ? WHERE id = ?', [role, JSON.stringify(permissions), active, member.id]);
  await audit(req.adminId, req.adminName, 'update_admin', 'admin', member.id, { username: member.username, role, permissions, active: !!active });
  res.json({ ok: true });
});

// Contraseña nueva: cierra las sesiones abiertas de esa cuenta.
router.post('/:id/password', async (req, res) => {
  const member = await findMember(req.params.id);
  await db.run('UPDATE admin_users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [readPassword(req.body?.password), member.id]);
  await audit(req.adminId, req.adminName, 'reset_admin_password', 'admin', member.id, { username: member.username });
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const member = await findMember(req.params.id);
  await db.run('DELETE FROM admin_users WHERE id = ?', [member.id]);
  await audit(req.adminId, req.adminName, 'delete_admin', 'admin', member.id, { username: member.username });
  res.json({ ok: true });
});

module.exports = router;
