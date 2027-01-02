const db = require('../db');
const { u2n, n2u, dayKey, nextDayStart, dayDiff, badRequest } = require('./util');
const { getNumber, isOn } = require('./settings');
const { credit, lockUser } = require('./ledger');
const { notify, logActivity } = require('./activity');
const { tellAdmins } = require('./admin-events');

// Tareas que pone la administración y racha diaria.
//  · Cada intento es una fila de task_claims: started → paid, o started → review → paid/rejected.
//  · Una tarea de enlace exige abrirlo y esperar sus segundos. La web no puede ver lo que pasa en
//    la otra página: para comprobarlo está la revisión a mano (`review`), con el usuario de la red.
//  · Una tarea de anuncio se cobra por el mismo canje que los puzzles (lib/rewards.js).
//  · daily_limit: 0 es una sola vez por usuario; si no, cuántas veces al día.
const KINDS = ['visit', 'telegram', 'social', 'ad'];
const WEEK = 7;

const today = async () => dayKey(await getNumber('daily_reset_hour_utc'));

// Intentos que cuentan para el límite: los cobrados y los que esperan revisión.
async function usedTimes(userId, task, key) {
  const r = await db.get(`SELECT COUNT(*) AS c FROM task_claims WHERE user_id = ? AND task_id = ? AND status IN ('paid', 'review')
    AND (? = 0 OR day_key = ?)`, [userId, task.id, task.daily_limit, key]);
  return Number(r.c);
}

const openClaim = (userId, taskId) => db.get("SELECT * FROM task_claims WHERE user_id = ? AND task_id = ? AND status IN ('started', 'review')", [userId, taskId]);

async function liveTask(taskId) {
  const task = await db.get('SELECT * FROM tasks WHERE id = ? AND active = 1 AND archived = 0', [Number(taskId) || 0]);
  if (!task) throw badRequest('Esta tarea ya no está disponible', 'TASK_GONE');
  return task;
}

async function checkLimit(userId, task, key) {
  if (await usedTimes(userId, task, key) >= Math.max(1, task.daily_limit)) {
    throw badRequest(task.daily_limit ? 'Ya hiciste esta tarea hoy' : 'Ya hiciste esta tarea', 'TASK_DONE');
  }
}

async function listFor(userId) {
  const key = await today();
  const tasks = await db.all('SELECT * FROM tasks WHERE active = 1 AND archived = 0 ORDER BY id');
  const out = [];
  for (const t of tasks) {
    const used = await usedTimes(userId, t, key);
    const open = await openClaim(userId, t.id);
    const last = !open && await db.get('SELECT status, note FROM task_claims WHERE user_id = ? AND task_id = ? ORDER BY id DESC LIMIT 1', [userId, t.id]);
    const max = Math.max(1, t.daily_limit);
    out.push({
      id: t.id, kind: t.kind, title: t.title, description: t.description, url: t.url, coins: u2n(t.coins),
      seconds: t.seconds, review: !!t.review, daily: t.daily_limit > 0, max, used,
      status: open?.status === 'review' ? 'review' : used >= max ? 'done' : open && t.kind !== 'ad' ? 'started' : 'todo',
      readyInMs: open?.status === 'started' ? Math.max(0, Number(open.started_ms) + t.seconds * 1000 - Date.now()) : null,
      rejected: last?.status === 'rejected' ? last.note || 'No pudimos comprobarla' : null
    });
  }
  return out;
}

// Empieza una tarea, o la vuelve a empezar. El premio queda fijado en este momento.
async function start(userId, taskId) {
  return db.tx(async () => {
    await lockUser(userId);
    const task = await liveTask(taskId);
    const open = await openClaim(userId, task.id);
    if (open?.status === 'review') throw badRequest('Ya la enviaste. Espera a que la revisemos', 'IN_REVIEW');
    const key = await today();
    await checkLimit(userId, task, key);
    let id = open?.id;
    if (id) await db.run('UPDATE task_claims SET coins = ?, started_ms = ?, day_key = ? WHERE id = ?', [task.coins, Date.now(), key, id]);
    else {
      id = (await db.run("INSERT INTO task_claims (user_id, task_id, coins, status, day_key, started_ms) VALUES (?, ?, ?, 'started', ?, ?) RETURNING id",
        [userId, task.id, task.coins, key, Date.now()])).lastInsertRowid;
    }
    return { claimId: id, coins: u2n(task.coins), readyInMs: task.seconds * 1000 };
  });
}

async function payClaim(claim, title) {
  await credit(claim.user_id, 'task', Number(claim.coins), { currency: 'CPZ', refType: 'task_claim', refId: claim.id, description: `Tarea: ${title}` });
}

// Cierra un intento empezado y lo paga. Usar dentro de db.tx(), con el usuario bloqueado.
async function payStarted(userId, claimId) {
  const claim = await db.get("SELECT * FROM task_claims WHERE id = ? AND user_id = ? AND status = 'started'", [claimId, userId]);
  if (!claim) throw badRequest('Empieza la tarea otra vez', 'NOT_STARTED');
  const task = await liveTask(claim.task_id);
  const key = await today();
  await checkLimit(userId, task, key);
  await db.run("UPDATE task_claims SET status = 'paid', day_key = ?, resolved_at = ? WHERE id = ?", [key, new Date().toISOString(), claim.id]);
  await payClaim(claim, task.title);
}

// «Ya la hice», en las tareas de enlace.
async function finish(userId, taskId, answer) {
  const out = await db.tx(async () => {
    const user = await lockUser(userId);
    const task = await liveTask(taskId);
    const claim = await openClaim(userId, task.id);
    if (claim?.status === 'review') throw badRequest('Ya la enviaste. Espera a que la revisemos', 'IN_REVIEW');
    if (!claim || task.kind === 'ad') throw badRequest('Abre primero el enlace de la tarea', 'NOT_STARTED');
    const waitMs = Number(claim.started_ms) + task.seconds * 1000 - Date.now();
    if (waitMs > 0) throw badRequest(`Espera ${Math.ceil(waitMs / 1000)} segundos más`, 'TOO_SOON');
    if (!task.review) {
      await payStarted(userId, claim.id);
      return { user, task, coins: Number(claim.coins) };
    }
    const text = String(answer || '').trim().slice(0, 80);
    if (text.length < 2) throw badRequest('Escribe tu usuario para que podamos comprobarlo', 'ANSWER_REQUIRED');
    const key = await today();
    await checkLimit(userId, task, key);
    await db.run("UPDATE task_claims SET status = 'review', answer = ?, day_key = ? WHERE id = ?", [text, key, claim.id]);
    return { user, task, review: true };
  });
  if (out.review) {
    tellAdmins('tasks', 'Tarea por revisar', `${out.user.username}: ${out.task.title}`);
    return { review: true };
  }
  await logActivity('task', out.user, 'completó una tarea', out.coins);
  return { coins: u2n(out.coins) };
}

// Decisión del panel sobre una tarea enviada. Solo vale la primera.
async function resolve(claimId, approve, note = '') {
  return db.tx(async () => {
    const found = await db.get('SELECT user_id FROM task_claims WHERE id = ?', [Number(claimId) || 0]);
    const user = found && await lockUser(found.user_id);
    const claim = user && await db.get("SELECT c.*, t.title FROM task_claims c JOIN tasks t ON t.id = c.task_id WHERE c.id = ? AND c.status = 'review'", [Number(claimId)]);
    if (!claim) throw badRequest('Esta tarea ya se revisó', 'NOT_PENDING');
    await db.run('UPDATE task_claims SET status = ?, note = ?, resolved_at = ? WHERE id = ?', [approve ? 'paid' : 'rejected', note, new Date().toISOString(), claim.id]);
    if (approve) {
      await payClaim(claim, claim.title);
      await notify(claim.user_id, 'Tarea aprobada', `+${u2n(claim.coins).toFixed(2)} CPZ por «${claim.title}»`, 'task');
      await logActivity('task', user, 'completó una tarea', Number(claim.coins));
    } else await notify(claim.user_id, 'Tarea no aprobada', `«${claim.title}»: ${note || 'no pudimos comprobarla'}. Puedes volver a intentarlo.`, 'task');
    return { userId: claim.user_id, title: claim.title };
  });
}

// ---- Racha diaria ----
// El día 1 paga un paso, el 2 dos… hasta el 7. Después del 7, o si se salta un día, vuelve al 1.
async function streakState(userId) {
  const key = await today();
  const last = await db.get('SELECT day_key, day FROM streak_days WHERE user_id = ? ORDER BY day_key DESC LIMIT 1', [userId]);
  const gap = last ? dayDiff(last.day_key, key) : null;
  const claimed = last ? gap <= 0 : false;
  const step = await getNumber('streak_step_coins');
  return {
    enabled: await isOn('streak_enabled'), key, claimed,
    day: claimed ? last.day : gap === 1 ? last.day % WEEK + 1 : 1,
    rewards: Array.from({ length: WEEK }, (_, i) => u2n(n2u(step * (i + 1)))),
    resetsInMs: nextDayStart(await getNumber('daily_reset_hour_utc')) - Date.now()
  };
}

// El premio de hoy, como lo espera lib/rewards.js. Su número es la fecha: 20270101.
const streakRef = (key) => Number(key.replaceAll('-', ''));
async function streakPrize(userId, refId) {
  const s = await streakState(userId);
  if (!s.enabled) throw badRequest('La racha diaria no está disponible ahora', 'STREAK_OFF');
  if (s.claimed) throw badRequest('Ya recibiste el premio de hoy. Vuelve mañana', 'STREAK_DONE');
  if (Number(refId) !== streakRef(s.key)) throw badRequest('Ha empezado otro día. Vuelve a tocar el premio', 'NOT_PENDING');
  return { id: streakRef(s.key), key: s.key, day: s.day, coins: n2u(s.rewards[s.day - 1]), label: `Racha diaria, día ${s.day}` };
}

// Usar dentro de db.tx() con el usuario bloqueado.
async function payStreak(userId, prize) {
  await db.run('INSERT INTO streak_days (user_id, day_key, day, coins) VALUES (?, ?, ?, ?)', [userId, prize.key, prize.day, prize.coins]);
  await credit(userId, 'streak', prize.coins, { currency: 'CPZ', refType: 'streak', refId: prize.day, description: prize.label });
}

module.exports = { KINDS, listFor, start, finish, payStarted, resolve, streakState, streakRef, streakPrize, payStreak };
