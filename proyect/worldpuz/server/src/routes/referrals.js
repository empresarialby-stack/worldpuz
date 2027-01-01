const express = require('express');
const db = require('../db');
const cfg = require('../config');
const { auth } = require('../middleware');
const { u2n } = require('../lib/util');
const { getSetting, getNumber, isOn } = require('../lib/settings');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  const userId = req.userId;

  const totals = await db.get(`
    SELECT COUNT(*) AS total, COUNT(re.approved_at) AS approved, COUNT(re.ranked_at) AS ranked, COUNT(re.validated_at) AS valid,
           SUM(CASE WHEN EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = re.referee_id AND up.status = 'active') THEN 1 ELSE 0 END) AS withPlan
    FROM referrals re WHERE re.referrer_id = ?`, [userId]);

  const bonusAgg = await db.get(`
    SELECT COALESCE(SUM(CASE WHEN status = 'credited' THEN amount_usdt ELSE 0 END), 0) AS credited,
           COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_usdt ELSE 0 END), 0) AS pending
    FROM referral_bonuses WHERE referrer_id = ? AND currency = 'CPZ'`, [userId]);

  const history = await db.all(`
    SELECT rb.id, rb.kind, rb.status, rb.amount_usdt, rb.currency, rb.created_at, rb.credited_at, u.username AS refereeName
    FROM referral_bonuses rb JOIN users u ON u.id = rb.referee_id
    WHERE rb.referrer_id = ? ORDER BY rb.id DESC LIMIT 50`, [userId]);

  const guests = await db.all(`
    SELECT u.id, u.username, u.created_at, u.status, u.google_sub, re.day_done_at,
           (SELECT COUNT(*) FROM game_results r WHERE r.user_id = u.id) AS puzzles,
           (SELECT COUNT(DISTINCT day_key) FROM game_results r WHERE r.user_id = u.id) AS days, re.approved_at, re.ranked_at, re.validated_at,
           EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = u.id AND up.status = 'active') AS hasPlan
    FROM referrals re JOIN users u ON u.id = re.referee_id
    WHERE re.referrer_id = ? ORDER BY re.id DESC LIMIT 100`, [userId]);

  const user = await db.get('SELECT ref_code FROM users WHERE id = ?', [userId]);

  res.json({
    code: user.ref_code,
    stats: {
      total: Number(totals.total) || 0,
      approved: Number(totals.approved) || 0,
      ranked: Number(totals.ranked) || 0,
      valid: Number(totals.valid) || 0,
      withPlan: Number(totals.withplan) || 0,
      bonusesCredited: u2n(Number(bonusAgg.credited)),
      bonusesPending: u2n(Number(bonusAgg.pending))
    },
    config: {
      registrationBonus: await getNumber('bonus_registration_coins'),
      registrationRelease: await getSetting('bonus_registration_release'),
      firstPlanPct: await getNumber('bonus_first_plan_pct'),
      commissionPct: await getNumber('commission_puzzle_pct'),
      approvedCoins: await getNumber('referral_approved_coins'),
      validDays: await getNumber('referral_valid_days'),
      validSpins: await isOn('roulette_enabled') ? await getNumber('referral_valid_spins') : 0
    },
    history: history.map(b => ({
      id: b.id,
      kind: b.kind,
      status: b.status,
      amount: u2n(Number(b.amount_usdt)),
      currency: b.currency,
      refereeName: b.refereename,
      createdAt: b.created_at,
      creditedAt: b.credited_at
    })),
    guests: guests.map(g => ({
      id: g.id, username: g.username, joinedAt: g.created_at, status: g.status,
      puzzles: Number(g.puzzles), days: Number(g.days), missing: [cfg.googleClientId && !g.google_sub && 'google', !g.day_done_at && 'day'].filter(Boolean), approved: !!g.approved_at, ranked: !!g.ranked_at, valid: !!g.validated_at, hasPlan: !!g.hasplan
    }))
  });
});

module.exports = router;
