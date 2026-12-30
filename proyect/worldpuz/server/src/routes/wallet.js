const express = require('express');
const path = require('path');
const db = require('../db');
const { auth } = require('../middleware');
const { proofUpload } = require('../middleware/uploads');
const { n2u, u2n, badRequest, isUrlSafeAddress } = require('../lib/util');
const { getSetting, getNumber, isOn, getCoin } = require('../lib/settings');
const { credit, debit, lockUser } = require('../lib/ledger');
const { notify } = require('../lib/activity');
const { getWallet } = require('../lib/users');
const { UPLOADS_DIR } = require('../paths');

const router = express.Router();

const TX_LABELS = {
  deposit: 'Depósito acreditado',
  withdrawal: 'Retiro',
  withdrawal_hold: 'Retiro solicitado',
  withdrawal_refund: 'Retiro devuelto',
  plan_purchase: 'Compra de plan',
  puzzle_reward: 'Recompensa de puzzle',
  puzzle_bonus: 'Bono de puzzle',
  daily_profit: 'Monedas diarias del plan',
  referral_bonus: 'Bonificación por referido',
  roulette: 'Premio de la ruleta',
  swap: 'Cambio de monedas',
  admin_adjustment: 'Ajuste administrativo'
};

function txJson(t) {
  return {
    id: t.id,
    type: t.type,
    label: TX_LABELS[t.type] || t.type,
    currency: t.currency,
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

// Direcciones y datos de ejemplo que sembraba la versión anterior: nunca se
// enseñan, porque el dinero enviado ahí se perdería.
const isPlaceholder = (text) => !String(text || '').trim() || /WorldpuzDEMO|123456789/.test(text);

async function readList(key) {
  try { return JSON.parse(await getSetting(key)); } catch { return []; }
}
const depositNetworks = async () => (await readList('deposit_networks')).filter(n => !isPlaceholder(n.address));

// ---- Depósitos ----
router.get('/deposit-info', auth, async (req, res) => {
  res.json({
    networks: await depositNetworks(),
    paymentMethods: (await readList('payment_methods')).filter(m => m.active && !isPlaceholder(m.details)),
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

  const net = (await depositNetworks()).find(n => n.key === String(req.body?.network || ''));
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
  const networks = await readList('withdraw_networks');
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
  const networks = await readList('withdraw_networks');
  const amount = Number(req.body?.amount);
  const network = String(req.body?.network || '');
  const address = String(req.body?.address || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El retiro mínimo es ${min} USDT`);
  if (!networks.some(n => n.key === network)) throw badRequest('Red no válida');
  const validator = isUrlSafeAddress[network];
  if (validator && !validator(address)) throw badRequest('La dirección de billetera no es válida para la red seleccionada');

  const amountU = n2u(amount);
  const feeU = Math.round(amountU * feePct / 100);
  const netU = amountU - feeU;

  // El importe sale del saldo al solicitarlo y vuelve si se rechaza, así no se
  // puede pedir dos veces el mismo dinero.
  const info = await db.tx(async () => {
    await lockUser(req.userId);
    const r = await db.run(`
      INSERT INTO withdrawals (user_id, amount_usdt, fee_usdt, net_usdt, network, address, reserved)
      VALUES (?, ?, ?, ?, ?, ?, 1) RETURNING id`,
      [req.userId, amountU, feeU, netU, network, address]);
    await debit(req.userId, 'withdrawal_hold', amountU, { refType: 'withdrawal', refId: r.lastInsertRowid, description: `Retiro solicitado (${network})` });
    await db.run('UPDATE wallets SET pending_usdt = pending_usdt + ? WHERE user_id = ?', [amountU, req.userId]);
    return r;
  });

  res.json({
    withdrawal: {
      id: info.lastInsertRowid,
      amount, fee: u2n(feeU), net: u2n(netU), network, address,
      status: 'pending', createdAt: new Date().toISOString()
    },
    wallet: await getWallet(req.userId),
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

// ---- Canje de CoinsPuzz por USDT ----
router.get('/swap', auth, async (req, res) => {
  const rows = await db.all('SELECT * FROM swaps WHERE user_id = ? ORDER BY id DESC LIMIT 30', [req.userId]);
  res.json({
    enabled: await isOn('swap_enabled'),
    coin: await getCoin(),
    minCoins: await getNumber('swap_min_coins'),
    feePct: await getNumber('swap_fee_pct'),
    history: rows.map(r => ({ id: r.id, coins: u2n(r.coins), rate: Number(r.rate), fee: u2n(r.fee_usdt), net: u2n(r.net_usdt), createdAt: r.created_at }))
  });
});

router.post('/swap', auth, async (req, res) => {
  if (!await isOn('swap_enabled')) throw badRequest('El cambio está desactivado por ahora', 'SWAP_OFF');
  const coins = Number(req.body?.coins);
  const min = await getNumber('swap_min_coins');
  if (!Number.isFinite(coins) || coins <= 0) throw badRequest('Cantidad inválida');
  if (coins < min) throw badRequest(`El cambio mínimo es de ${min} CPZ`);

  const { value: rate } = await getCoin();
  // El usuario confirma un precio: si el administrador lo cambió, debe volver a mirar.
  if (Number(req.body?.rate) !== rate) throw badRequest('El valor de la moneda acaba de cambiar. Revisa el cambio.', 'RATE_CHANGED');

  const coinsU = n2u(coins);
  const grossU = Math.floor(coinsU * rate + 1e-6);
  const feeU = Math.ceil(grossU * await getNumber('swap_fee_pct') / 100 - 1e-6);
  const netU = grossU - feeU;
  if (netU <= 0) throw badRequest('La cantidad es demasiado pequeña para cambiarla');

  await db.tx(async () => {
    await lockUser(req.userId);
    const r = await db.run('INSERT INTO swaps (user_id, coins, rate, fee_usdt, net_usdt) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [req.userId, coinsU, rate, feeU, netU]);
    const opt = { refType: 'swap', refId: r.lastInsertRowid, description: `${coins} CPZ por ${u2n(netU)} USDT` };
    await debit(req.userId, 'swap', coinsU, { ...opt, currency: 'CPZ' });
    await credit(req.userId, 'swap', netU, opt);
  });
  await notify(req.userId, 'Cambio realizado', `${coins} CPZ por ${u2n(netU)} USDT`);
  res.json({ net: u2n(netU), wallet: await getWallet(req.userId) });
});

module.exports = router;
