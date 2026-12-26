const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { getSettings, setSetting, DEFAULTS } = require('../../lib/settings');
const { badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');

const router = express.Router();
router.use(adminAuth);

const EDITABLE = Object.keys(DEFAULTS).concat([
  'min_game_seconds', 'game_time_grace_seconds'
]);

router.get('/', async (req, res) => {
  res.json(await getSettings());
});

router.put('/', async (req, res) => {
  const body = req.body || {};
  const changes = {};
  for (const [key, value] of Object.entries(body)) {
    if (!EDITABLE.includes(key)) continue;
    if (key === 'deposit_networks' || key === 'withdraw_networks' || key === 'payment_methods') {
      // las redes y métodos se envían como JSON validado desde el cliente
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) throw badRequest(`${key} debe ser una lista`);
    }
    await setSetting(key, value);
    changes[key] = value;
  }
  if (Object.keys(changes).length === 0) throw badRequest('Sin cambios válidos');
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
  const kind = ['news', 'announcement', 'update', 'official'].includes(req.body?.kind) ? req.body.kind : 'news';
  if (!title || !body) throw badRequest('Título y contenido obligatorios');
  const info = await db.run('INSERT INTO announcements (title, body, kind) VALUES (?, ?, ?) RETURNING id', [title, body, kind]);
  await audit(req.adminId, req.adminName, 'create_announcement', 'announcement', info.lastInsertRowid, title);
  res.json({ ok: true, id: info.lastInsertRowid });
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
