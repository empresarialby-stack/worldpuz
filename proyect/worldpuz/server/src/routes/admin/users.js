const express = require('express');
const db = require('../../db');
const { allow } = require('../../middleware');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { credit, debit } = require('../../lib/ledger');
const { notify, audit } = require('../../lib/activity');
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
    rows = await db.all(`SELECT * FROM users WHERE username ILIKE ? OR email ILIKE ? OR id::text = ? ORDER BY id DESC LIMIT 100`,
      [`%${q}%`, `%${q}%`, q]);
  } else if (status) {
    rows = await db.all('SELECT * FROM users WHERE status = ? ORDER BY id DESC LIMIT 200', [status]);
  } else {
    rows = await db.all('SELECT * FROM users ORDER BY id DESC LIMIT 200');
  }
  res.json(await Promise.all(rows.map(userRow)));
});

router.get('/:id', async (req, res) => {
  const u = await db.get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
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
  await db.run("UPDATE users SET status = 'suspended' WHERE id = ?", [req.params.id]);
  await notify(req.params.id, 'Cuenta suspendida', 'Tu cuenta ha sido suspendida. Contacta con soporte.', 'account');
  await audit(req.adminId, req.adminName, 'suspend_user', 'user', req.params.id, '');
  res.json({ ok: true });
});

router.post('/:id/reactivate', async (req, res) => {
  await db.run("UPDATE users SET status = 'active' WHERE id = ?", [req.params.id]);
  await notify(req.params.id, 'Cuenta reactivada', 'Tu cuenta vuelve a estar activa. ¡Bienvenido de nuevo!', 'account');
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
  const u = await db.get('SELECT id, username FROM users WHERE id = ?', [req.params.id]);
  if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
  const amountU = n2u(amount);
  const balanceAfter = amountU > 0
    ? await credit(u.id, 'admin_adjustment', amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` })
    : await debit(u.id, 'admin_adjustment', -amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` });
  await notify(u.id, 'Saldo ajustado', `${amount > 0 ? '+' : ''}${amount.toFixed(2)} ${currency}: ${reason}`, 'account');
  await audit(req.adminId, req.adminName, 'adjust_balance', 'user', u.id, { amount, currency, reason });
  res.json({ ok: true, balanceAfter: u2n(balanceAfter) });
});

module.exports = router;
