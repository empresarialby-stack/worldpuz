const db = require('../db');
const { u2n, maskUsername } = require('./util');
const { broadcast, sendToUser } = require('../ws');

// Registro de actividad real de la plataforma (alimenta el banner "Actividad de la comunidad").
// Los eventos financieros y de juego solo se publican de usuarios con plan activo;
// los registros de nuevos usuarios siempre se publican.
async function userHasActivePlan(userId) {
  return !!(await db.get("SELECT id FROM user_plans WHERE user_id = ? AND status = 'active'", [userId]));
}

async function logActivity(kind, user, message, amountU = null) {
  const username = user ? user.username : '';
  const show = kind === 'register' || (user && await userHasActivePlan(user.id));
  if (!show) return;
  const info = await db.run(
    'INSERT INTO activity_log (user_id, kind, username, message, amount_usdt) VALUES (?, ?, ?, ?, ?) RETURNING id',
    [user ? user.id : null, kind, maskUsername(username), message, amountU]);
  broadcast('activity', {
    id: info.lastInsertRowid,
    kind,
    username: maskUsername(username),
    message,
    amount: amountU != null ? u2n(amountU) : null,
    createdAt: new Date().toISOString()
  });
}

async function notify(userId, title, body = '') {
  const info = await db.run('INSERT INTO notifications (user_id, title, body) VALUES (?, ?, ?) RETURNING id', [userId, title, body]);
  sendToUser(userId, 'notification', { id: info.lastInsertRowid, title, body, createdAt: new Date().toISOString() });
}

async function audit(adminId, adminName, action, entity, entityId, details) {
  await db.run('INSERT INTO audit_logs (admin_id, admin_name, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    [adminId, adminName || '', action, entity || '', entityId || null, typeof details === 'string' ? details : JSON.stringify(details || {})]);
}

module.exports = { logActivity, notify, audit, userHasActivePlan };
