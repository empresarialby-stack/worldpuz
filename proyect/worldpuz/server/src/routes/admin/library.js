const express = require('express');
const db = require('../../db');
const { puzzleUpload } = require('../../middleware/uploads');
const { u2n, badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const { saveUpload, IMAGES } = require('../../lib/files');

const router = express.Router();
const saveImage = async (file) => `/uploads/puzzles/${await saveUpload('puzzles', file, [...IMAGES, 'svg'])}`;

// ---- Biblioteca de puzzles (sin niveles: todos los puzzles activos salen al azar) ----
router.get('/puzzles', async (req, res) => {
  const rows = await db.all(`
    SELECT p.*,
      (SELECT COUNT(*) FROM game_results r WHERE r.puzzle_id = p.id) AS plays,
      (SELECT COALESCE(SUM(r.reward_coins), 0) FROM game_results r WHERE r.puzzle_id = p.id) AS paidU
    FROM puzzles p ORDER BY p.id`);
  res.json(rows.map(p => ({
    id: p.id, name: p.name, coin: p.coin, image: p.image_path,
    active: !!p.active, createdAt: p.created_at,
    plays: Number(p.plays), paid: u2n(Number(p.paidu))
  })));
});

router.post('/puzzles', puzzleUpload.single('image'), async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const coin = String(req.body?.coin || '').trim().slice(0, 12);
  if (!name) throw badRequest('Indica el nombre de la imagen');
  if (!req.file) throw badRequest('Adjunta una imagen (svg, png, jpg o webp)');
  const info = await db.run('INSERT INTO puzzles (name, coin, image_path) VALUES (?, ?, ?) RETURNING id',
    [name, coin, await saveImage(req.file)]);
  await audit(req.adminId, req.adminName, 'upload_puzzle', 'puzzle', info.lastInsertRowid, name);
  res.json({ ok: true, id: info.lastInsertRowid });
});

router.put('/puzzles/:id', puzzleUpload.single('image'), async (req, res) => {
  const p = await db.get('SELECT * FROM puzzles WHERE id = ?', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Puzzle no encontrado' });
  const name = String(req.body?.name ?? p.name).trim().slice(0, 60);
  const coin = String(req.body?.coin ?? p.coin).trim().slice(0, 12);
  const imagePath = req.file ? await saveImage(req.file) : p.image_path;
  await db.run('UPDATE puzzles SET name = ?, coin = ?, image_path = ? WHERE id = ?', [name, coin, imagePath, p.id]);
  await audit(req.adminId, req.adminName, 'update_puzzle', 'puzzle', p.id, name);
  res.json({ ok: true });
});

router.post('/puzzles/:id/toggle', async (req, res) => {
  const p = await db.get('SELECT * FROM puzzles WHERE id = ?', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Puzzle no encontrado' });
  await db.run('UPDATE puzzles SET active = ? WHERE id = ?', [p.active ? 0 : 1, p.id]);
  await audit(req.adminId, req.adminName, p.active ? 'disable_puzzle' : 'enable_puzzle', 'puzzle', p.id, '');
  res.json({ ok: true, active: !p.active });
});

module.exports = router;
