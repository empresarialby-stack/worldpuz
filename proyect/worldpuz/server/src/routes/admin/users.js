const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../../db');
const { allow } = require('../../middleware');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { credit, debit } = require('../../lib/ledger');
const { notify, audit } = require('../../lib/activity');
const { deleteUser } = require('../../lib/users');
const { touch } = require('../../lib/live');
const { disconnectUser } = require('../../ws');
const { publish } = require('../../lib/events');
const { tellAfter } = require('../../lib/admin-events');

const router = express.Router();
router.use(tellAfter(() => 'users')); // las demás pantallas abiertas se ponen al día

async function userRow(u) {
  const w = await db.get('SELECT * FROM wallets WHERE user_id = ?', [u.id]);
  const plan = await db.get(`
    SELECT p.name, p.level, up.expires_at FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' ORDER BY up.id DESC LIMIT 1`, [u.id]);
  const referrer = await db.get('SELECT username FROM users WHERE id = ?', [u.referred_by || 0]);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    refCode: u.ref_code,
    status: u.status,
    createdAt: u.created_at,
    registerIp: u.register_ip,
    googleLinked: !!u.google_sub,
    referredBy: referrer ? referrer.username : null,
    level: plan ? plan.level : 0,
    plan: plan ? `${plan.name} (N${plan.level})` : null,
    planExpires: plan ? plan.expires_at : null,
    available: w ? u2n(Number(w.available_usdt)) : 0,
    coins: w ? u2n(w.available_coins) : 0,
    totalEarned: w ? u2n(w.total_earned_coins) : 0,
    totalDeposited: w ? u2n(Number(w.total_deposited_usdt)) : 0,
    totalWithdrawn: w ? u2n(Number(w.total_withdrawn_usdt)) : 0
  };
}

router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  let rows;
  if (q) {
    rows = await db.all(`SELECT * FROM users WHERE status <> 'deleted' AND (username ILIKE ? OR email ILIKE ? OR id::text = ?) ORDER BY id DESC LIMIT 100`,
      [`%${q}%`, `%${q}%`, q]);
  } else if (status) {
    rows = await db.all("SELECT * FROM users WHERE status = ? AND status <> 'deleted' ORDER BY id DESC LIMIT 200", [status]);
  } else {
    rows = await db.all("SELECT * FROM users WHERE status <> 'deleted' ORDER BY id DESC LIMIT 200");
  }
  res.json(await Promise.all(rows.map(userRow)));
});

// Todas las rutas de un usuario pasan por aquí: uno eliminado ya no existe para el panel.
router.param('id', async (req, res, next, id) => {
  try {
    req.target = await db.get("SELECT * FROM users WHERE id = ? AND status <> 'deleted'", [Number(id) || 0]);
    if (!req.target) return res.status(404).json({ error: 'Usuario no encontrado' });
    next();
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res) => {
  const u = req.target;
  const base = await userRow(u);
  base.transactions = (await db.all('SELECT type, currency, amount_usdt, balance_after_usdt, description, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50', [u.id]))
    .map(t => ({ type: t.type, currency: t.currency, amount: u2n(Number(t.amount_usdt)), balanceAfter: u2n(Number(t.balance_after_usdt)), description: t.description, createdAt: t.created_at }));
  base.plans = await db.all(`SELECT p.name, p.level, up.status, up.started_at, up.expires_at FROM user_plans up JOIN plans p ON p.id = up.plan_id WHERE up.user_id = ? ORDER BY up.id DESC`, [u.id]);
  const refs = await db.get('SELECT COUNT(*) AS c FROM referrals WHERE referrer_id = ?', [u.id]);
  const pzs = await db.get('SELECT COUNT(*) AS c FROM game_results WHERE user_id = ?', [u.id]);
  base.referrals = Number(refs.c);
  base.puzzles = Number(pzs.c);
  res.json(base);
});

router.post('/:id/suspend', async (req, res) => {
  await db.run("UPDATE users SET status = 'suspended' WHERE id = ? AND status <> 'deleted'", [req.params.id]);
  await notify(req.params.id, 'Cuenta suspendida', 'Tu cuenta ha sido suspendida. Contacta con soporte.', 'account');
  await publish(); // sale de las clasificaciones
  await audit(req.adminId, req.adminName, 'suspend_user', 'user', req.params.id, '');
  res.json({ ok: true });
});

router.post('/:id/reactivate', async (req, res) => {
  await db.run("UPDATE users SET status = 'active' WHERE id = ? AND status <> 'deleted'", [req.params.id]);
  await notify(req.params.id, 'Cuenta reactivada', 'Tu cuenta vuelve a estar activa. ¡Bienvenido de nuevo!', 'account');
  await publish();
  await audit(req.adminId, req.adminName, 'reactivate_user', 'user', req.params.id, '');
  res.json({ ok: true });
});

// Ajuste manual de saldo (siempre registrado en el libro mayor).
router.post('/:id/adjust', allow('balances'), async (req, res) => {
  const amount = Number(req.body?.amount);
  const reason = String(req.body?.reason || '').trim();
  if (!Number.isFinite(amount) || amount === 0) throw badRequest('Cantidad de ajuste inválida');
  const currency = req.body?.currency === 'CPZ' ? 'CPZ' : 'USDT';
  if (!reason) throw badRequest('Indica el motivo del ajuste');
  const u = req.target;
  const amountU = n2u(amount);
  const balanceAfter = amountU > 0
    ? await credit(u.id, 'admin_adjustment', amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` })
    : await debit(u.id, 'admin_adjustment', -amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` });
  await notify(u.id, 'Saldo ajustado', `${amount > 0 ? '+' : ''}${amount.toFixed(2)} ${currency}: ${reason}`, 'account');
  await audit(req.adminId, req.adminName, 'adjust_balance', 'user', u.id, { amount, currency, reason });
  res.json({ ok: true, balanceAfter: u2n(balanceAfter) });
});

// Contraseña nueva: cierra las sesiones que el usuario tenga abiertas.
router.post('/:id/password', allow('accounts'), async (req, res) => {
  const u = req.target;
  const password = String(req.body?.password || '');
  if (password.length < 8) throw badRequest('La contraseña debe tener al menos 8 caracteres');
  await db.run("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? AND status <> 'deleted'", [bcrypt.hashSync(password, 10), u.id]);
  await notify(u.id, 'Contraseña cambiada', 'La administración puso una contraseña nueva a tu cuenta.', 'account');
  disconnectUser(u.id);
  await audit(req.adminId, req.adminName, 'reset_user_password', 'user', u.id, { username: u.username });
  res.json({ ok: true });
});

// No se puede deshacer, así que hay que repetir el nombre del usuario.
router.delete('/:id', allow('accounts'), async (req, res) => {
  const u = req.target;
  const referrer = await db.get('SELECT referrer_id AS id FROM referrals WHERE referee_id = ?', [u.id]);
  if (String(req.body?.confirm || '').trim().toLowerCase() !== u.username.toLowerCase()) throw badRequest('Escribe el nombre del usuario para confirmar', 'CONFIRM');
  await deleteUser(u.id);
  if (referrer) touch(referrer.id);
  await publish();
  await audit(req.adminId, req.adminName, 'delete_user', 'user', u.id, { username: u.username });
  res.json({ ok: true });
});

module.exports = router;
