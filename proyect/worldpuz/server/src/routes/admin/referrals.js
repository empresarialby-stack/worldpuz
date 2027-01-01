const express = require('express');
const db = require('../../db');
const cfg = require('../../config');
const { u2n, badRequest } = require('../../lib/util');
const { getSetting, getNumber } = require('../../lib/settings');
const { releaseBonus } = require('../../lib/referrals');
const { audit } = require('../../lib/activity');
const { tellAfter } = require('../../lib/admin-events');

const router = express.Router();
router.use(tellAfter(() => 'referrals')); // las demás pantallas abiertas se ponen al día

router.get('/', async (req, res) => {
  const relations = await db.all(`
    SELECT re.id, re.ip_match, re.created_at, re.approved_at, re.ranked_at, re.validated_at, re.day_done_at, f.google_sub,
           (SELECT COUNT(DISTINCT day_key) FROM game_results g WHERE g.user_id = re.referee_id) AS days,
           r.username AS referrer, r.id AS referrerId,
           f.username AS referee, f.id AS refereeId, f.status AS refereeStatus,
           EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = f.id AND up.status = 'active') AS hasPlan
    FROM referrals re
    JOIN users r ON r.id = re.referrer_id
    JOIN users f ON f.id = re.referee_id
    ORDER BY re.id DESC LIMIT 200`);
  const bonuses = await db.all(`
    SELECT rb.*, r.username AS referrer, f.username AS referee
    FROM referral_bonuses rb
    JOIN users r ON r.id = rb.referrer_id
    JOIN users f ON f.id = rb.referee_id
    ORDER BY rb.id DESC LIMIT 200`);
  res.json({
    config: {
      registrationBonus: await getNumber('bonus_registration_coins'),
      registrationRelease: await getSetting('bonus_registration_release'),
      firstPlanPct: await getNumber('bonus_first_plan_pct'),
      commissionPct: await getNumber('commission_puzzle_pct'),
      approvedCoins: await getNumber('referral_approved_coins'),
      validDays: await getNumber('referral_valid_days')
    },
    relations: relations.map(r => ({
      id: r.id, referrer: r.referrer, referee: r.referee,
      hasPlan: !!r.hasplan, days: Number(r.days), missing: [cfg.googleClientId && !r.google_sub && 'google', !r.day_done_at && 'day'].filter(Boolean), approved: !!r.approved_at, ranked: !!r.ranked_at, valid: !!r.validated_at, ipMatch: !!r.ip_match, createdAt: r.created_at,
      fraudFlag: !!r.ip_match
    })),
    bonuses: bonuses.map(b => ({
      id: b.id, referrer: b.referrer, referee: b.referee, kind: b.kind,
      amount: u2n(Number(b.amount_usdt)), currency: b.currency, status: b.status, createdAt: b.created_at, creditedAt: b.credited_at
    }))
  });
});

// Liberar manualmente un bono pendiente (tras verificar condiciones).
router.post('/bonuses/:id/release', async (req, res) => {
  const b = await db.get('SELECT * FROM referral_bonuses WHERE id = ?', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Bono no encontrado' });
  if (!await releaseBonus(b, 'Bono de referido liberado por administración')) throw badRequest('El bono ya está acreditado');
  await audit(req.adminId, req.adminName, 'release_bonus', 'referral_bonus', b.id, '');
  res.json({ ok: true });
});

module.exports = router;
