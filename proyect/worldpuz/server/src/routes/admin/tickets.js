const express = require('express');
const path = require('path');
const db = require('../../db');
const { supportUpload } = require('../../middleware/uploads');
const { badRequest } = require('../../lib/util');
const { saveUpload, IMAGES } = require('../../lib/files');
const { notify, audit } = require('../../lib/activity');
const { UPLOADS_DIR } = require('../../paths');
const { touch } = require('../../lib/live');
const { tellAfter } = require('../../lib/admin-events');

const router = express.Router();
router.use(tellAfter(() => 'tickets')); // las demás pantallas abiertas se ponen al día
const NOW = () => new Date().toISOString();

router.get('/', async (req, res) => {
  const status = String(req.query.status || '');
  const rows = (status
    ? await db.all(`SELECT t.*, u.username, (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS messages FROM support_tickets t JOIN users u ON u.id = t.user_id WHERE t.status = ? ORDER BY t.updated_at DESC`, [status])
    : await db.all(`SELECT t.*, u.username, (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS messages FROM support_tickets t JOIN users u ON u.id = t.user_id ORDER BY t.updated_at DESC`));
  res.json(rows.map(t => ({ id: t.id, userId: t.user_id, username: t.username, subject: t.subject, status: t.status, messages: Number(t.messages), createdAt: t.created_at, updatedAt: t.updated_at })));
});

router.get('/:id', async (req, res) => {
  const t = await db.get(`SELECT t.*, u.username FROM support_tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?`, [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  const msgs = await db.all('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id', [t.id]);
  res.json({
    ticket: { id: t.id, userId: t.user_id, username: t.username, subject: t.subject, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at },
    messages: msgs.map(m => ({
      id: m.id, sender: m.sender, body: m.body,
      image: m.image_path ? `/api/admin/tickets/images/${path.basename(m.image_path)}` : null,
      createdAt: m.created_at
    }))
  });
});

router.post('/:id/reply', supportUpload.single('image'), async (req, res) => {
  const t = await db.get('SELECT * FROM support_tickets WHERE id = ?', [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  if (t.status === 'closed') throw badRequest('El ticket está cerrado');
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  const image = req.file ? `support/${await saveUpload('support', req.file, IMAGES)}` : null;
  if (!body && !image) throw badRequest('Escribe una respuesta o adjunta una imagen');
  await db.tx(async () => {
    await db.run('INSERT INTO support_messages (ticket_id, sender, body, image_path) VALUES (?, ?, ?, ?)', [t.id, 'admin', body, image]);
    await db.run("UPDATE support_tickets SET status = 'answered', updated_at = ? WHERE id = ?", [NOW(), t.id]);
  });
  await notify(t.user_id, 'Respuesta de soporte', 'El equipo ha respondido a tu ticket.', 'support');
  await audit(req.adminId, req.adminName, 'reply_ticket', 'ticket', t.id, '');
  res.json({ ok: true });
});

router.post('/:id/close', async (req, res) => {
  const t = await db.get('SELECT * FROM support_tickets WHERE id = ?', [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  await db.run("UPDATE support_tickets SET status = 'closed', updated_at = ? WHERE id = ?", [NOW(), t.id]);
  touch(t.user_id);
  await audit(req.adminId, req.adminName, 'close_ticket', 'ticket', t.id, '');
  res.json({ ok: true });
});

router.get('/images/:file', async (req, res) => {
  const m = await db.get('SELECT id FROM support_messages WHERE image_path = ?', [`support/${req.params.file}`]);
  if (!m) return res.status(404).json({ error: 'Archivo no encontrado' });
  res.sendFile(path.join(UPLOADS_DIR, 'support', path.basename(req.params.file)));
});

module.exports = router;
