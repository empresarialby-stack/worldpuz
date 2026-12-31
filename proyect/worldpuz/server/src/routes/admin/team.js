const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../../db');
const cfg = require('../../config');
const { badRequest, isUsername } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const { PERMISSIONS, ALL, permissionsOf } = require('../../lib/team');

// Cuentas del panel. Entran la cuenta principal y los administradores. Reglas:
//  · La cuenta principal no se puede cambiar, desactivar ni quitar aquí.
//  · Nadie cambia su propia cuenta desde aquí, ni da permisos que no tiene.
//  · Una cuenta con más permisos que la tuya no la puedes tocar.
const router = express.Router();

router.get('/', async (req, res) => {
  const rows = await db.all(`SELECT a.*, (SELECT MAX(created_at) FROM audit_logs l WHERE l.admin_id = a.id AND l.action = 'login') AS last_login
    FROM admin_users a ORDER BY (a.role = 'owner') DESC, a.id`);
  res.json({
    permissions: PERMISSIONS,
    members: rows.map(a => ({
      id: a.id, username: a.username, role: a.role, permissions: permissionsOf(a),
      manageable: !blocked(req.admin, a), active: !!a.active, createdAt: a.created_at, lastLogin: a.last_login
    }))
  });
});

// Motivo por el que `me` no puede tocar esa cuenta, o null si puede.
function blocked(me, member) {
  if (member.role === 'owner') return badRequest('La cuenta principal no se puede cambiar ni quitar', 'OWNER_LOCKED');
  if (member.id === me.id) return badRequest('No puedes cambiar tu propia cuenta desde aquí', 'SELF_LOCKED');
  if (!permissionsOf(member).every(p => me.permissions.includes(p))) {
    return Object.assign(badRequest('Esa cuenta tiene permisos que tú no tienes', 'FORBIDDEN'), { status: 403 });
  }
  return null;
}

function readAccess(body, me) {
  const role = body.role === 'admin' ? 'admin' : body.role === 'moderator' ? 'moderator' : null;
  if (!role) throw badRequest('Elige administrador o moderador');
  const permissions = ALL.filter(p => Array.isArray(body.permissions) && body.permissions.includes(p));
  if (!permissions.length) throw badRequest('Marca al menos un permiso');
  if (!permissions.every(p => me.permissions.includes(p))) throw Object.assign(badRequest('Solo puedes dar permisos que tú tienes', 'FORBIDDEN'), { status: 403 });
  if (['balances', 'accounts'].some(p => permissions.includes(p)) && !permissions.includes('users')) throw badRequest('Para ajustar saldos, cambiar contraseñas o eliminar usuarios también hace falta el permiso de usuarios');
  return { role, permissions };
}

async function readPassword(value) {
  const password = String(value || '');
  if (password.length < 10) throw badRequest('La contraseña debe tener al menos 10 caracteres');
  if (password === cfg.publicAdminPassword) throw badRequest('Esa contraseña es pública. Elige otra');
  return bcrypt.hash(password, 10);
}

async function findMember(req) {
  const member = await db.get('SELECT id, username, role, permissions FROM admin_users WHERE id = ?', [Number(req.params.id) || 0]);
  if (!member) throw Object.assign(badRequest('Cuenta no encontrada'), { status: 404 });
  const reason = blocked(req.admin, member);
  if (reason) throw reason;
  return member;
}

router.post('/', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!isUsername(username)) throw badRequest('El usuario debe tener de 3 a 20 letras, números o guiones bajos');
  const { role, permissions } = readAccess(req.body, req.admin);
  const hash = await readPassword(req.body.password);
  if (await db.get('SELECT 1 AS x FROM admin_users WHERE lower(username) = lower(?)', [username])) throw badRequest('Ya existe una cuenta con ese usuario');
  const r = await db.run('INSERT INTO admin_users (username, password_hash, role, permissions) VALUES (?, ?, ?, ?) RETURNING id', [username, hash, role, JSON.stringify(permissions)]);
  await audit(req.adminId, req.adminName, 'create_admin', 'admin', r.lastInsertRowid, { username, role, permissions });
  res.json({ ok: true, id: r.lastInsertRowid });
});

router.put('/:id', async (req, res) => {
  const member = await findMember(req);
  const { role, permissions } = readAccess(req.body || {}, req.admin);
  const active = req.body.active === false ? 0 : 1;
  await db.run('UPDATE admin_users SET role = ?, permissions = ?, active = ? WHERE id = ?', [role, JSON.stringify(permissions), active, member.id]);
  await audit(req.adminId, req.adminName, 'update_admin', 'admin', member.id, { username: member.username, role, permissions, active: !!active });
  res.json({ ok: true });
});

// Contraseña nueva: cierra las sesiones abiertas de esa cuenta.
router.post('/:id/password', async (req, res) => {
  const member = await findMember(req);
  await db.run('UPDATE admin_users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [await readPassword(req.body?.password), member.id]);
  await audit(req.adminId, req.adminName, 'reset_admin_password', 'admin', member.id, { username: member.username });
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const member = await findMember(req);
  await db.run('DELETE FROM admin_users WHERE id = ?', [member.id]);
  await audit(req.adminId, req.adminName, 'delete_admin', 'admin', member.id, { username: member.username });
  res.json({ ok: true });
});

module.exports = router;
