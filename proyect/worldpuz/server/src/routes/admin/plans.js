const express = require('express');
const db = require('../../db');
const { adminAuth } = require('../../middleware');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');

const router = express.Router();
router.use(adminAuth);

async function planJson(p) {
  const users = await db.get("SELECT COUNT(*) AS c FROM user_plans WHERE plan_id = ? AND status = 'active'", [p.id]);
  return {
    id: p.id, level: p.level, name: p.name,
    price: u2n(Number(p.price_usdt)), dailyProfit: u2n(Number(p.daily_profit_usdt)),
    rewardPerPuzzle: u2n(Number(p.reward_per_puzzle_usdt)),
    puzzlesPerDay: p.puzzles_per_day, durationDays: p.duration_days,
    active: !!p.active,
    activeUsers: Number(users.c)
  };
}

router.get('/', async (req, res) => {
  const rows = await db.all('SELECT * FROM plans ORDER BY level');
  res.json(await Promise.all(rows.map(planJson)));
});

function readPlanBody(body) {
  const level = Number(body.level);
  const name = String(body.name || '').trim().slice(0, 40);
  const price = Number(body.price);
  const dailyProfit = Number(body.dailyProfit);
  const rewardPerPuzzle = Number(body.rewardPerPuzzle || 0);
  const puzzlesPerDay = Number(body.puzzlesPerDay);
  const durationDays = Number(body.durationDays || 30);
  if (!Number.isInteger(level) || level < 1 || level > 99) throw badRequest('Nivel inválido');
  if (!name) throw badRequest('Nombre del plan obligatorio');
  if (!Number.isFinite(price) || price <= 0) throw badRequest('Precio inválido');
  if (!Number.isFinite(dailyProfit) || dailyProfit < 0) throw badRequest('Ganancia diaria inválida');
  if (!Number.isFinite(rewardPerPuzzle) || rewardPerPuzzle < 0) throw badRequest('Pago por puzzle inválido');
  if (!Number.isInteger(puzzlesPerDay) || puzzlesPerDay < 0) throw badRequest('Puzzles diarios inválidos');
  if (!Number.isInteger(durationDays) || durationDays < 1) throw badRequest('Duración inválida');
  return { level, name, price: n2u(price), dailyProfit: n2u(dailyProfit), rewardPerPuzzle: n2u(rewardPerPuzzle), puzzlesPerDay, durationDays };
}

router.post('/', async (req, res) => {
  const p = readPlanBody(req.body || {});
  const dup = await db.get('SELECT id FROM plans WHERE level = ?', [p.level]);
  if (dup) throw badRequest('Ya existe un plan con ese nivel');
  // id = nivel: el orden del plan es su identidad en la plataforma.
  const info = await db.run(`INSERT INTO plans (id, level, name, price_usdt, daily_profit_usdt, reward_per_puzzle_usdt, puzzles_per_day, duration_days)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    [p.level, p.level, p.name, p.price, p.dailyProfit, p.rewardPerPuzzle, p.puzzlesPerDay, p.durationDays]);
  await db.run(`SELECT setval(pg_get_serial_sequence('plans', 'id'), (SELECT COALESCE(MAX(id), 1) FROM plans))`);
  await audit(req.adminId, req.adminName, 'create_plan', 'plan', info.lastInsertRowid, p);
  res.json({ ok: true });
});

router.put('/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM plans WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Plan no encontrado' });
  const p = readPlanBody({ ...req.body, level: req.body.level ?? existing.level });
  await db.run(`UPDATE plans SET level = ?, name = ?, price_usdt = ?, daily_profit_usdt = ?, reward_per_puzzle_usdt = ?, puzzles_per_day = ?, duration_days = ? WHERE id = ?`,
    [p.level, p.name, p.price, p.dailyProfit, p.rewardPerPuzzle, p.puzzlesPerDay, p.durationDays, existing.id]);
  await audit(req.adminId, req.adminName, 'update_plan', 'plan', existing.id, p);
  res.json({ ok: true });
});

router.post('/:id/toggle', async (req, res) => {
  const existing = await db.get('SELECT * FROM plans WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Plan no encontrado' });
  await db.run('UPDATE plans SET active = ? WHERE id = ?', [existing.active ? 0 : 1, existing.id]);
  await audit(req.adminId, req.adminName, existing.active ? 'disable_plan' : 'enable_plan', 'plan', existing.id, '');
  res.json({ ok: true, active: !existing.active });
});

module.exports = router;
