const db = require('../db');
const { n2u, u2n } = require('./util');
const { getSetting } = require('./settings');
const { credit } = require('./ledger');
const { notify } = require('./activity');

// Sistema de referidos y bonificaciones.
// Las bonificaciones se acreditan SOLO cuando se cumplen las condiciones configuradas.

async function onRegister(refereeId, referrerId, ipMatch) {
  await db.run('INSERT INTO referrals (referrer_id, referee_id, ip_match) VALUES (?, ?, ?)', [referrerId, refereeId, ipMatch ? 1 : 0]);

  const amountU = n2u(await getSetting('bonus_registration_usdt', '0'));
  if (amountU > 0) {
    const release = await getSetting('bonus_registration_release', 'on_first_plan');
    if (release === 'immediate') {
      await creditBonus(referrerId, refereeId, 'registration', amountU, 'Bono por registro válido');
    } else {
      await db.run('INSERT INTO referral_bonuses (referrer_id, referee_id, kind, amount_usdt, status) VALUES (?, ?, ?, ?, ?)',
        [referrerId, refereeId, 'registration', amountU, 'pending']);
    }
  }
}

async function onFirstPlan(refereeId, plan) {
  const referrer = await db.get('SELECT referrer_id FROM referrals WHERE referee_id = ?', [refereeId]);
  if (!referrer) return;
  const referrerId = referrer.referrer_id;
  const referrerUser = await db.get("SELECT id, username, status FROM users WHERE id = ?", [referrerId]);
  if (!referrerUser || referrerUser.status !== 'active') return;

  // Liberar el bono de registro pendiente (registro válido = compró su primer plan).
  const pending = await db.get("SELECT id, amount_usdt FROM referral_bonuses WHERE referrer_id = ? AND referee_id = ? AND kind = 'registration' AND status = 'pending'",
    [referrerId, refereeId]);
  if (pending) {
    await creditBonus(referrerId, refereeId, 'registration', Number(pending.amount_usdt), 'Bono por registro válido (liberado)');
  }

  // Bono por primera adquisición de un plan: porcentaje sobre el precio.
  const pct = Number(await getSetting('bonus_first_plan_pct', '0'));
  const firstPlanAlready = await db.get("SELECT id FROM referral_bonuses WHERE referrer_id = ? AND referee_id = ? AND kind = 'first_plan'", [referrerId, refereeId]);
  if (pct > 0 && !firstPlanAlready) {
    const amountU = Math.round(Number(plan.price_usdt) * pct / 100);
    if (amountU > 0) await creditBonus(referrerId, refereeId, 'first_plan', amountU, `Bono por primer plan (nivel ${plan.level})`);
  }
}

async function onPuzzleReward(refereeId, totalU) {
  const referrer = await db.get('SELECT referrer_id FROM referrals WHERE referee_id = ?', [refereeId]);
  if (!referrer) return;
  const referrerUser = await db.get("SELECT id, status FROM users WHERE id = ?", [referrer.referrer_id]);
  if (!referrerUser || referrerUser.status !== 'active') return;
  const pct = Number(await getSetting('commission_puzzle_pct', '0'));
  if (pct <= 0) return;
  const amountU = Math.round(totalU * pct / 100);
  if (amountU > 0) {
    await creditBonus(referrer.referrer_id, refereeId, 'commission', amountU, 'Comisión por actividad de referido');
  }
}

async function creditBonus(referrerId, refereeId, kind, amountU, description) {
  await db.run("INSERT INTO referral_bonuses (referrer_id, referee_id, kind, amount_usdt, status, credited_at) VALUES (?, ?, ?, ?, 'credited', ?)",
    [referrerId, refereeId, kind, amountU, new Date().toISOString()]);
  await credit(referrerId, 'referral_bonus', amountU, {
    refType: 'referral_bonus',
    refId: refereeId,
    description
  });
  await notify(referrerId, 'Bonificación recibida', `${description}: +${u2n(amountU).toFixed(2)} USDT`);
}

module.exports = { onRegister, onFirstPlan, onPuzzleReward };
