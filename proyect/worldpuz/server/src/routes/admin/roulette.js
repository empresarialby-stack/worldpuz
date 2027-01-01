const express = require('express');
const db = require('../../db');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { isOn, setSetting } = require('../../lib/settings');
const { audit } = require('../../lib/activity');

// Premios de la ruleta. La probabilidad de cada uno es su peso entre la suma de
// los pesos activos.
const router = express.Router();

router.get('/', async (req, res) => {
  const prizes = await db.all('SELECT * FROM roulette_prizes ORDER BY id');
  const stats = await db.get(`SELECT COUNT(*) AS spins, COALESCE(SUM(CASE WHEN status = 'claimed' THEN coins ELSE 0 END), 0) AS paid FROM roulette_spins`);
  res.json({
    enabled: await isOn('roulette_enabled'),
    prizes: prizes.map(p => ({ id: p.id, label: p.label, coins: u2n(p.coins), weight: p.weight, active: !!p.active })),
    spins: Number(stats.spins), paid: u2n(Number(stats.paid))
  });
});

function readPrize(body = {}) {
  const label = String(body.label || '').trim().slice(0, 24);
  const coins = Number(body.coins);
  const weight = Number(body.weight);
  if (!label) throw badRequest('Escribe el texto del premio');
  if (!Number.isFinite(coins) || coins < 0 || coins > 1e6) throw badRequest('Monedas no válidas');
  if (!Number.isInteger(weight) || weight < 0 || weight > 1e6) throw badRequest('El peso debe ser un número entero de 0 o más');
  return [label, n2u(coins), weight, body.active === false ? 0 : 1];
}

router.post('/', async (req, res) => {
  const count = await db.get('SELECT COUNT(*) AS c FROM roulette_prizes');
  if (Number(count.c) >= 16) throw badRequest('La ruleta admite hasta 16 premios');
  const prize = readPrize(req.body);
  const r = await db.run('INSERT INTO roulette_prizes (label, coins, weight, active) VALUES (?, ?, ?, ?) RETURNING id', prize);
  await audit(req.adminId, req.adminName, 'create_prize', 'roulette', r.lastInsertRowid, prize[0]);
  res.json({ ok: true, id: r.lastInsertRowid });
});

// Abre o cierra la ruleta en la web. Cerrada conserva sus premios y los giros guardados.
router.put('/enabled', async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') throw badRequest('Di si la abres o la cierras');
  await setSetting('roulette_enabled', req.body.enabled ? '1' : '0');
  await audit(req.adminId, req.adminName, req.body.enabled ? 'open_roulette' : 'close_roulette', 'roulette', null, '');
  res.json({ ok: true });
});

router.put('/:id', async (req, res) => {
  const prize = readPrize(req.body);
  const r = await db.run('UPDATE roulette_prizes SET label = ?, coins = ?, weight = ?, active = ? WHERE id = ?', [...prize, req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'Premio no encontrado' });
  await audit(req.adminId, req.adminName, 'update_prize', 'roulette', Number(req.params.id), prize[0]);
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const r = await db.run('DELETE FROM roulette_prizes WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'Premio no encontrado' });
  await audit(req.adminId, req.adminName, 'delete_prize', 'roulette', Number(req.params.id), '');
  res.json({ ok: true });
});

module.exports = router;
