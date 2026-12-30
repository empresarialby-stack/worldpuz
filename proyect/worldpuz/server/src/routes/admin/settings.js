const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { getSettings, setSetting, DEFAULTS, NUMERIC } = require('../../lib/settings');
const { badRequest } = require('../../lib/util');
const { audit, notifyAll } = require('../../lib/activity');
const { networkError, depositOptions } = require('../../lib/deposits');

const router = express.Router();
router.use(adminAuth);

const LISTS = ['deposit_networks', 'withdraw_networks', 'payment_methods'];

router.get('/', async (req, res) => {
  res.json(await getSettings());
});

router.put('/', async (req, res) => {
  const current = await getSettings();
  const changes = {};
  // Primero se valida todo y después se guarda: nunca queda a medias.
  for (const [key, raw] of Object.entries(req.body || {})) {
    if (!(key in DEFAULTS)) continue;
    const value = String(raw).trim();
    if (value === current[key]) continue;
    if (LISTS.includes(key)) {
      let parsed = null;
      try { parsed = JSON.parse(value); } catch { /* se rechaza abajo */ }
      if (!Array.isArray(parsed)) throw badRequest(`${key} debe ser una lista`);
    }
    if (NUMERIC[key]) {
      const [min, max] = NUMERIC[key];
      const n = Number(value);
      if (value === '' || !Number.isFinite(n) || n < min || n > max) throw badRequest(`Valor no válido en ${key}: usa un número entre ${min} y ${max}`);
    }
    changes[key] = value;
  }
  if (changes.deposit_networks) {
    const list = JSON.parse(changes.deposit_networks).map(n => ({ ...n, address: String(n?.address || '').trim() }));
    const problem = list.map(networkError).find(Boolean);
    if (problem) throw badRequest(problem, 'BAD_ADDRESS');
    if (new Set(list.map(n => n.key)).size !== list.length) throw badRequest('Hay dos redes con la misma clave');
    changes.deposit_networks = JSON.stringify(list);
  }
  const next = { ...current, ...changes };
  if ('deposits_enabled' in changes && !['0', '1'].includes(next.deposits_enabled)) throw badRequest('Valor no válido en deposits_enabled');
  if (next.deposits_enabled === '1' && ['deposits_enabled', 'deposit_networks', 'payment_methods'].some(k => k in changes)) {
    const { networks, paymentMethods } = depositOptions(next);
    if (!networks.length && !paymentMethods.length) throw badRequest('Escribe al menos una dirección para tener los depósitos abiertos', 'NO_DEPOSIT_OPTION');
  }
  if (Object.keys(changes).length === 0) return res.json(current);
  await db.tx(async () => {
    for (const [key, value] of Object.entries(changes)) await setSetting(key, value);
  });
  await audit(req.adminId, req.adminName, 'update_settings', 'settings', null, changes);
  res.json(await getSettings());
});

// ---- Anuncios / comunidad ----
router.get('/announcements', async (req, res) => {
  const rows = await db.all('SELECT * FROM announcements ORDER BY id DESC');
  res.json(rows.map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, active: !!a.active, createdAt: a.created_at })));
});

router.post('/announcements', async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 4000);
  const kind = ['news', 'announcement', 'update', 'official', 'payment'].includes(req.body?.kind) ? req.body.kind : 'news';
  if (!title || !body) throw badRequest('Título y contenido obligatorios');
  const info = await db.run('INSERT INTO announcements (title, body, kind) VALUES (?, ?, ?) RETURNING id', [title, body, kind]);
  const short = body.length > 160 ? `${body.slice(0, 157).trimEnd()}…` : body;
  const notified = req.body?.notify === false ? 0 : await notifyAll(title, short, kind === 'payment' ? 'payment' : 'news');
  await audit(req.adminId, req.adminName, 'create_announcement', 'announcement', info.lastInsertRowid, title);
  res.json({ ok: true, id: info.lastInsertRowid, notified });
});

router.post('/announcements/:id/toggle', async (req, res) => {
  const a = await db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
  if (!a) return res.status(404).json({ error: 'Anuncio no encontrado' });
  await db.run('UPDATE announcements SET active = ? WHERE id = ?', [a.active ? 0 : 1, a.id]);
  await audit(req.adminId, req.adminName, a.active ? 'hide_announcement' : 'show_announcement', 'announcement', a.id, '');
  res.json({ ok: true, active: !a.active });
});

router.delete('/announcements/:id', async (req, res) => {
  const a = await db.get('SELECT id FROM announcements WHERE id = ?', [req.params.id]);
  if (!a) return res.status(404).json({ error: 'Anuncio no encontrado' });
  await db.run('DELETE FROM announcements WHERE id = ?', [a.id]);
  await audit(req.adminId, req.adminName, 'delete_announcement', 'announcement', a.id, '');
  res.json({ ok: true });
});

module.exports = router;
