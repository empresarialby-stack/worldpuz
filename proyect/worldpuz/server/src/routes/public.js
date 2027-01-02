const express = require('express');
const db = require('../db');
const { u2n } = require('../lib/util');
const { getSetting, getNumber, isOn, googleRules, getCoin } = require('../lib/settings');
const { rankings } = require('../lib/ranking');
const multer = require('multer');
const adwall = require('../lib/adwall');
const telegram = require('../lib/telegram');
const { hasPayments, payments } = require('../lib/payments');
const { codeNeeded } = require('../lib/codes');
const { PUBLIC_KINDS } = require('../lib/activity');

const router = express.Router();

// Configuración pública mínima para la interfaz.
router.get('/config', async (req, res) => {
  res.json({
    coin: await getCoin(),
    freePuzzles: await getNumber('free_daily_puzzles'),
    freeReward: await getNumber('free_puzzle_reward_coins'),
    rouletteEnabled: await isOn('roulette_enabled'),
    streak: { enabled: await isOn('streak_enabled'), step: await getNumber('streak_step_coins') },
    groups: { telegram: await getSetting('telegram_url'), whatsapp: await getSetting('whatsapp_url') },
    ads: { puzzleForPlans: await isOn('puzzle_ad_for_plans'), wall: await adwall.active() },
    referral: {
      registrationBonus: await getNumber('bonus_registration_coins'),
      registrationRelease: await getSetting('bonus_registration_release'),
      firstPlanPct: await getNumber('bonus_first_plan_pct'),
      commissionPct: await getNumber('commission_puzzle_pct'),
      approvedCoins: await getNumber('referral_approved_coins'),
      validDays: await getNumber('referral_valid_days'),
      validSpins: await isOn('roulette_enabled') ? await getNumber('referral_valid_spins') : 0
    },
    google: await googleRules(),
    telegram: telegram.info(),
    payments: await hasPayments(),
    emailCode: await codeNeeded(),
    oneAccountPerDevice: await isOn('one_account_per_device'),
    minDeposit: await getNumber('min_deposit_usdt'),
    minWithdrawal: await getNumber('min_withdrawal_usdt'),
    withdrawalFeePct: await getNumber('withdrawal_fee_pct'),
    supportEmail: await getSetting('support_email'),
    legal: { name: await getSetting('legal_name'), email: await getSetting('legal_email') || await getSetting('support_email') }
  });
});

// Aviso de Lootably cuando un usuario completa una tarea. Espera un «1» si todo fue bien.
router.get('/lootably/postback', async (req, res) => {
  const status = await adwall.postback('lootably', req.query);
  res.status(status).type('text/plain').send(status === 200 ? '1' : '0');
});

// Lo mismo con AoyTasks y oiii, ya retiradas, que mandan un formulario y esperan exactamente «ok».
router.all('/:network(aoytasks|oiii)/postback', express.urlencoded({ extended: false, limit: '20kb' }), multer({ limits: { fieldSize: 20000, fields: 40 } }).none(), async (req, res) => {
  const status = await adwall.postback(req.params.network, { ...req.query, ...req.body });
  res.status(status).type('text/plain').send(status === 200 ? 'ok' : 'error');
});

// Banner de Inicio: registros, puzzles completados con plan, tareas y premios de la ruleta.
router.get('/activity', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 50);
  const rows = await db.all(`SELECT id, kind, username, message, amount_usdt, currency, created_at FROM activity_log
    WHERE kind IN (${PUBLIC_KINDS.map(() => '?').join(',')}) ORDER BY id DESC LIMIT ?`, [...PUBLIC_KINDS, limit]);
  res.json(rows.map(r => ({
    id: r.id, kind: r.kind, username: r.username, message: r.message, currency: r.currency,
    amount: r.amount_usdt != null ? u2n(r.amount_usdt) : null, createdAt: r.created_at
  })));
});

router.get('/payments', async (req, res) => res.json(await payments()));

router.get('/rankings', async (req, res) => res.json(await rankings()));
// Lo pide la web anterior en pestañas que siguen abiertas; sin él no cargarían.
router.get('/ranking', (req, res) => res.json([]));

// Comunidad: noticias, anuncios y comunicados oficiales.
router.get('/announcements', async (req, res) => {
  const rows = await db.all('SELECT * FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 50');
  res.json(rows.map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, createdAt: a.created_at })));
});

// Fotos de perfil. La dirección cambia con cada foto, así que el navegador puede guardarla.
router.get('/photos/:id', async (req, res) => {
  const p = await db.get("SELECT f.mime, f.data FROM user_photos f JOIN users u ON u.id = f.user_id WHERE f.user_id = ? AND u.status <> 'deleted'", [Number(req.params.id) || 0]);
  if (!p) return res.status(404).json({ error: 'Sin foto' });
  res.set({ 'Content-Type': p.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' }).send(p.data);
});

module.exports = router;
