const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../../db');
const { allow } = require('../../middleware');
const { n2u, u2n, photoUrl, badRequest, dayKey } = require('../../lib/util');
const { credit, debit, lockUser } = require('../../lib/ledger');
const { getNumber } = require('../../lib/settings');
const { notify, audit } = require('../../lib/activity');
const { changeView } = require('../../lib/plans');
const { accrueUser, describe, date } = require('../../lib/profit');
const { sharedWith } = require('../../lib/devices');
const { deleteUser, setPhoto } = require('../../lib/users');
const { touch } = require('../../lib/live');
const { disconnectUser } = require('../../ws');
const { publish } = require('../../lib/events');
const { tellAfter } = require('../../lib/admin-events');

const router = express.Router();
router.use(tellAfter(() => 'users')); // las demás pantallas abiertas se ponen al día

async function userRow(u) {
  const w = await db.get('SELECT * FROM wallets WHERE user_id = ?', [u.id]);
  const plan = await db.get(`
    SELECT p.name, p.level, up.expires_at FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active' ORDER BY up.id DESC LIMIT 1`, [u.id]);
  const referrer = await db.get('SELECT username FROM users WHERE id = ?', [u.referred_by || 0]);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    refCode: u.ref_code,
    status: u.status,
    photo: photoUrl(u.id, u.photo_version),
    createdAt: u.created_at,
    registerIp: u.register_ip,
    googleLinked: !!u.google_sub, telegramLinked: !!u.telegram_id,
    deviceFree: u.device_free,
    sharedWith: await sharedWith(u.id),
    referredBy: referrer ? referrer.username : null,
    level: plan ? plan.level : 0,
    plan: plan ? `${plan.name} (N${plan.level})` : null,
    planExpires: plan ? plan.expires_at : null,
    available: w ? u2n(Number(w.available_usdt)) : 0,
    coins: w ? u2n(w.available_coins) : 0,
    totalEarned: w ? u2n(w.total_earned_coins) : 0,
    totalDeposited: w ? u2n(Number(w.total_deposited_usdt)) : 0,
    totalWithdrawn: w ? u2n(Number(w.total_withdrawn_usdt)) : 0
  };
}

router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  let rows;
  if (q) {
    rows = await db.all(`SELECT * FROM users WHERE status <> 'deleted' AND (username ILIKE ? OR email ILIKE ? OR id::text = ?) ORDER BY id DESC LIMIT 100`,
      [`%${q}%`, `%${q}%`, q]);
  } else if (status) {
    rows = await db.all("SELECT * FROM users WHERE status = ? AND status <> 'deleted' ORDER BY id DESC LIMIT 200", [status]);
  } else {
    rows = await db.all("SELECT * FROM users WHERE status <> 'deleted' ORDER BY id DESC LIMIT 200");
  }
  res.json(await Promise.all(rows.map(userRow)));
});

// Todas las rutas de un usuario pasan por aquí: uno eliminado ya no existe para el panel.
router.param('id', async (req, res, next, id) => {
  try {
    req.target = await db.get("SELECT * FROM users WHERE id = ? AND status <> 'deleted'", [Number(id) || 0]);
    if (!req.target) return res.status(404).json({ error: 'Usuario no encontrado' });
    next();
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res) => {
  const u = req.target;
  const base = await userRow(u);
  base.transactions = (await db.all('SELECT type, currency, amount_usdt, balance_after_usdt, description, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50', [u.id]))
    .map(t => ({ type: t.type, currency: t.currency, amount: u2n(Number(t.amount_usdt)), balanceAfter: u2n(Number(t.balance_after_usdt)), description: t.description, createdAt: t.created_at }));
  base.plans = await db.all(`SELECT p.name, p.level, up.status, up.started_at, up.expires_at FROM user_plans up JOIN plans p ON p.id = up.plan_id WHERE up.user_id = ? ORDER BY up.id DESC`, [u.id]);
  const active = await db.get(`SELECT up.*, p.name, p.price_usdt FROM user_plans up JOIN plans p ON p.id = up.plan_id WHERE up.user_id = ? AND up.status = 'active'`, [u.id]);
  base.currentPlan = active ? {
    planId: active.plan_id, name: active.name, price: u2n(active.price_usdt), startedAt: active.started_at, expiresAt: active.expires_at,
    puzzlesPerDay: active.puzzles_per_day, rewardCoins: u2n(active.reward_coins), dailyCoins: u2n(active.daily_coins), assigned: !!active.assigned, change: changeView(active)
  } : null;
  const refs = await db.get('SELECT COUNT(*) AS c FROM referrals WHERE referrer_id = ?', [u.id]);
  const pzs = await db.get('SELECT COUNT(*) AS c FROM game_results WHERE user_id = ?', [u.id]);
  base.referrals = Number(refs.c);
  base.puzzles = Number(pzs.c);
  res.json(base);
});

router.post('/:id/suspend', async (req, res) => {
  await db.run("UPDATE users SET status = 'suspended' WHERE id = ? AND status <> 'deleted'", [req.params.id]);
  disconnectUser(req.params.id);
  await notify(req.params.id, 'Cuenta suspendida', 'Tu cuenta ha sido suspendida. Contacta con soporte.', 'account');
  await publish(); // sale de las clasificaciones
  await audit(req.adminId, req.adminName, 'suspend_user', 'user', req.params.id, '');
  res.json({ ok: true });
});

router.post('/:id/reactivate', async (req, res) => {
  await db.run("UPDATE users SET status = 'active' WHERE id = ? AND status <> 'deleted'", [req.params.id]);
  await notify(req.params.id, 'Cuenta reactivada', 'Tu cuenta vuelve a estar activa. ¡Bienvenido de nuevo!', 'account');
  await publish();
  await audit(req.adminId, req.adminName, 'reactivate_user', 'user', req.params.id, '');
  res.json({ ok: true });
});

// Ajuste manual de saldo (siempre registrado en el libro mayor).
router.post('/:id/adjust', allow('balances'), async (req, res) => {
  const amount = Number(req.body?.amount);
  const reason = String(req.body?.reason || '').trim();
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e6 || n2u(amount) === 0) throw badRequest('Cantidad de ajuste inválida');
  const currency = req.body?.currency === 'CPZ' ? 'CPZ' : 'USDT';
  if (!reason) throw badRequest('Indica el motivo del ajuste');
  const u = req.target;
  const amountU = n2u(amount);
  const balanceAfter = amountU > 0
    ? await credit(u.id, 'admin_adjustment', amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` })
    : await debit(u.id, 'admin_adjustment', -amountU, { currency, refType: 'admin', refId: req.adminId, description: `Ajuste administrativo: ${reason}` });
  await notify(u.id, 'Saldo ajustado', `${amount > 0 ? '+' : ''}${amount.toFixed(2)} ${currency}: ${reason}`, 'account');
  await audit(req.adminId, req.adminName, 'adjust_balance', 'user', u.id, { amount, currency, reason });
  res.json({ ok: true, balanceAfter: u2n(balanceAfter) });
});

// Condiciones de un plan para un usuario concreto. `from` es cuándo empiezan a valer.
function readTerms(b, from) {
  const puzzlesPerDay = Number(b.puzzlesPerDay), reward = Number(b.rewardCoins), daily = Number(b.dailyCoins), expires = Date.parse(b.expiresAt);
  if (!Number.isInteger(puzzlesPerDay) || puzzlesPerDay < 0 || puzzlesPerDay > 1000) throw badRequest('Puzzles diarios inválidos');
  if (![reward, daily].every(n => Number.isFinite(n) && n >= 0 && n <= 1e6)) throw badRequest('Escribe los CPZ por puzzle y al día');
  if (!(expires > from) || expires > Date.now() + 5 * 365 * 86400000) throw badRequest('El plan debe terminar después de empezar a aplicarse', 'BAD_END');
  return { puzzlesPerDay, rewardU: n2u(reward), dailyU: n2u(daily), expiresAt: new Date(expires).toISOString() };
}

// Poner un plan a quien no tiene. Empieza ya y no se cobra; por eso pide también permiso de saldos.
router.post('/:id/plan/assign', allow('plans'), allow('balances'), async (req, res) => {
  const u = req.target;
  const b = req.body || {};
  const reason = String(b.reason || '').trim().slice(0, 200);
  if (!reason) throw badRequest('Escribe el motivo: el usuario lo verá en el aviso');
  await accrueUser(u.id); // si su plan ya venció, aquí se cierra
  const { plan, terms } = await db.tx(async () => {
    await lockUser(u.id);
    if (await db.get("SELECT 1 AS x FROM user_plans WHERE user_id = ? AND status = 'active'", [u.id])) throw badRequest('Este usuario ya tiene un plan. Ajústalo', 'HAS_PLAN');
    const plan = await db.get('SELECT id, name FROM plans WHERE id = ? AND archived = 0', [Number(b.planId) || 0]);
    if (!plan) throw badRequest('Ese plan no existe');
    const terms = readTerms(b, Date.now());
    await db.run(`INSERT INTO user_plans (user_id, plan_id, started_at, expires_at, last_accrual_day, status, puzzles_per_day, reward_coins, daily_coins, assigned)
                  VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, 1)`,
      [u.id, plan.id, new Date().toISOString(), terms.expiresAt, dayKey(await getNumber('daily_reset_hour_utc')), terms.puzzlesPerDay, terms.rewardU, terms.dailyU]);
    return { plan, terms };
  });
  await notify(u.id, `Ya tienes el plan ${plan.name}`, `${describe(terms)}. Motivo: ${reason}`, 'payment');
  touch(u.id);
  await audit(req.adminId, req.adminName, 'assign_plan', 'user', u.id, { plan: plan.name, ...terms, reason });
  res.json({ ok: true });
});

// Quitar o ajustar el plan de un usuario. Nunca de golpe: se le avisa y se aplica pasados los días.
const MAX_NOTICE = 60;
router.post('/:id/plan', allow('plans'), async (req, res) => {
  const u = req.target;
  const b = req.body || {};
  const days = Number(b.noticeDays);
  const reason = String(b.reason || '').trim().slice(0, 200);
  if (!['remove', 'adjust'].includes(b.action)) throw badRequest('Elige si quitas o ajustas el plan');
  if (!Number.isInteger(days) || days < 1 || days > MAX_NOTICE) throw badRequest(`Avisa con entre 1 y ${MAX_NOTICE} días`, 'NOTICE');
  if (!reason) throw badRequest('Escribe el motivo: el usuario lo verá en el aviso');
  const at = new Date(Date.now() + days * 86400000).toISOString();
  const refundU = b.action === 'remove' ? n2u(b.refund) : 0;
  if (!(refundU >= 0) || refundU > n2u(1e6)) throw badRequest('Devolución inválida');
  if (refundU > 0 && !req.admin.permissions.includes('balances')) throw badRequest('Tu cuenta no tiene permiso para devolver saldo', 'FORBIDDEN');
  await accrueUser(u.id);
  const { up, change } = await db.tx(async () => {
    const up = await db.get(`SELECT up.*, p.name FROM user_plans up JOIN plans p ON p.id = up.plan_id
      WHERE up.user_id = ? AND up.status = 'active' FOR UPDATE OF up`, [u.id]);
    if (!up) throw badRequest('Este usuario no tiene un plan activo', 'NO_PLAN');
    if (up.expires_at <= at) throw badRequest(`Su plan ya termina antes, el ${date(up.expires_at)}`, 'ENDS_BEFORE');
    let change = { action: 'remove', refundU, reason };
    if (b.action === 'adjust') {
      const plan = await db.get('SELECT id, name FROM plans WHERE id = ? AND (archived = 0 OR id = ?)', [Number(b.planId) || 0, up.plan_id]);
      if (!plan) throw badRequest('Ese plan no existe');
      change = { action: 'adjust', planId: plan.id, planName: plan.name, ...readTerms(b, Date.parse(at)), refundU: 0, reason };
    }
    await db.run('UPDATE user_plans SET change = ?, change_at = ?, change_warned = ? WHERE id = ?', [JSON.stringify(change), at, days === 1 ? 1 : 0, up.id]);
    return { up, change };
  });
  if (change.action === 'remove') await notify(u.id, `Tu plan se retira el ${date(at)}`, `${up.name} sigue igual hasta ese día.${refundU > 0 ? ` Recibirás ${u2n(refundU).toFixed(2)} USDT de devolución.` : ''} Motivo: ${reason}`, 'payment');
  else await notify(u.id, `Tu plan cambia el ${date(at)}`, `Desde ese día tendrás ${change.planName}: ${describe(change)}. Motivo: ${reason}`, 'payment');
  touch(u.id);
  await audit(req.adminId, req.adminName, change.action === 'remove' ? 'schedule_plan_removal' : 'schedule_plan_change', 'user', u.id, { plan: up.name, at, ...change });
  res.json({ ok: true, at });
});

router.delete('/:id/plan', allow('plans'), async (req, res) => {
  const u = req.target;
  const r = await db.run("UPDATE user_plans SET change = NULL, change_at = NULL, change_warned = 0 WHERE user_id = ? AND status = 'active' AND change IS NOT NULL", [u.id]);
  if (!r.changes) throw badRequest('No hay ningún cambio pendiente', 'NO_CHANGE');
  await notify(u.id, 'Tu plan sigue como estaba', 'Se canceló el cambio que te habíamos avisado.', 'payment');
  touch(u.id);
  await audit(req.adminId, req.adminName, 'cancel_plan_change', 'user', u.id, '');
  res.json({ ok: true });
});

// Excepción a «una cuenta por teléfono», para quienes comparten uno.
router.post('/:id/device', async (req, res) => {
  const free = req.body?.free === true;
  await db.run('UPDATE users SET device_free = ? WHERE id = ?', [free, req.target.id]);
  await audit(req.adminId, req.adminName, free ? 'allow_shared_device' : 'forbid_shared_device', 'user', req.target.id, '');
  res.json({ ok: true });
});

// Quita una foto de perfil inapropiada.
router.delete('/:id/photo', async (req, res) => {
  const u = req.target;
  if (!u.photo_version) throw badRequest('Este usuario no tiene foto');
  await setPhoto(u.id, null);
  await notify(u.id, 'Se quitó tu foto de perfil', 'La administración la retiró. Puedes subir otra desde tu perfil.', 'account');
  touch(u.id);
  await publish();
  await audit(req.adminId, req.adminName, 'remove_photo', 'user', u.id, '');
  res.json({ ok: true });
});

// Contraseña nueva: cierra las sesiones que el usuario tenga abiertas.
router.post('/:id/password', allow('accounts'), async (req, res) => {
  const u = req.target;
  const password = String(req.body?.password || '');
  if (password.length < 8) throw badRequest('La contraseña debe tener al menos 8 caracteres');
  await db.run("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? AND status <> 'deleted'", [await bcrypt.hash(password, 10), u.id]);
  await notify(u.id, 'Contraseña cambiada', 'La administración puso una contraseña nueva a tu cuenta.', 'account');
  disconnectUser(u.id);
  await audit(req.adminId, req.adminName, 'reset_user_password', 'user', u.id, { username: u.username });
  res.json({ ok: true });
});

// No se puede deshacer, así que hay que repetir el nombre del usuario.
router.delete('/:id', allow('accounts'), async (req, res) => {
  const u = req.target;
  const referrer = await db.get('SELECT referrer_id AS id FROM referrals WHERE referee_id = ?', [u.id]);
  if (String(req.body?.confirm || '').trim().toLowerCase() !== u.username.toLowerCase()) throw badRequest('Escribe el nombre del usuario para confirmar', 'CONFIRM');
  await deleteUser(u.id);
  if (referrer) touch(referrer.id);
  await publish();
  await audit(req.adminId, req.adminName, 'delete_user', 'user', u.id, { username: u.username });
  res.json({ ok: true });
});

module.exports = router;
