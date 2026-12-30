const express = require('express');
const db = require('../db');
const { auth } = require('../middleware');
const { nextPayment } = require('../lib/profit');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  const rows = await db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40', [req.userId]);
  const unread = await db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', [req.userId]);
  res.json({
    unread: Number(unread.c),
    nextPayment: await nextPayment(req.userId),
    notifications: rows.map(n => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, read: !!n.read, createdAt: n.created_at }))
  });
});

router.post('/read', auth, async (req, res) => {
  await db.run('UPDATE notifications SET read = 1 WHERE user_id = ?', [req.userId]);
  res.json({ ok: true });
});

module.exports = router;
