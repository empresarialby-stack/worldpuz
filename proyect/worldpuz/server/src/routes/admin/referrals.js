const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { u2n, badRequest } = require('../../lib/util');
const { getSetting, setSetting } = require('../../lib/settings');
const { credit } = require('../../lib/ledger');
const { notify, audit } = require('../../lib/activity');

const router = express.Router();
router.use(adminAuth);
const NOW = () => new Date().toISOString();

router.get('/', async (req, res) => {
  const relations = await db.all(`
    SELECT re.id, re.ip_match, re.created_at,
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
      bonusRegistration: Number(await getSetting('bonus_registration_usdt', '0')),
      bonusRegistrationRelease: await getSetting('bonus_registration_release', 'on_first_plan'),
      bonusFirstPlanPct: Number(await getSetting('bonus_first_plan_pct', '0')),
      commissionPuzzlePct: Number(await getSetting('commission_puzzle_pct', '0'))
    },
    relations: relations.map(r => ({
      id: r.id, referrer: r.referrer, referee: r.referee,
      hasPlan: !!r.hasplan, ipMatch: !!r.ip_match, createdAt: r.created_at,
      fraudFlag: !!r.ip_match
    })),
    bonuses: bonuses.map(b => ({
      id: b.id, referrer: b.referrer, referee: b.referee, kind: b.kind,
      amount: u2n(Number(b.amount_usdt)), status: b.status, createdAt: b.created_at, creditedAt: b.credited_at
    }))
  });
});

// Liberar manualmente un bono pendiente (tras verificar condiciones).
router.post('/bonuses/:id/release', async (req, res) => {
  const b = await db.get('SELECT * FROM referral_bonuses WHERE id = ?', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Bono no encontrado' });
  if (b.status !== 'pending') throw badRequest('El bono ya está acreditado');
  await db.tx(async () => {
    await db.run("UPDATE referral_bonuses SET status = 'credited', credited_at = ? WHERE id = ?", [NOW(), b.id]);
    await credit(b.referrer_id, 'referral_bonus', Number(b.amount_usdt), { refType: 'referral_bonus', refId: b.id, description: 'Bono de referido liberado por administración' });
  });
  await notify(b.referrer_id, 'Bonificación liberada', `+${u2n(Number(b.amount_usdt)).toFixed(2)} USDT`);
  await audit(req.adminId, req.adminName, 'release_bonus', 'referral_bonus', b.id, '');
  res.json({ ok: true });
});

module.exports = router;
