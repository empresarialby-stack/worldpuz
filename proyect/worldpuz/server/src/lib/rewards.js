const crypto = require('crypto');
const db = require('../db');
const { u2n, dayKey, token: mkToken, badRequest } = require('./util');
const { getNumber, isOn } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { activePlan } = require('./plans');
const { logActivity } = require('./activity');
const { payPuzzle, afterPayout } = require('./game');

// Premios pendientes de canjear y anuncios.
// El anuncio es simulado: el servidor solo comprueba que pasó el tiempo mínimo.
// Para usar una red real basta con cambiar la comprobación de claim() por la
// confirmación que envíe esa red.
const KINDS = ['puzzle', 'spin'];

const FIND = {
  puzzle: `SELECT r.id, r.reward_coins AS coins, p.name AS label, r.completed_at AS created_at
           FROM game_results r JOIN puzzles p ON p.id = r.puzzle_id
           WHERE r.user_id = ? AND r.claim_status = 'pending'`,
  spin: `SELECT id, coins, label, created_at FROM roulette_spins WHERE user_id = ? AND status = 'pending'`
};

async function needsAd(kind, userId) {
  const plan = await activePlan(userId);
  if (!plan) return true;
  return kind === 'spin' && await isOn('roulette_ad_for_plans');
}

async function listPending(userId) {
  const out = [];
  for (const kind of KINDS) {
    const rows = await db.all(`${FIND[kind]} ORDER BY id DESC LIMIT 20`, [userId]);
    const ad = rows.length > 0 && await needsAd(kind, userId);
    for (const r of rows) out.push({ kind, refId: r.id, label: r.label, coins: u2n(r.coins), needsAd: ad, createdAt: r.created_at });
  }
  return out;
}

async function findPending(kind, userId, refId) {
  if (!KINDS.includes(kind)) throw badRequest('Tipo de premio no válido');
  const idCol = kind === 'puzzle' ? 'r.id' : 'id';
  const row = await db.get(`${FIND[kind]} AND ${idCol} = ?`, [userId, Number(refId) || 0]);
  if (!row) throw badRequest('Este premio ya se canjeó o no existe', 'NOT_PENDING');
  return row;
}

async function startAd(userId, kind, refId) {
  const row = await findPending(kind, userId, refId);
  const token = mkToken(16);
  const ad = await db.run('INSERT INTO ad_views (user_id, kind, ref_id, token, started_ms) VALUES (?, ?, ?, ?, ?) RETURNING id',
    [userId, kind, row.id, token, Date.now()]);
  return { adId: ad.lastInsertRowid, token, seconds: await getNumber('ad_seconds') };
}

async function claim(userId, { kind, refId, adId, token }) {
  const { row, user } = await db.tx(async () => {
    const user = await lockUser(userId);
    const row = await findPending(kind, userId, refId);
    if (await needsAd(kind, userId)) {
      const ad = await db.get('SELECT * FROM ad_views WHERE id = ? AND user_id = ? AND kind = ? AND ref_id = ? AND token = ? AND completed_at IS NULL',
        [Number(adId) || 0, userId, kind, row.id, String(token || '')]);
      if (!ad) throw badRequest('Mira el anuncio para canjear el premio', 'AD_REQUIRED');
      if (Date.now() - ad.started_ms < await getNumber('ad_seconds') * 1000) throw badRequest('El anuncio todavía no ha terminado', 'AD_NOT_FINISHED');
      await db.run('UPDATE ad_views SET completed_at = ? WHERE id = ?', [new Date().toISOString(), ad.id]);
    }
    if (kind === 'puzzle') {
      await db.run("UPDATE game_results SET claim_status = 'claimed' WHERE id = ?", [row.id]);
      await payPuzzle(userId, row.id, row.label, Number(row.coins));
    } else {
      await db.run("UPDATE roulette_spins SET status = 'claimed', claimed_at = ? WHERE id = ?", [new Date().toISOString(), row.id]);
      await credit(userId, 'roulette', Number(row.coins), { currency: 'CPZ', refType: 'spin', refId: row.id, description: `Ruleta: ${row.label}` });
    }
    return { row, user };
  });
  if (kind === 'spin') await logActivity('roulette', user, 'ganó en la ruleta', Number(row.coins));
  await afterPayout(userId, 'Premio canjeado', `+${u2n(row.coins).toFixed(2)} CPZ`);
  return { coins: u2n(row.coins) };
}

// ---- Ruleta ----
const activePrizes = () => db.all('SELECT * FROM roulette_prizes WHERE active = 1 AND weight > 0 ORDER BY id');

async function spinsState(userId) {
  const plan = await activePlan(userId);
  const key = dayKey(await getNumber('daily_reset_hour_utc'));
  const used = await db.get('SELECT COUNT(*) AS c FROM roulette_spins WHERE user_id = ? AND day_key = ? AND bonus = 0', [userId, key]);
  const total = await getNumber(plan ? 'roulette_plan_spins' : 'roulette_free_spins');
  const { bonus_spins: bonus } = await db.get('SELECT bonus_spins FROM users WHERE id = ?', [userId]);
  const daily = Math.max(0, total - Number(used.c));
  return { key, total, daily, bonus, left: daily + bonus };
}

async function rouletteInfo(userId) {
  const prizes = await activePrizes();
  const weight = prizes.reduce((s, p) => s + p.weight, 0);
  const { total, daily, bonus, left } = await spinsState(userId);
  return {
    enabled: await isOn('roulette_enabled') && prizes.length >= 2,
    prizes: prizes.map(p => ({ id: p.id, label: p.label, coins: u2n(p.coins), chance: p.weight / weight * 100 })),
    spinsTotal: total, dailyLeft: daily, bonusSpins: bonus, spinsLeft: left, needsAd: await needsAd('spin', userId)
  };
}

async function spin(userId) {
  return db.tx(async () => {
    await lockUser(userId);
    const prizes = await activePrizes();
    if (!await isOn('roulette_enabled') || prizes.length < 2) throw badRequest('La ruleta no está disponible ahora', 'ROULETTE_OFF');
    const state = await spinsState(userId);
    if (state.left <= 0) throw badRequest('Ya usaste tus tiradas de hoy', 'NO_SPINS');

    const useBonus = state.daily <= 0; // primero se gastan las del día
    if (useBonus) await db.run('UPDATE users SET bonus_spins = bonus_spins - 1 WHERE id = ?', [userId]);
    let n = crypto.randomInt(prizes.reduce((s, p) => s + p.weight, 0));
    const prize = prizes.find(p => (n -= p.weight) < 0);
    const status = Number(prize.coins) > 0 ? 'pending' : 'claimed';
    const r = await db.run('INSERT INTO roulette_spins (user_id, prize_id, label, coins, status, day_key, bonus) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
      [userId, prize.id, prize.label, prize.coins, status, state.key, useBonus ? 1 : 0]);
    return {
      spinId: r.lastInsertRowid, prizeId: prize.id, label: prize.label, coins: u2n(prize.coins),
      needsAd: status === 'pending' && await needsAd('spin', userId), spinsLeft: state.left - 1,
      dailyLeft: useBonus ? 0 : state.daily - 1, bonusSpins: useBonus ? state.bonus - 1 : state.bonus
    };
  });
}

module.exports = { listPending, startAd, claim, rouletteInfo, spin };
