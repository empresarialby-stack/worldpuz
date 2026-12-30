const express = require('express');
const path = require('path');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { u2n, badRequest } = require('../../lib/util');
const { credit, debit, lockUser } = require('../../lib/ledger');
const { notify, audit, logActivity } = require('../../lib/activity');
const { UPLOADS_DIR } = require('../../paths');

const router = express.Router();
router.use(adminAuth);
const NOW = () => new Date().toISOString();

// ---- Depósitos ----
router.get('/deposits', async (req, res) => {
  const status = String(req.query.status || '');
  const rows = (status
    ? await db.all(`SELECT d.*, u.username FROM deposits d JOIN users u ON u.id = d.user_id WHERE d.status = ? ORDER BY d.id DESC LIMIT 200`, [status])
    : await db.all(`SELECT d.*, u.username FROM deposits d JOIN users u ON u.id = d.user_id ORDER BY d.id DESC LIMIT 200`));
  res.json(rows.map(d => ({
    id: d.id, username: d.username, userId: d.user_id,
    amount: u2n(Number(d.amount_usdt)), network: d.network, txid: d.txid,
    proofUrl: d.proof_path ? `/api/admin/finance/proofs/${path.basename(d.proof_path)}` : null,
    status: d.status, note: d.note,
    createdAt: d.created_at, reviewedAt: d.reviewed_at
  })));
});

router.post('/deposits/:id/approve', async (req, res) => {
  const d = await db.get('SELECT * FROM deposits WHERE id = ?', [req.params.id]);
  if (!d) return res.status(404).json({ error: 'Depósito no encontrado' });
  if (d.status !== 'pending') throw badRequest('El depósito ya fue revisado');
  const u = await db.get('SELECT id, username FROM users WHERE id = ?', [d.user_id]);
  await db.tx(async () => {
    const r = await db.run("UPDATE deposits SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'", [req.adminId, NOW(), d.id]);
    if (!r.changes) throw badRequest('El depósito ya fue revisado');
    await credit(u.id, 'deposit', Number(d.amount_usdt), { refType: 'deposit', refId: d.id, description: `Depósito USDT (${d.network}) verificado` });
  });
  await notify(u.id, 'Depósito acreditado', `+${u2n(Number(d.amount_usdt)).toFixed(2)} USDT (${d.network})`);
  await logActivity('deposit', u, 'completó un depósito', Number(d.amount_usdt), 'USDT');
  await audit(req.adminId, req.adminName, 'approve_deposit', 'deposit', d.id, { amount: u2n(Number(d.amount_usdt)), user: u.username });
  res.json({ ok: true });
});

router.post('/deposits/:id/reject', async (req, res) => {
  const d = await db.get('SELECT * FROM deposits WHERE id = ?', [req.params.id]);
  if (!d) return res.status(404).json({ error: 'Depósito no encontrado' });
  if (d.status !== 'pending') throw badRequest('El depósito ya fue revisado');
  const note = String(req.body?.note || '').trim().slice(0, 300);
  await db.run("UPDATE deposits SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, note = ? WHERE id = ?", [req.adminId, NOW(), note, d.id]);
  await notify(d.user_id, 'Depósito rechazado', note || 'La transacción no pudo verificarse en la red.');
  await audit(req.adminId, req.adminName, 'reject_deposit', 'deposit', d.id, { note });
  res.json({ ok: true });
});

// Comprobante visible solo para administradores.
router.get('/proofs/:file', async (req, res) => {
  const d = await db.get('SELECT proof_path FROM deposits WHERE proof_path LIKE ?', [`%${req.params.file}`]);
  if (!d || !d.proof_path) return res.status(404).json({ error: 'Archivo no encontrado' });
  res.sendFile(path.join(UPLOADS_DIR, 'proofs', path.basename(d.proof_path)));
});

// ---- Retiros ----
router.get('/withdrawals', async (req, res) => {
  const status = String(req.query.status || '');
  const rows = (status
    ? await db.all(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.status = ? ORDER BY w.id DESC LIMIT 200`, [status])
    : await db.all(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id ORDER BY w.id DESC LIMIT 200`));
  res.json(rows.map(d => ({
    id: d.id, username: d.username, userId: d.user_id,
    amount: u2n(Number(d.amount_usdt)), fee: u2n(Number(d.fee_usdt)), net: u2n(Number(d.net_usdt)),
    network: d.network, address: d.address, status: d.status, note: d.note,
    createdAt: d.created_at, reviewedAt: d.reviewed_at, completedAt: d.completed_at
  })));
});

async function loadWithdrawal(id, expected) {
  const w = await db.get('SELECT * FROM withdrawals WHERE id = ?', [id]);
  if (!w) { const e = badRequest('Retiro no encontrado'); e.status = 404; throw e; }
  if (expected && !expected.includes(w.status)) throw badRequest(`Estado actual "${w.status}" no permite esta acción`);
  return w;
}

router.post('/withdrawals/:id/review', async (req, res) => {
  const w = await loadWithdrawal(req.params.id, ['pending']);
  await db.run("UPDATE withdrawals SET status = 'reviewing', reviewed_by = ?, reviewed_at = ? WHERE id = ?", [req.adminId, NOW(), w.id]);
  await audit(req.adminId, req.adminName, 'review_withdrawal', 'withdrawal', w.id, '');
  res.json({ ok: true });
});

// Cierra la reserva del retiro. Las solicitudes anteriores a esta versión
// (reserved = 0) no tenían el dinero apartado y se debitan aquí.
router.post('/withdrawals/:id/approve', async (req, res) => {
  const w = await loadWithdrawal(req.params.id, ['pending', 'reviewing']);
  await db.tx(async () => {
    await lockUser(w.user_id);
    const r = await db.run("UPDATE withdrawals SET status = 'processing', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status IN ('pending','reviewing')", [req.adminId, NOW(), w.id]);
    if (!r.changes) throw badRequest('El retiro ya fue revisado');
    if (w.reserved) {
      await db.run('UPDATE wallets SET pending_usdt = pending_usdt - ?, total_withdrawn_usdt = total_withdrawn_usdt + ? WHERE user_id = ?', [w.amount_usdt, w.amount_usdt, w.user_id]);
    } else {
      await debit(w.user_id, 'withdrawal', Number(w.amount_usdt), { refType: 'withdrawal', refId: w.id, description: `Retiro USDT (${w.network}) aprobado` });
    }
  });
  await notify(w.user_id, 'Retiro aprobado', `${u2n(w.amount_usdt).toFixed(2)} USDT. El pago se está procesando.`);
  await audit(req.adminId, req.adminName, 'approve_withdrawal', 'withdrawal', w.id, { amount: u2n(w.amount_usdt) });
  res.json({ ok: true });
});

router.post('/withdrawals/:id/complete', async (req, res) => {
  const w = await loadWithdrawal(req.params.id, ['processing']);
  const u = await db.get('SELECT id, username FROM users WHERE id = ?', [w.user_id]);
  await db.run("UPDATE withdrawals SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'processing'", [NOW(), w.id]);
  await notify(u.id, 'Retiro completado', `${u2n(Number(w.net_usdt)).toFixed(2)} USDT enviados a tu billetera (${w.network}).`);
  await logActivity('withdrawal', u, 'completó un retiro', Number(w.net_usdt), 'USDT');
  await audit(req.adminId, req.adminName, 'complete_withdrawal', 'withdrawal', w.id, '');
  res.json({ ok: true });
});

// Rechazar: solo antes de aprobar. Devuelve al saldo lo que estaba apartado.
router.post('/withdrawals/:id/reject', async (req, res) => {
  const w = await loadWithdrawal(req.params.id, ['pending', 'reviewing']);
  const note = String(req.body?.note || '').trim().slice(0, 300);
  await db.tx(async () => {
    await lockUser(w.user_id);
    const r = await db.run("UPDATE withdrawals SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, note = ? WHERE id = ? AND status IN ('pending','reviewing')", [req.adminId, NOW(), note, w.id]);
    if (!r.changes) throw badRequest('El retiro ya fue revisado');
    if (w.reserved) {
      await db.run('UPDATE wallets SET pending_usdt = pending_usdt - ? WHERE user_id = ?', [w.amount_usdt, w.user_id]);
      await credit(w.user_id, 'withdrawal_refund', Number(w.amount_usdt), { refType: 'withdrawal', refId: w.id, description: 'Retiro rechazado: saldo devuelto' });
    }
  });
  await notify(w.user_id, 'Retiro rechazado', note || 'La solicitud no pudo procesarse. Revisa los datos e inténtalo de nuevo.');
  await audit(req.adminId, req.adminName, 'reject_withdrawal', 'withdrawal', w.id, { note });
  res.json({ ok: true });
});

// ---- Canjes ----
router.get('/swaps', async (req, res) => {
  const rows = await db.all('SELECT s.*, u.username FROM swaps s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 200');
  res.json(rows.map(r => ({
    id: r.id, username: r.username, userId: r.user_id, coins: u2n(r.coins), rate: Number(r.rate),
    fee: u2n(r.fee_usdt), net: u2n(r.net_usdt), createdAt: r.created_at
  })));
});

// ---- Movimientos ----
router.get('/transactions', async (req, res) => {
  const type = String(req.query.type || '');
  const userId = Number(req.query.userId || 0);
  const rows = await db.all(`
    SELECT t.*, u.username FROM transactions t JOIN users u ON u.id = t.user_id
    WHERE ($1::text = '' OR t.type = $1::text) AND ($2::int = 0 OR t.user_id = $2::int)
    ORDER BY t.id DESC LIMIT 200`, [type, userId || 0]);
  res.json(rows.map(t => ({
    id: t.id, username: t.username, userId: t.user_id, type: t.type, currency: t.currency,
    amount: u2n(Number(t.amount_usdt)), balanceAfter: u2n(Number(t.balance_after_usdt)),
    description: t.description, createdAt: t.created_at
  })));
});

module.exports = router;
