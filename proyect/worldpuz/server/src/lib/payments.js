const db = require('../db');
const { u2n, maskUsername, badRequest } = require('./util');

// Página pública de pagos: solo retiros enviados de verdad y con su transacción, que cualquiera puede
// comprobar en el explorador de la red. Sin transacción anotada, el retiro no sale.
const HEX = /^[0-9a-f]{64}$/i;
const EVM = /^0x[0-9a-f]{64}$/i;
const NETWORKS = {
  TRC20: { ok: (t) => HEX.test(t), url: (t) => `https://tronscan.org/#/transaction/${t}` },
  BEP20: { ok: (t) => EVM.test(t), url: (t) => `https://bscscan.com/tx/${t}` },
  ERC20: { ok: (t) => EVM.test(t), url: (t) => `https://etherscan.io/tx/${t}` },
  TON: { ok: (t) => HEX.test(t) || /^[\w+/-]{43}=?$/.test(t), url: (t) => `https://tonviewer.com/transaction/${encodeURIComponent(t)}` }
};

// El hash que escribe administración, o null si lo deja vacío.
function readTxid(network, value) {
  const txid = String(value || '').trim();
  if (!txid) return null;
  const net = NETWORKS[network];
  if (!net) throw badRequest('Para esa red no se puede publicar la transacción. Deja el hash vacío.', 'TXID_NETWORK');
  if (!net.ok(txid)) throw badRequest(`Ese hash no es de la red ${network}. Cópialo otra vez de tu billetera.`, 'TXID_BAD');
  return txid;
}

const WHERE = "w.status = 'completed' AND w.txid IS NOT NULL";
const hasPayments = async () => !!await db.get(`SELECT 1 AS x FROM withdrawals w WHERE ${WHERE} LIMIT 1`);

async function payments() {
  const total = await db.get(`SELECT COUNT(*) AS count, COUNT(DISTINCT w.user_id) AS users, COALESCE(SUM(w.net_usdt), 0) AS sum FROM withdrawals w WHERE ${WHERE}`);
  const rows = await db.all(`SELECT w.id, w.net_usdt, w.network, w.txid, w.completed_at, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id
    WHERE ${WHERE} ORDER BY w.completed_at DESC, w.id DESC LIMIT 100`);
  return {
    count: Number(total.count), users: Number(total.users), total: u2n(Number(total.sum)),
    list: rows.map(r => ({ id: r.id, username: maskUsername(r.username), amount: u2n(Number(r.net_usdt)), network: r.network, url: NETWORKS[r.network]?.url(r.txid) || null, paidAt: r.completed_at }))
  };
}

module.exports = { readTxid, hasPayments, payments };
