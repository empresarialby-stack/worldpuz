const express = require('express');
const db = require('../../db');
const { n2u, u2n, dayKey, badRequest } = require('../../lib/util');
const { getNumber, isOn, setSetting, NUMERIC } = require('../../lib/settings');
const { audit } = require('../../lib/activity');
const { readLink, TELEGRAM } = require('../../lib/links');
const tasks = require('../../lib/tasks');

// Tareas: crearlas, ponerles valor, revisar las enviadas y ajustar la racha diaria.
const router = express.Router();

router.get('/', async (req, res) => {
  const list = await db.all(`SELECT t.*,
      (SELECT COUNT(*) FROM task_claims c WHERE c.task_id = t.id AND c.status = 'paid') AS done,
      (SELECT COALESCE(SUM(coins), 0) FROM task_claims c WHERE c.task_id = t.id AND c.status = 'paid') AS paid
    FROM tasks t WHERE archived = 0 ORDER BY id DESC`);
  const reviews = await db.all(`SELECT c.id, c.answer, c.coins, c.started_ms, t.title, t.url, t.kind, u.id AS user_id, u.username
    FROM task_claims c JOIN tasks t ON t.id = c.task_id JOIN users u ON u.id = c.user_id
    WHERE c.status = 'review' ORDER BY c.id LIMIT 200`);
  const total = await db.get("SELECT COUNT(*) AS c, COALESCE(SUM(coins), 0) AS paid FROM task_claims WHERE status = 'paid'");
  const streak = await db.get('SELECT COALESCE(SUM(coins), 0) AS paid, COUNT(*) FILTER (WHERE day_key = ?) AS today FROM streak_days', [dayKey(await getNumber('daily_reset_hour_utc'))]);
  res.json({
    tasks: list.map(t => ({
      id: t.id, kind: t.kind, title: t.title, description: t.description, url: t.url, coins: u2n(t.coins), seconds: t.seconds,
      review: !!t.review, dailyLimit: t.daily_limit, active: !!t.active, done: Number(t.done), paid: u2n(Number(t.paid))
    })),
    reviews: reviews.map(r => ({ id: r.id, answer: r.answer, coins: u2n(r.coins), title: r.title, url: r.url, kind: r.kind, userId: r.user_id, username: r.username, at: new Date(Number(r.started_ms)).toISOString() })),
    done: Number(total.c), paid: u2n(Number(total.paid)),
    streak: { enabled: await isOn('streak_enabled'), step: await getNumber('streak_step_coins'), today: Number(streak.today), paid: u2n(Number(streak.paid)) }
  });
});

function readTask(body = {}) {
  const kind = String(body.kind || '');
  if (!tasks.KINDS.includes(kind)) throw badRequest('Elige el tipo de tarea');
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) throw badRequest('Escribe el título de la tarea');
  const coins = Number(body.coins);
  if (body.coins === '' || !Number.isFinite(coins) || coins < 0.01 || coins > 1e6) throw badRequest('Escribe cuántos CPZ paga, de 0,01 a 1.000.000');
  const ad = kind === 'ad';
  const url = ad ? '' : readLink(body.url, 'la tarea', kind === 'telegram' ? TELEGRAM : null);
  if (!ad && !url) throw badRequest('Escribe el enlace de la tarea', 'BAD_LINK');
  const seconds = ad ? 0 : Number(body.seconds);
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 600) throw badRequest('La espera va de 0 a 600 segundos');
  const dailyLimit = Number(body.dailyLimit);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 100) throw badRequest('Las veces al día van de 1 a 100');
  return [kind, title, String(body.description || '').trim().slice(0, 300), url, n2u(coins), seconds, !ad && body.review === true ? 1 : 0, dailyLimit, body.active === false ? 0 : 1];
}

router.post('/', async (req, res) => {
  const task = readTask(req.body);
  const { c } = await db.get('SELECT COUNT(*) AS c FROM tasks WHERE archived = 0');
  if (Number(c) >= 50) throw badRequest('Puedes tener hasta 50 tareas. Quita alguna antes');
  const r = await db.run('INSERT INTO tasks (kind, title, description, url, coins, seconds, review, daily_limit, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', task);
  await audit(req.adminId, req.adminName, 'create_task', 'task', r.lastInsertRowid, `${task[1]}: ${u2n(task[4])} CPZ`);
  res.json({ ok: true, id: r.lastInsertRowid });
});

router.put('/streak', async (req, res) => {
  const { enabled, step } = req.body || {};
  const [min, max] = NUMERIC.streak_step_coins;
  const n = Number(step);
  if (typeof enabled !== 'boolean' || step === '' || !Number.isFinite(n) || n < min || n > max) throw badRequest(`El premio del día 1 va de ${min} a ${max} CPZ`);
  await db.tx(async () => {
    await setSetting('streak_enabled', enabled ? '1' : '0');
    await setSetting('streak_step_coins', n);
  });
  await audit(req.adminId, req.adminName, 'update_streak', 'task', null, { enabled, step: n });
  res.json({ ok: true });
});

router.post('/reviews/:id', async (req, res) => {
  const { approve, note } = req.body || {};
  if (typeof approve !== 'boolean') throw badRequest('Di si la apruebas o no');
  const out = await tasks.resolve(req.params.id, approve, String(note || '').trim().slice(0, 200));
  await audit(req.adminId, req.adminName, approve ? 'approve_task' : 'reject_task', 'task_claim', Number(req.params.id), `${out.title}, usuario ${out.userId}`);
  res.json({ ok: true });
});

router.put('/:id', async (req, res) => {
  const task = readTask(req.body);
  const r = await db.run('UPDATE tasks SET kind = ?, title = ?, description = ?, url = ?, coins = ?, seconds = ?, review = ?, daily_limit = ?, active = ? WHERE id = ? AND archived = 0', [...task, Number(req.params.id) || 0]);
  if (!r.changes) return res.status(404).json({ error: 'Tarea no encontrada' });
  await audit(req.adminId, req.adminName, 'update_task', 'task', Number(req.params.id), `${task[1]}: ${u2n(task[4])} CPZ`);
  res.json({ ok: true });
});

// Se guarda archivada: lo ya pagado y lo que espera revisión sigue teniendo su tarea.
router.delete('/:id', async (req, res) => {
  const r = await db.run('UPDATE tasks SET archived = 1 WHERE id = ? AND archived = 0', [Number(req.params.id) || 0]);
  if (!r.changes) return res.status(404).json({ error: 'Tarea no encontrada' });
  await audit(req.adminId, req.adminName, 'delete_task', 'task', Number(req.params.id), '');
  res.json({ ok: true });
});

module.exports = router;
