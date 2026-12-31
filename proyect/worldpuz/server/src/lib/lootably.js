const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { n2u, u2n } = require('./util');
const { isOn } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { notify } = require('./activity');

// Anuncios y tareas de Lootably. El usuario abre su muro en otra pestaña y es Lootably, de servidor
// a servidor, quien confirma cada tarea (postback). Cada una paga lo que Lootably le enseñó al
// usuario y además desbloquea un premio de puzzle o de ruleta.
// https://documentation.lootably.com/docs/postbacks
const USER_MARK = /(?:\{|%7B)(?:USER_ID|user_id|userID|userId)(?:\}|%7D)|USER_ID/;

const configured = () => cfg.lootablySecret !== '' && /^https:\/\//.test(cfg.lootablyWallUrl) && USER_MARK.test(cfg.lootablyWallUrl);
const active = async () => configured() && await isOn('lootably_enabled');
const wallUrl = (userId) => cfg.lootablyWallUrl.replace(USER_MARK, String(userId));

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

// La firma cubre estos cuatro datos tal como llegan, sin redondear ni cambiar su formato.
function signed({ userID, ip, revenue, currencyReward, hash }) {
  const good = crypto.createHash('sha256').update(`${userID}${ip}${revenue}${currencyReward}${cfg.lootablySecret}`).digest();
  const given = Buffer.from(String(hash || ''), 'hex');
  return given.length === good.length && crypto.timingSafeEqual(given, good);
}

// Procesa un aviso y devuelve el código HTTP. 200 le dice a Lootably que no lo repita.
async function postback(query) {
  if (!configured()) return 503;
  const q = Object.fromEntries(['userID', 'transactionID', 'ip', 'revenue', 'currencyReward', 'status', 'offerName', 'hash']
    .map(k => [k, typeof query[k] === 'string' ? query[k] : '']));
  if (!signed(q)) return 403;
  const [reward, revenue] = [q.currencyReward, q.revenue].map(v => (v.trim() === '' ? NaN : Number(v)));
  if (!q.transactionID || q.transactionID.length > 200 || !/^\d{1,9}$/.test(q.userID) || !(reward >= 0 && reward <= 1e9) || !(revenue >= 0 && revenue <= 1e6)) return 400;
  if (q.status !== '1') { // devolución: Lootably aún no las envía. Queda en los registros para revisarla a mano.
    console.warn(`[worldpuz] Lootably: estado ${q.status.slice(0, 20)} en la transacción ${q.transactionID}`);
    return 200;
  }
  const userId = Number(q.userID);
  const offer = q.offerName.slice(0, 120);
  return db.tx(async () => {
    const user = await lockUser(userId);
    if (!user || user.status === 'deleted') return 404;
    const coinsU = n2u(reward);
    const t = await db.run(`INSERT INTO ad_tasks (user_id, transaction_id, offer, coins, revenue_usd) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (transaction_id) DO NOTHING RETURNING id`, [userId, q.transactionID, offer, coinsU, revenue]);
    if (!t.changes) return 200; // repetido
    if (coinsU > 0) await credit(userId, 'ad_task', coinsU, { currency: 'CPZ', refType: 'ad_task', refId: t.lastInsertRowid, description: offer ? `Tarea: ${offer}` : 'Tarea completada' });
    await notify(userId, 'Tarea confirmada', `${coinsU > 0 ? `+${u2n(coinsU).toFixed(2)} CPZ. ` : ''}Ya puedes canjear un premio.`, 'prize');
    return 200;
  });
}

// Lo que ve el panel: si está conectado y lo confirmado en 30 días.
async function summary() {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const s = await db.get('SELECT COUNT(*) AS c, COALESCE(SUM(revenue_usd), 0) AS usd, COALESCE(SUM(coins), 0) AS coins FROM ad_tasks WHERE created_at >= ?', [since]);
  return { configured: configured(), tasks: Number(s.c), revenueUsd: Number(s.usd), coins: u2n(s.coins) };
}

module.exports = { active, configured, wallUrl, unusedTasks, useTask, postback, summary };
