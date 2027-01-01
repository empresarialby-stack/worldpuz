const db = require('../db');
const cfg = require('../config');
const { n2u, u2n } = require('./util');
const { getSetting, getNumber, isOn } = require('./settings');
const { credit } = require('./ledger');
const { notify } = require('./activity');

// Referidos: el invitado queda ligado para siempre a quien lo invitó.
// Los bonos se pagan en CoinsPuzz cuando se cumple su condición.

async function onRegister(refereeId, referrerId, ipMatch) {
  await db.run('INSERT INTO referrals (referrer_id, referee_id, ip_match) VALUES (?, ?, ?)', [referrerId, refereeId, ipMatch ? 1 : 0]);
  const amountU = n2u(await getNumber('bonus_registration_coins'));
  if (amountU <= 0) return;
  if (await getSetting('bonus_registration_release') === 'immediate') {
    await creditBonus(referrerId, refereeId, 'registration', amountU, 'Bono por nuevo invitado');
  } else {
    await db.run("INSERT INTO referral_bonuses (referrer_id, referee_id, kind, amount_usdt, status, currency) VALUES (?, ?, 'registration', ?, 'pending', 'CPZ')",
      [referrerId, refereeId, amountU]);
  }
}

async function activeReferrer(refereeId) {
  return db.get(`SELECT u.id FROM referrals re JOIN users u ON u.id = re.referrer_id
                 WHERE re.referee_id = ? AND u.status = 'active'`, [refereeId]);
}

async function onFirstPlan(refereeId, plan) {
  const referrer = await activeReferrer(refereeId);
  if (!referrer) return;

  const pending = await db.get(`SELECT * FROM referral_bonuses
    WHERE referrer_id = ? AND referee_id = ? AND kind = 'registration' AND status = 'pending'`, [referrer.id, refereeId]);
  if (pending) await releaseBonus(pending, 'Bono por invitado con su primer plan');

  const pct = await getNumber('bonus_first_plan_pct');
  const amountU = Math.round(Number(plan.price_usdt) * pct / 100 / await getNumber('coin_value_usdt'));
  if (amountU > 0) await creditBonus(referrer.id, refereeId, 'first_plan', amountU, `Bono por primer plan (nivel ${plan.level})`);
}

async function onPuzzleReward(refereeId, totalU) {
  const referrer = await activeReferrer(refereeId);
  if (!referrer) return;
  const amountU = Math.round(totalU * await getNumber('commission_puzzle_pct') / 100);
  if (amountU > 0) await creditBonus(referrer.id, refereeId, 'commission', amountU, 'Comisión por puzzle de un invitado');
}

const findReferral = (refereeId) => db.get(`SELECT re.*, f.username, f.google_sub FROM referrals re
  JOIN users f ON f.id = re.referee_id JOIN users r ON r.id = re.referrer_id
  WHERE re.referee_id = ? AND r.status = 'active'`, [refereeId]);

// Marca un avance la primera vez que ocurre.
const reach = async (ref, step) => !ref[step] &&
  (await db.run(`UPDATE referrals SET ${step} = ? WHERE id = ? AND ${step} IS NULL`, [new Date().toISOString(), ref.id])).changes > 0;

// Un invitado es válido cuando completó todos sus puzzles de un día y su cuenta está verificada con
// Google, en cualquier orden. Entonces suma en el ranking y cobra quien lo invitó, una sola vez.
// Sin Google configurado en el servidor no se puede exigir.
async function checkGuest(refereeId) {
  await db.tx(async () => {
    const ref = await findReferral(refereeId);
    if (!ref?.day_done_at || (cfg.googleClientId && !ref.google_sub)) return;
    await reach(ref, 'ranked_at');
    if (!await reach(ref, 'approved_at')) return;
    const amountU = n2u(await getNumber('referral_approved_coins'));
    if (amountU > 0) await creditBonus(ref.referrer_id, refereeId, 'valid_guest', amountU, 'Invitado válido');
  });
}

// Después de cada puzzle del día. `dayDone`: era el último de hoy. Usar dentro de db.tx().
async function onPuzzleDay(refereeId, dayDone) {
  const ref = await findReferral(refereeId);
  if (!ref) return;
  if (dayDone) await reach(ref, 'day_done_at');
  await checkGuest(refereeId);

  // Puzzles en varios días distintos: giros de ruleta para quien lo invitó.
  // Con la ruleta cerrada el giro espera: lo gana con el primer puzzle que resuelva al reabrirla.
  if (!await isOn('roulette_enabled')) return;
  const { c } = await db.get('SELECT COUNT(DISTINCT day_key) AS c FROM game_results WHERE user_id = ?', [refereeId]);
  if (Number(c) < await getNumber('referral_valid_days') || !await reach(ref, 'validated_at')) return;
  const spins = Math.floor(await getNumber('referral_valid_spins'));
  if (spins <= 0) return;
  await db.run('UPDATE users SET bonus_spins = bonus_spins + ? WHERE id = ?', [spins, ref.referrer_id]);
  await notify(ref.referrer_id, spins === 1 ? 'Ganaste un giro gratis' : `Ganaste ${spins} giros gratis`, `${ref.username} ya jugó los días necesarios. Úsalo en la ruleta cuando quieras.`, 'spin');
}

// Paga un bono pendiente una sola vez. Los anteriores a CoinsPuzz siguen en USDT.
async function releaseBonus(bonus, description) {
  return db.tx(async () => {
    const done = await db.run("UPDATE referral_bonuses SET status = 'credited', credited_at = ? WHERE id = ? AND status = 'pending'",
      [new Date().toISOString(), bonus.id]);
    if (!done.changes) return false;
    await pay(bonus.referrer_id, bonus.id, Number(bonus.amount_usdt), bonus.currency, description);
    return true;
  });
}

async function creditBonus(referrerId, refereeId, kind, amountU, description) {
  const r = await db.run(`INSERT INTO referral_bonuses (referrer_id, referee_id, kind, amount_usdt, status, credited_at, currency)
                          VALUES (?, ?, ?, ?, 'credited', ?, 'CPZ') RETURNING id`,
    [referrerId, refereeId, kind, amountU, new Date().toISOString()]);
  await pay(referrerId, r.lastInsertRowid, amountU, 'CPZ', description);
}

async function pay(userId, bonusId, amountU, currency, description) {
  await credit(userId, 'referral_bonus', amountU, { currency, refType: 'referral_bonus', refId: bonusId, description });
  await notify(userId, 'Bonificación recibida', `${description}: +${u2n(amountU).toFixed(amountU % 100 ? 4 : 2)} ${currency}`, 'prize');
}

module.exports = { onRegister, onFirstPlan, onPuzzleReward, onPuzzleDay, checkGuest, releaseBonus };
