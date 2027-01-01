const db = require('../db');
const { u2n, maskUsername } = require('./util');
const { broadcast, sendToUser, sendToUsers } = require('../ws');

// Lo que se publica en el banner de Inicio. Compras, depósitos y retiros quedan
// solo en el registro interno.
const PUBLIC_KINDS = ['register', 'puzzle', 'roulette', 'task', 'event'];

async function logActivity(kind, user, message, amountU = null, currency = 'CPZ') {
  const username = maskUsername(user.username);
  const info = await db.run(
    'INSERT INTO activity_log (user_id, kind, username, message, amount_usdt, currency) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
    [user.id, kind, username, message, amountU, currency]);
  if (!PUBLIC_KINDS.includes(kind)) return;
  db.afterCommit(() => broadcast('activity', {
    id: info.lastInsertRowid, kind, username, message, currency,
    amount: amountU != null ? u2n(amountU) : null,
    createdAt: new Date().toISOString()
  }));
}

async function notify(userId, title, body = '', kind = 'general') {
  const info = await db.run('INSERT INTO notifications (user_id, title, body, kind) VALUES (?, ?, ?, ?) RETURNING id', [userId, title, body, kind]);
  db.afterCommit(() => sendToUser(userId, 'notification', { id: info.lastInsertRowid, title, body, kind, createdAt: new Date().toISOString() }));
}

// Un mismo aviso para todos los usuarios activos.
async function notifyAll(title, body, kind) {
  const r = await db.run("INSERT INTO notifications (user_id, title, body, kind) SELECT id, ?, ?, ? FROM users WHERE status = 'active'", [title, body, kind]);
  sendToUsers('notification', { title, body, kind, createdAt: new Date().toISOString() });
  return r.changes;
}

async function audit(adminId, adminName, action, entity, entityId, details) {
  await db.run('INSERT INTO audit_logs (admin_id, admin_name, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    [adminId, adminName || '', action, entity || '', entityId || null, typeof details === 'string' ? details : JSON.stringify(details || {})]);
}

module.exports = { logActivity, notify, notifyAll, audit, PUBLIC_KINDS };
