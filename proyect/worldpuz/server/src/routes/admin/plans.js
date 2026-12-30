const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const { getNumber } = require('../../lib/settings');
const { planReturn } = require('../../lib/plans');

const router = express.Router();
router.use(adminAuth);

async function planJson(p, coinValue) {
  const users = await db.get("SELECT COUNT(*) AS c FROM user_plans WHERE plan_id = ? AND status = 'active'", [p.id]);
  return {
    id: p.id, level: p.level, name: p.name,
    price: u2n(p.price_usdt), dailyCoins: u2n(p.daily_coins), rewardCoins: u2n(p.reward_coins),
    puzzlesPerDay: p.puzzles_per_day, durationDays: p.duration_days,
    active: !!p.active,
    activeUsers: Number(users.c),
    returns: planReturn(p, coinValue)
  };
}

router.get('/', async (req, res) => {
  const rows = await db.all('SELECT * FROM plans WHERE archived = 0 ORDER BY level');
  const value = await getNumber('coin_value_usdt');
  res.json(await Promise.all(rows.map(p => planJson(p, value))));
});

function readPlanBody(body) {
  const level = Number(body.level);
  const name = String(body.name || '').trim().slice(0, 40);
  const price = Number(body.price);
  const dailyCoins = Number(body.dailyCoins || 0);
  const rewardCoins = Number(body.rewardCoins || 0);
  const puzzlesPerDay = Number(body.puzzlesPerDay);
  const durationDays = Number(body.durationDays || 30);
  if (!Number.isInteger(level) || level < 1 || level > 99) throw badRequest('Nivel inválido');
  if (!name) throw badRequest('Nombre del plan obligatorio');
  if (!Number.isFinite(price) || price <= 0) throw badRequest('Precio inválido');
  if (!Number.isFinite(dailyCoins) || dailyCoins < 0) throw badRequest('Monedas diarias inválidas');
  if (!Number.isFinite(rewardCoins) || rewardCoins < 0) throw badRequest('Pago por puzzle inválido');
  if (!Number.isInteger(puzzlesPerDay) || puzzlesPerDay < 0) throw badRequest('Puzzles diarios inválidos');
  if (!Number.isInteger(durationDays) || durationDays < 1) throw badRequest('Duración inválida');
  return { level, name, price: n2u(price), dailyCoins: n2u(dailyCoins), rewardCoins: n2u(rewardCoins), puzzlesPerDay, durationDays };
}

async function assertFreeLevel(level, ownId) {
  if (await db.get('SELECT id FROM plans WHERE level = ? AND archived = 0 AND id <> ?', [level, ownId])) throw badRequest('Ya existe un plan con ese nivel');
}

router.post('/', async (req, res) => {
  const p = readPlanBody(req.body || {});
  await assertFreeLevel(p.level, 0);
  const info = await db.run(`INSERT INTO plans (id, level, name, price_usdt, daily_profit_usdt, reward_per_puzzle_usdt, daily_coins, reward_coins, puzzles_per_day, duration_days)
                             VALUES ((SELECT COALESCE(MAX(id), 0) + 1 FROM plans), ?, ?, ?, 0, 0, ?, ?, ?, ?) RETURNING id`,
    [p.level, p.name, p.price, p.dailyCoins, p.rewardCoins, p.puzzlesPerDay, p.durationDays]);
  await audit(req.adminId, req.adminName, 'create_plan', 'plan', info.lastInsertRowid, p);
  res.json({ ok: true });
});

router.put('/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM plans WHERE id = ? AND archived = 0', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Plan no encontrado' });
  const p = readPlanBody({ ...req.body, level: req.body.level ?? existing.level });
  await assertFreeLevel(p.level, existing.id);
  await db.run(`UPDATE plans SET level = ?, name = ?, price_usdt = ?, daily_coins = ?, reward_coins = ?, puzzles_per_day = ?, duration_days = ? WHERE id = ?`,
    [p.level, p.name, p.price, p.dailyCoins, p.rewardCoins, p.puzzlesPerDay, p.durationDays, existing.id]);
  await audit(req.adminId, req.adminName, 'update_plan', 'plan', existing.id, p);
  res.json({ ok: true });
});

router.post('/:id/toggle', async (req, res) => {
  const existing = await db.get('SELECT * FROM plans WHERE id = ? AND archived = 0', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Plan no encontrado' });
  await db.run('UPDATE plans SET active = ? WHERE id = ?', [existing.active ? 0 : 1, existing.id]);
  await audit(req.adminId, req.adminName, existing.active ? 'disable_plan' : 'enable_plan', 'plan', existing.id, '');
  res.json({ ok: true, active: !existing.active });
});

// Quitar un plan: deja de venderse y sale del panel. Quien ya lo compró lo
// conserva hasta que venza, por eso la fila se archiva si alguien lo tuvo.
router.delete('/:id', async (req, res) => {
  const p = await db.get('SELECT id, name FROM plans WHERE id = ? AND archived = 0', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Plan no encontrado' });
  if (await db.get('SELECT 1 AS x FROM user_plans WHERE plan_id = ? LIMIT 1', [p.id])) {
    await db.run('UPDATE plans SET archived = 1, active = 0 WHERE id = ?', [p.id]);
  } else {
    await db.run('DELETE FROM plans WHERE id = ?', [p.id]);
  }
  await audit(req.adminId, req.adminName, 'delete_plan', 'plan', p.id, p.name);
  res.json({ ok: true });
});

module.exports = router;
