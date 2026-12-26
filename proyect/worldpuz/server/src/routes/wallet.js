const express = require('express');
const path = require('path');
const db = require('../db');
const { auth } = require('../middleware');
const { proofUpload } = require('../middleware/uploads');
const { n2u, u2n, badRequest, isUrlSafeAddress } = require('../lib/util');
const { getSetting } = require('../lib/settings');
const { getWallet } = require('../lib/users');
const { UPLOADS_DIR } = require('../paths');

const router = express.Router();

const TX_LABELS = {
  deposit: 'Depósito acreditado',
  withdrawal: 'Retiro completado',
  plan_purchase: 'Compra de plan',
  puzzle_reward: 'Recompensa de puzzle',
  puzzle_bonus: 'Bono de puzzle',
  daily_profit: 'Ganancia diaria',
  referral_bonus: 'Bonificación por referido',
  admin_adjustment: 'Ajuste administrativo'
};

function txJson(t) {
  return {
    id: t.id,
    type: t.type,
    label: TX_LABELS[t.type] || t.type,
    amount: u2n(Number(t.amount_usdt)),
    balanceAfter: u2n(Number(t.balance_after_usdt)),
    description: t.description,
    createdAt: t.created_at
  };
}

async function getTransactions(userId, { type, limit = 50, offset = 0 } = {}) {
  const lim = Math.min(Number(limit) || 50, 200);
  if (type) {
    return (await db.all('SELECT * FROM transactions WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT ? OFFSET ?', [userId, String(type), lim, Number(offset) || 0])).map(txJson);
  }
  return (await db.all('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', [userId, lim, Number(offset) || 0])).map(txJson);
}

router.get('/', auth, async (req, res) => {
  res.json({ wallet: await getWallet(req.userId), transactions: await getTransactions(req.userId, { limit: 20 }) });
});

router.get('/transactions', auth, async (req, res) => {
  res.json({ transactions: await getTransactions(req.userId, req.query) });
});

// ---- Depósitos ----
router.get('/deposit-info', auth, async (req, res) => {
  let networks = [];
  let methods = [];
  try { networks = JSON.parse(await getSetting('deposit_networks', '[]')); } catch { networks = []; }
  try { methods = JSON.parse(await getSetting('payment_methods', '[]')); } catch { methods = []; }
  res.json({
    networks,
    paymentMethods: methods.filter(m => m.active),
    minDeposit: Number(await getSetting('min_deposit_usdt', '5')),
    supportEmail: await getSetting('support_email', ''),
    instructions: [
      'Envía USDT desde tu billetera externa a la dirección de la red seleccionada.',
      'Realiza un único envío por solicitud e indica el hash (TXID) de la transacción.',
      'Adjunta el comprobante de la transferencia (captura o PDF).',
      'El equipo verificará el depósito en la red y acreditará el saldo en tu cuenta.'
    ]
  });
});

router.post('/deposits', auth, proofUpload.single('proof'), async (req, res) => {
  const min = Number(await getSetting('min_deposit_usdt', '5'));
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El depósito mínimo es ${min} USDT`);

  let networks = [];
  try { networks = JSON.parse(await getSetting('deposit_networks', '[]')); } catch {}
  const net = networks.find(n => n.key === String(req.body?.network || ''));
  if (!net) throw badRequest('Red de pago no válida');

  const txid = String(req.body?.txid || '').trim().slice(0, 120) || null;
  const proofPath = req.file ? `/uploads/proofs/${req.file.filename}` : null;

  const info = await db.run(`
    INSERT INTO deposits (user_id, amount_usdt, network, txid, proof_path)
    VALUES (?, ?, ?, ?, ?) RETURNING id`,
    [req.userId, n2u(amount), net.key, txid, proofPath]);

  res.json({
    deposit: {
      id: info.lastInsertRowid,
      amount,
      network: net.key,
      status: 'pending',
      createdAt: new Date().toISOString()
    },
    message: 'Solicitud de depósito registrada. El equipo verificará la transacción en la red.'
  });
});

router.get('/deposits', auth, async (req, res) => {
  const rows = await db.all('SELECT * FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.userId]);
  res.json(rows.map(d => ({
    id: d.id, amount: u2n(Number(d.amount_usdt)), network: d.network, txid: d.txid,
    hasProof: !!d.proof_path, status: d.status, note: d.note,
    createdAt: d.created_at, reviewedAt: d.reviewed_at
  })));
});

// Comprobante del propio usuario (no público).
router.get('/proofs/:file', auth, async (req, res) => {
  const d = await db.get('SELECT proof_path FROM deposits WHERE user_id = ? AND proof_path LIKE ? ORDER BY id DESC', [req.userId, `%/${req.params.file}`]);
  if (!d || !d.proof_path) return res.status(404).json({ error: 'Archivo no encontrado' });
  res.sendFile(path.join(UPLOADS_DIR, 'proofs', path.basename(d.proof_path)));
});

// ---- Retiros ----
router.get('/withdraw-info', auth, async (req, res) => {
  let networks = [];
  try { networks = JSON.parse(await getSetting('withdraw_networks', '[]')); } catch {}
  res.json({
    networks,
    minWithdrawal: Number(await getSetting('min_withdrawal_usdt', '10')),
    feePct: Number(await getSetting('withdrawal_fee_pct', '2')),
    wallet: await getWallet(req.userId)
  });
});

router.post('/withdrawals', auth, async (req, res) => {
  const min = Number(await getSetting('min_withdrawal_usdt', '10'));
  const feePct = Number(await getSetting('withdrawal_fee_pct', '0'));
  let networks = [];
  try { networks = JSON.parse(await getSetting('withdraw_networks', '[]')); } catch {}
  const amount = Number(req.body?.amount);
  const network = String(req.body?.network || '');
  const address = String(req.body?.address || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El retiro mínimo es ${min} USDT`);
  if (!networks.some(n => n.key === network)) throw badRequest('Red no válida');
  const validator = isUrlSafeAddress[network];
  if (validator && !validator(address)) throw badRequest('La dirección de billetera no es válida para la red seleccionada');

  const w = await getWallet(req.userId);
  if (amount > w.available) throw badRequest('Saldo disponible insuficiente', 'INSUFFICIENT_FUNDS');

  const amountU = n2u(amount);
  const feeU = Math.round(amountU * feePct / 100);
  const netU = amountU - feeU;

  const info = await db.run(`
    INSERT INTO withdrawals (user_id, amount_usdt, fee_usdt, net_usdt, network, address)
    VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    [req.userId, amountU, feeU, netU, network, address]);

  res.json({
    withdrawal: {
      id: info.lastInsertRowid,
      amount, fee: u2n(feeU), net: u2n(netU), network, address,
      status: 'pending', createdAt: new Date().toISOString()
    },
    wallet: w,
    message: 'Solicitud de retiro registrada. Será revisada por el equipo.'
  });
});

router.get('/withdrawals', auth, async (req, res) => {
  const rows = await db.all('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.userId]);
  res.json(rows.map(d => ({
    id: d.id, amount: u2n(Number(d.amount_usdt)), fee: u2n(Number(d.fee_usdt)), net: u2n(Number(d.net_usdt)),
    network: d.network, address: d.address, status: d.status, note: d.note,
    createdAt: d.created_at, reviewedAt: d.reviewed_at, completedAt: d.completed_at
  })));
});

module.exports = router;
