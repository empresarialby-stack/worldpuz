const express = require('express');
const db = require('../../db');
const { badRequest } = require('../../lib/util');
const { audit, notifyAll } = require('../../lib/activity');

// Noticias y avisos de la comunidad.
const router = express.Router();

router.get('/', async (req, res) => {
  const rows = await db.all('SELECT * FROM announcements ORDER BY id DESC');
  res.json(rows.map(a => ({ id: a.id, title: a.title, body: a.body, kind: a.kind, active: !!a.active, createdAt: a.created_at })));
});

router.post('/', async (req, res) => {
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

router.post('/:id/toggle', async (req, res) => {
  const a = await db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
  if (!a) return res.status(404).json({ error: 'Anuncio no encontrado' });
  await db.run('UPDATE announcements SET active = ? WHERE id = ?', [a.active ? 0 : 1, a.id]);
  await audit(req.adminId, req.adminName, a.active ? 'hide_announcement' : 'show_announcement', 'announcement', a.id, '');
  res.json({ ok: true, active: !a.active });
});

router.delete('/:id', async (req, res) => {
  const a = await db.get('SELECT id FROM announcements WHERE id = ?', [req.params.id]);
  if (!a) return res.status(404).json({ error: 'Anuncio no encontrado' });
  await db.run('DELETE FROM announcements WHERE id = ?', [a.id]);
  await audit(req.adminId, req.adminName, 'delete_announcement', 'announcement', a.id, '');
  res.json({ ok: true });
});

module.exports = router;
