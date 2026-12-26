const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { u2n } = require('../lib/util');
const { getSetting } = require('../lib/settings');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  const userId = req.userId;

  const totals = await db.get(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN EXISTS (SELECT 1 FROM game_results r WHERE r.user_id = re.referee_id) THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = re.referee_id AND up.status = 'active') THEN 1 ELSE 0 END) AS withPlan
    FROM referrals re WHERE re.referrer_id = ?`, [userId]);

  const bonusAgg = await db.get(`
    SELECT COALESCE(SUM(CASE WHEN status = 'credited' THEN amount_usdt ELSE 0 END), 0) AS credited,
           COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_usdt ELSE 0 END), 0) AS pending
    FROM referral_bonuses WHERE referrer_id = ?`, [userId]);

  const history = await db.all(`
    SELECT rb.id, rb.kind, rb.status, rb.amount_usdt, rb.created_at, rb.credited_at, u.username AS refereeName
    FROM referral_bonuses rb JOIN users u ON u.id = rb.referee_id
    WHERE rb.referrer_id = ? ORDER BY rb.id DESC LIMIT 50`, [userId]);

  const guests = await db.all(`
    SELECT u.id, u.username, u.created_at, u.status,
           (SELECT COUNT(*) FROM game_results r WHERE r.user_id = u.id) AS puzzles,
           EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = u.id AND up.status = 'active') AS hasPlan
    FROM referrals re JOIN users u ON u.id = re.referee_id
    WHERE re.referrer_id = ? ORDER BY re.id DESC LIMIT 100`, [userId]);

  const user = await db.get('SELECT ref_code FROM users WHERE id = ?', [userId]);
  const siteUrl = await getSetting('site_url', 'https://worldpuz.com');

  res.json({
    code: user.ref_code,
    link: `${siteUrl}/register?ref=${user.ref_code}`,
    stats: {
      total: Number(totals.total) || 0,
      active: Number(totals.active) || 0,
      withPlan: Number(totals.withPlan) || 0,
      bonusesCredited: u2n(Number(bonusAgg.credited)),
      bonusesPending: u2n(Number(bonusAgg.pending))
    },
    config: {
      registrationBonus: Number(await getSetting('bonus_registration_usdt', '0')),
      registrationRelease: await getSetting('bonus_registration_release', 'on_first_plan'),
      firstPlanPct: Number(await getSetting('bonus_first_plan_pct', '0')),
      commissionPct: Number(await getSetting('commission_puzzle_pct', '0'))
    },
    history: history.map(b => ({
      id: b.id,
      kind: b.kind,
      status: b.status,
      amount: u2n(Number(b.amount_usdt)),
      refereeName: b.refereename,
      createdAt: b.created_at,
      creditedAt: b.credited_at
    })),
    guests: guests.map(g => ({
      id: g.id, username: g.username, joinedAt: g.created_at, status: g.status,
      puzzles: Number(g.puzzles), hasPlan: !!g.hasplan
    }))
  });
});

module.exports = router;
