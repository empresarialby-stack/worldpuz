const express = require('express');
const path = require('path');
const db = require('../db');
const { auth, rateLimit } = require('../middleware');
const { supportUpload } = require('../middleware/uploads');
const { UPLOADS_DIR } = require('../paths');
const { badRequest } = require('../lib/util');
const { saveUpload, IMAGES } = require('../lib/files');
const { tellAdmins } = require('../lib/admin-events');

const router = express.Router();
const writeLimit = rateLimit({ max: 30, by: 'user', message: 'Has enviado muchos mensajes seguidos. Espera unos minutos.' });
const NOW = () => new Date().toISOString();

router.get('/tickets', auth, async (req, res) => {
  const rows = await db.all(`
    SELECT t.*, (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS messages,
           (SELECT body FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS lastMessage
    FROM support_tickets t WHERE t.user_id = ? ORDER BY t.updated_at DESC LIMIT 50`, [req.userId]);
  res.json(rows.map(t => ({
    id: t.id, subject: t.subject, status: t.status, messages: Number(t.messages),
    lastMessage: t.lastmessage, createdAt: t.created_at, updatedAt: t.updated_at
  })));
});

router.post('/tickets', auth, writeLimit, async (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!subject) throw badRequest('Indica un asunto');
  if (!body) throw badRequest('Escribe tu consulta');
  const ticketId = await db.tx(async () => {
    const t = await db.run("INSERT INTO support_tickets (user_id, subject, status) VALUES (?, ?, 'open') RETURNING id", [req.userId, subject]);
    await db.run("INSERT INTO support_messages (ticket_id, sender, body) VALUES (?, 'user', ?)", [t.lastInsertRowid, body]);
    return t.lastInsertRowid;
  });
  tellAdmins('tickets', 'Nuevo ticket de soporte', subject);
  res.json({ ticketId });
});

router.get('/tickets/:id', auth, async (req, res) => {
  const t = await db.get('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  const msgs = await db.all('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id', [t.id]);
  res.json({
    ticket: { id: t.id, subject: t.subject, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at },
    messages: msgs.map(m => ({
      id: m.id, sender: m.sender, body: m.body,
      image: m.image_path ? `/api/support/images/${path.basename(m.image_path)}` : null,
      createdAt: m.created_at
    }))
  });
});

router.post('/tickets/:id/messages', auth, writeLimit, supportUpload.single('image'), async (req, res) => {
  const t = await db.get('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  if (t.status === 'closed') throw badRequest('El ticket está cerrado. Abre uno nuevo si necesitas más ayuda.');
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  const image = req.file ? `support/${await saveUpload('support', req.file, IMAGES)}` : null;
  if (!body && !image) throw badRequest('Escribe un mensaje o adjunta una imagen');
  await db.tx(async () => {
    await db.run('INSERT INTO support_messages (ticket_id, sender, body, image_path) VALUES (?, ?, ?, ?)', [t.id, 'user', body, image]);
    await db.run("UPDATE support_tickets SET status = 'open', updated_at = ? WHERE id = ?", [NOW(), t.id]);
  });
  tellAdmins('tickets', 'Mensaje nuevo en un ticket', t.subject);
  res.json({ ok: true });
});

// Imágenes de tickets: solo participantes.
router.get('/images/:file', auth, async (req, res) => {
  const m = await db.get('SELECT m.ticket_id FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id WHERE m.image_path = ? AND (t.user_id = ?)',
    [`support/${req.params.file}`, req.userId]);
  if (!m) return res.status(404).json({ error: 'Archivo no encontrado' });
  res.sendFile(path.join(UPLOADS_DIR, 'support', path.basename(req.params.file)));
});

router.post('/tickets/:id/close', auth, async (req, res) => {
  const t = await db.get('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
  if (!t) return res.status(404).json({ error: 'Ticket no encontrado' });
  await db.run("UPDATE support_tickets SET status = 'closed', updated_at = ? WHERE id = ?", [NOW(), t.id]);
  tellAdmins('tickets');
  res.json({ ok: true });
});

module.exports = router;
