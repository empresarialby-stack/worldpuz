const express = require('express');
const db = require('../db');
const { u2n } = require('../lib/util');
const { computeRanking } = require('../lib/ranking');

const router = express.Router();

// Configuración pública mínima para la interfaz.
router.get('/config', async (req, res) => {
  const { getSetting } = require('../lib/settings');
  res.json({
    minDeposit: Number(await getSetting('min_deposit_usdt', '5')),
    minWithdrawal: Number(await getSetting('min_withdrawal_usdt', '10')),
    withdrawalFeePct: Number(await getSetting('withdrawal_fee_pct', '2')),
    withdrawalGoalNote: await getSetting('withdrawal_goal_note', 'TRC-20'),
    supportEmail: await getSetting('support_email', ''),
    siteUrl: await getSetting('site_url', '')
  });
});

// Actividad real de la comunidad (últimos movimientos registrados).
router.get('/activity', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 25, 50);
  const rows = await db.all('SELECT id, kind, username, message, amount_usdt, created_at FROM activity_log ORDER BY id DESC LIMIT ?', [limit]);
  res.json(rows.map(r => ({
    id: r.id,
    kind: r.kind,
    username: r.username,
    message: r.message,
    amount: r.amount_usdt != null ? u2n(Number(r.amount_usdt)) : null,
    createdAt: r.created_at
  })));
});

// Ranking público (top 10).
router.get('/ranking', async (req, res) => {
  res.json(await computeRanking(10));
});

// Comunidad: noticias, anuncios y comunicados oficiales.
router.get('/announcements', async (req, res) => {
  const rows = await db.all('SELECT * FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 50');
  res.json(rows.map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, createdAt: a.created_at })));
});

module.exports = router;
