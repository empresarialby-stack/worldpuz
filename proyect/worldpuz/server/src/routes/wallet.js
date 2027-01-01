const express = require('express');
const db = require('../db');
const { auth, rateLimit } = require('../middleware');
const { proofUpload } = require('../middleware/uploads');
const { n2u, u2n, badRequest, isUrlSafeAddress } = require('../lib/util');
const { getSetting, getNumber, isOn, googleRules, getCoin } = require('../lib/settings');
const { credit, debit, lockUser } = require('../lib/ledger');
const { notify } = require('../lib/activity');
const { getWallet } = require('../lib/users');
const { parseList, openDepositOptions, cleanTxid, PROOF_DIR, newProofPath, sendProof } = require('../lib/deposits');
const { tellAdmins } = require('../lib/admin-events');

const router = express.Router();
const moneyLimit = rateLimit({ max: 30, by: 'user' }); // de sobra para una persona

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
  task: 'Tarea completada',
  streak: 'Racha diaria',
  ad_task: 'Oferta completada',
  ad_reversal: 'Oferta anulada',
  event_prize: 'Premio de evento',
  ranking_prize: 'Premio del ranking',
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

const readList = async (key) => parseList(await getSetting(key));

// ---- Depósitos ----
router.get('/deposit-info', auth, async (req, res) => {
  res.json({ ...(await openDepositOptions()), minDeposit: await getNumber('min_deposit_usdt') });
});

const MAX_PENDING_DEPOSITS = 5;

router.post('/deposits', auth, moneyLimit, proofUpload.single('proof'), async (req, res) => {
  const { networks, paymentMethods } = await openDepositOptions();
  if (!networks.length && !paymentMethods.length) throw badRequest('Los depósitos están cerrados en este momento', 'DEPOSITS_CLOSED');
  const chosen = String(req.body?.network || '');
  const net = networks.find(n => n.key === chosen);
  const method = !net && paymentMethods.find(m => `pago:${m.key}` === chosen);
  if (!net && !method) throw badRequest('Elige una forma de pago válida');

  const min = await getNumber('min_deposit_usdt');
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El depósito mínimo es ${min} USDT`);

  const txid = cleanTxid(req.body?.txid);
  if (!txid && !req.file) throw badRequest('Escribe el hash (TXID) o adjunta el comprobante', 'PROOF_REQUIRED');

  const id = await db.tx(async () => {
    await db.exec('SELECT pg_advisory_xact_lock(742027)'); // dos avisos del mismo envío no pasan a la vez
    const { c } = await db.get("SELECT COUNT(*) AS c FROM deposits WHERE user_id = ? AND status = 'pending'", [req.userId]);
    if (Number(c) >= MAX_PENDING_DEPOSITS) throw badRequest('Ya tienes varios depósitos por revisar. Espera a que el equipo los revise.', 'TOO_MANY_PENDING');
    if (txid && await db.get("SELECT 1 AS x FROM deposits WHERE lower(txid) = lower(?) AND status <> 'rejected'", [txid])) {
      throw badRequest('Esa transacción ya está registrada', 'TXID_USED');
    }
    const info = await db.run('INSERT INTO deposits (user_id, amount_usdt, network, txid, proof_path) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [req.userId, n2u(amount), net ? net.key : method.name, txid, req.file ? newProofPath(req.file) : null]);
    if (req.file) await db.run('INSERT INTO deposit_proofs (deposit_id, data) VALUES (?, ?)', [info.lastInsertRowid, req.file.buffer]);
    return info.lastInsertRowid;
  });
  const { username } = await db.get('SELECT username FROM users WHERE id = ?', [req.userId]);
  tellAdmins('deposits', 'Depósito por revisar', `${username}: ${amount} USDT por ${net ? net.name : method.name}`);
  res.json({ deposit: { id }, message: 'Depósito registrado. Te avisaremos cuando lo revisemos.' });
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
  await sendProof(res, await db.get('SELECT id, proof_path FROM deposits WHERE user_id = ? AND proof_path = ?', [req.userId, PROOF_DIR + req.params.file]));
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

router.post('/withdrawals', auth, moneyLimit, async (req, res) => {
  if ((await googleRules()).toWithdraw && !(await db.get('SELECT google_sub FROM users WHERE id = ?', [req.userId])).google_sub) {
    throw badRequest('Vincula tu cuenta de Google en tu perfil para poder retirar', 'GOOGLE_NEEDED');
  }
  const min = Number(await getSetting('min_withdrawal_usdt', '10'));
  const feePct = Number(await getSetting('withdrawal_fee_pct', '0'));
  const networks = await readList('withdraw_networks');
  const amount = Number(req.body?.amount);
  const network = String(req.body?.network || '');
  const address = String(req.body?.address || '').trim();

  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) throw badRequest('Cantidad inválida');
  if (amount < min) throw badRequest(`El retiro mínimo es ${min} USDT`);
  if (!networks.some(n => n.key === network)) throw badRequest('Red no válida');
  if (!address || address.length > 200) throw badRequest('Escribe la dirección de tu billetera');
  const validator = isUrlSafeAddress[network];
  if (validator && !validator(address)) throw badRequest('La dirección de billetera no es válida para la red seleccionada');

  const amountU = n2u(amount);
  const feeU = Math.round(amountU * feePct / 100);
  const netU = amountU - feeU;
  if (netU <= 0) throw badRequest('La cantidad es demasiado pequeña para retirarla');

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

  const { username } = await db.get('SELECT username FROM users WHERE id = ?', [req.userId]);
  tellAdmins('withdrawals', 'Retiro por revisar', `${username}: ${amount} USDT por ${network}`);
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

router.post('/swap', auth, moneyLimit, async (req, res) => {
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
  await notify(req.userId, 'Cambio realizado', `${coins} CPZ por ${u2n(netU)} USDT`, 'account');
  tellAdmins('swaps');
  res.json({ net: u2n(netU), wallet: await getWallet(req.userId) });
});

module.exports = router;
