const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { n2u, u2n } = require('./util');
const { isOn } = require('./settings');
const { credit, debit, lockUser } = require('./ledger');
const { notify } = require('./activity');

// Muro de anuncios y tareas de una red externa: oiii o Lootably. El usuario lo abre en otra
// pestaña y es la red, de servidor a servidor, quien confirma cada tarea (postback). Cada una paga
// los CPZ que la red le enseñó al usuario y además desbloquea un premio de puzzle, tarea o ruleta.
// Se usan todas las redes que tengan sus claves en el servidor; el usuario elige en cuál.
const same = (given, good) => {
  const a = Buffer.from(String(given || ''), 'hex');
  return a.length === good.length && crypto.timingSafeEqual(a, good);
};
const number = (v) => (v.trim() === '' ? NaN : Number(v));
const pick = (src, keys) => Object.fromEntries(keys.map(k => [k, typeof src?.[k] === 'string' ? src[k] : '']));

// https://aoytasks.com/docs/
// La firma es HMAC-SHA256 de transId, subId y reward, tal como llegan. status 2 es una devolución.
const aoytasks = {
  name: 'AoyTasks',
  retired: true, // ya no se ofrece; solo atiende avisos y devoluciones de tareas ya hechas
  configured: () => cfg.aoytasksSecret !== '' && /^[\w-]+$/.test(cfg.aoytasksApiKey),
  read(src) {
    const q = pick(src, ['subId', 'transId', 'reward', 'payout', 'status', 'debug', 'offer_name', 'signature']);
    return {
      signed: same(q.signature, crypto.createHmac('sha256', cfg.aoytasksSecret).update(q.transId + q.subId + q.reward).digest()),
      test: q.debug === '1',
      userId: q.subId, transactionId: q.transId, offer: q.offer_name,
      reward: Math.abs(number(q.reward)), // en una devolución puede llegar en negativo
      revenue: q.payout.trim() === '' ? 0 : Math.abs(number(q.payout)),
      status: q.status === '2' ? 'reversed' : q.status === '1' && number(q.reward) >= 0 ? 'done' : 'unknown'
    };
  }
};

// https://oiii.si/docs.php
// signature2 es HMAC-SHA256 de los seis campos separados por «|»; cubre también el estado y el pago.
const oiii = {
  name: 'oiii',
  configured: () => cfg.oiiiSecret !== '' && /^[\w-]+$/.test(cfg.oiiiApiKey),
  wallUrl: (userId) => `https://oiii.si/offerwall/${cfg.oiiiApiKey}/${userId}?tab=ptc`,
  // Anuncios disponibles para ese usuario. Primero los que se ven sin abrir otra ventana y, de esos, los que más pagan.
  async ads(userId, { ip, ua }) {
    if (!cfg.oiiiApiToken) return [];
    const res = await fetch(`${cfg.oiiiApiBase}/api/${cfg.oiiiApiKey}/${userId}/${encodeURIComponent(ip)}`, {
      headers: { Authorization: `Bearer ${cfg.oiiiApiToken}`, 'User-UA': ua }, signal: AbortSignal.timeout(5000)
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.data)) throw new Error(`respuesta ${res.status} ${String(body?.message || '').slice(0, 100)}`);
    return body.data.filter(a => /^https:\/\/oiii\.si\//.test(a?.url))
      .map(a => ({ url: a.url, title: String(a.title || '').slice(0, 80), seconds: Number(a.duration) || 0, inside: /^iframe$/i.test(a.ad_type), reward: Number(a.reward) || 0 }))
      .sort((a, b) => b.inside - a.inside || b.reward - a.reward)
      .slice(0, 8).map(({ reward, ...a }) => a);
  },
  read(src) {
    const q = pick(src, ['subId', 'transId', 'reward', 'payout', 'status', 'debug', 'offer_name', 'signature2']);
    return {
      signed: same(q.signature2, crypto.createHmac('sha256', cfg.oiiiSecret).update([q.subId, q.transId, q.reward, q.payout, q.status, q.debug].join('|')).digest()),
      test: q.debug === '1',
      userId: q.subId, transactionId: q.transId, offer: q.offer_name,
      reward: number(q.reward), revenue: number(q.payout),
      status: { 1: 'done', 2: 'reversed' }[q.status] || 'unknown'
    };
  }
};

// https://documentation.lootably.com/docs/postbacks
const USER_MARK = /(?:\{|%7B)(?:USER_ID|user_id|userID|userId)(?:\}|%7D)|USER_ID/;
const lootably = {
  name: 'Lootably',
  configured: () => cfg.lootablySecret !== '' && /^https:\/\//.test(cfg.lootablyWallUrl) && USER_MARK.test(cfg.lootablyWallUrl),
  wallUrl: (userId) => cfg.lootablyWallUrl.replace(USER_MARK, String(userId)),
  read(src) {
    const q = pick(src, ['userID', 'transactionID', 'ip', 'revenue', 'currencyReward', 'status', 'offerName', 'hash']);
    return {
      signed: same(q.hash, crypto.createHash('sha256').update(`${q.userID}${q.ip}${q.revenue}${q.currencyReward}${cfg.lootablySecret}`).digest()),
      userId: q.userID, transactionId: q.transactionID, offer: q.offerName,
      reward: number(q.currencyReward), revenue: number(q.revenue),
      status: { 1: 'done', 0: 'reversed' }[q.status] || 'unknown'
    };
  }
};

const NETWORKS = { aoytasks, oiii, lootably };
const current = () => Object.values(NETWORKS).filter(n => !n.retired && n.configured());
const names = () => current().map(n => n.name).join(' y ') || null;
// Nombres de las redes en marcha, o null.
const active = async () => (await isOn('adwall_enabled') ? names() : null);
const walls = (userId) => current().map(n => ({ name: n.name, url: n.wallUrl(userId) }));

// Anuncios para abrir directamente. Si la red no los da, queda su muro.
async function directAds(userId, visitor) {
  for (const n of current().filter(x => x.ads)) {
    try {
      const ads = await n.ads(userId, visitor);
      if (ads.length) return ads;
    } catch (e) { console.warn(`[worldpuz] ${n.name}: no se pudieron pedir anuncios (${e.message})`); }
  }
  return [];
}

// Tareas confirmadas que todavía no han desbloqueado ningún premio.
async function unusedTasks(userId) {
  return Number((await db.get('SELECT COUNT(*) AS c FROM ad_tasks WHERE user_id = ? AND used_kind IS NULL', [userId])).c);
}

// Gasta una para ese premio. Devuelve false si no hay. Usar dentro de db.tx() con el usuario bloqueado.
async function useTask(userId, kind, refId) {
  const r = await db.run(`UPDATE ad_tasks SET used_kind = ?, used_ref = ?
    WHERE id = (SELECT id FROM ad_tasks WHERE user_id = ? AND used_kind IS NULL ORDER BY id LIMIT 1)`, [kind, refId, userId]);
  return r.changes > 0;
}

// Procesa un aviso y devuelve el código HTTP. 200 le dice a la red que no lo repita.
async function postback(network, src) {
  const net = NETWORKS[network];
  if (!net.configured()) return 503;
  const p = net.read(src);
  if (!p.signed) {
    console.warn(`[worldpuz] ${net.name}: aviso con firma no válida`);
    return 403;
  }
  if (p.test) return 200;
  if (!p.transactionId || p.transactionId.length > 200 || !/^\d{1,9}$/.test(p.userId) || !(p.reward >= 0 && p.reward <= 1e9) || !(p.revenue >= 0 && p.revenue <= 1e6)) return 400;
  if (p.status === 'unknown') {
    console.warn(`[worldpuz] ${net.name}: estado desconocido en la transacción ${p.transactionId}`);
    return 400;
  }
  const userId = Number(p.userId);
  const transactionId = net === lootably ? p.transactionId : `${network}:${p.transactionId}`; // no chocan entre redes
  const offer = p.offer.slice(0, 120);
  return db.tx(async () => {
    const user = await lockUser(userId);
    if (!user || user.status === 'deleted') return 404;
    if (p.status === 'reversed') return reverse(userId, transactionId, net);
    const coinsU = n2u(p.reward);
    const t = await db.run(`INSERT INTO ad_tasks (user_id, transaction_id, offer, coins, revenue_usd) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (transaction_id) DO NOTHING RETURNING id`, [userId, transactionId, offer, coinsU, p.revenue]);
    if (!t.changes) return 200; // repetido
    if (coinsU > 0) await credit(userId, 'ad_task', coinsU, { currency: 'CPZ', refType: 'ad_task', refId: t.lastInsertRowid, description: offer ? `Tarea: ${offer}` : 'Tarea completada' });
    await notify(userId, 'Tarea confirmada', `${coinsU > 0 ? `+${u2n(coinsU)} CPZ. ` : ''}Ya puedes canjear un premio.`, 'prize');
    return 200;
  });
}

// La red anula una tarea: se descuentan sus CPZ, sin dejar el saldo en negativo, y si no había
// desbloqueado nada ya no lo hará.
async function reverse(userId, transactionId, net) {
  const t = await db.get('SELECT * FROM ad_tasks WHERE transaction_id = ? AND user_id = ?', [transactionId, userId]);
  if (!t) console.warn(`[worldpuz] ${net.name}: devolución de una tarea que no está (${transactionId})`);
  if (!t || t.reversed_at) return 200;
  await db.run("UPDATE ad_tasks SET reversed_at = ?, used_kind = COALESCE(used_kind, 'reversed') WHERE id = ?", [new Date().toISOString(), t.id]);
  const w = await db.get('SELECT available_coins FROM wallets WHERE user_id = ?', [userId]);
  const take = Math.min(Number(t.coins), Number(w?.available_coins || 0));
  if (take > 0) await debit(userId, 'ad_reversal', take, { currency: 'CPZ', refType: 'ad_task', refId: t.id, description: t.offer ? `Tarea anulada: ${t.offer}` : 'Tarea anulada' });
  await notify(userId, 'Tarea anulada', `${net.name} anuló una tarea tuya.${take > 0 ? ` −${u2n(take)} CPZ.` : ''}`, 'prize');
  return 200;
}

// Lo que ve el panel: qué redes están conectadas y lo confirmado en 30 días.
async function summary() {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const s = await db.get('SELECT COUNT(*) AS c, COALESCE(SUM(revenue_usd), 0) AS usd, COALESCE(SUM(coins), 0) AS coins FROM ad_tasks WHERE created_at >= ? AND reversed_at IS NULL', [since]);
  return { network: names(), tasks: Number(s.c), revenueUsd: Number(s.usd), coins: u2n(s.coins) };
}

module.exports = { active, walls, directAds, unusedTasks, useTask, postback, summary };
