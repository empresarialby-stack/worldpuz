const db = require('../db');
const fs = require('fs/promises');
const path = require('path');
const { UPLOADS_DIR } = require('../paths');
const { u2n, badRequest, photoUrl } = require('./util');
const { ensureWallet, lockUser, debit } = require('./ledger');
const { disconnectUser } = require('../ws');
const { activePlan, changeView } = require('./plans');
const { kindOf } = require('./files');

// Desde cuándo puede volver a cambiar su nombre, o null si ya puede.
const NAME_DAYS = 7;
function nameChangeFrom(changedAt) {
  const from = changedAt ? Date.parse(changedAt) + NAME_DAYS * 24 * 3600000 : 0;
  return from > Date.now() ? new Date(from).toISOString() : null;
}

// Usuario tal como lo consume el frontend.
async function getUserFull(userId) {
  const u = await db.get('SELECT id, username, email, avatar_color, ref_code, referred_by, status, created_at, google_sub, telegram_id, photo_version, username_changed_at, password_hash IS NOT NULL AS has_password FROM users WHERE id = ?', [userId]);
  if (!u) return null;
  const plan = await activePlan(userId);
  return {
    id: u.id, username: u.username, email: u.email, avatarColor: u.avatar_color, photo: photoUrl(u.id, u.photo_version),
    refCode: u.ref_code, referredBy: u.referred_by, status: u.status, createdAt: u.created_at,
    googleLinked: !!u.google_sub, telegramLinked: !!u.telegram_id, telegramId: u.telegram_id, hasPassword: u.has_password, nameChangeFrom: nameChangeFrom(u.username_changed_at),
    level: plan ? plan.level : 0,
    plan: plan ? { id: plan.id, name: plan.name, level: plan.level, expiresAt: plan.expires_at, puzzlesPerDay: plan.puzzles_per_day, change: changeView(plan) } : null
  };
}

async function getWallet(userId) {
  await ensureWallet(userId);
  const w = await db.get('SELECT * FROM wallets WHERE user_id = ?', [userId]);
  return {
    available: u2n(w.available_usdt),
    pending: u2n(w.pending_usdt),
    totalDeposited: u2n(w.total_deposited_usdt),
    totalWithdrawn: u2n(w.total_withdrawn_usdt),
    coins: u2n(w.available_coins),
    totalEarned: u2n(w.total_earned_coins),
    totalBonus: u2n(w.total_bonus_coins)
  };
}

// Elimina a un usuario: borra sus datos personales y su acceso, y su nombre y correo quedan
// libres. La fila sigue como «eliminado#id» (nadie puede registrar ese nombre) para que los
// depósitos, retiros y movimientos ya hechos sigan cuadrando.
async function deleteUser(userId) {
  const images = await db.tx(async () => {
    const u = await lockUser(userId);
    if (!u || u.status === 'deleted') throw Object.assign(new Error('Usuario no encontrado'), { status: 404 });
    const open = await db.get(`SELECT (SELECT COUNT(*) FROM deposits WHERE user_id = ? AND status = 'pending')
      + (SELECT COUNT(*) FROM withdrawals WHERE user_id = ? AND status NOT IN ('completed', 'rejected')) AS c`, [u.id, u.id]);
    if (open.c > 0) throw badRequest('Tiene depósitos o retiros por resolver. Atiéndelos en Finanzas y vuelve a intentarlo', 'PENDING_MONEY');

    const w = await db.get('SELECT available_coins, available_usdt FROM wallets WHERE user_id = ?', [u.id]);
    for (const [currency, amount] of [['CPZ', w?.available_coins], ['USDT', w?.available_usdt]]) {
      if (amount > 0) await debit(u.id, 'admin_adjustment', amount, { currency, description: 'Cuenta eliminada' });
    }
    await db.run("UPDATE user_plans SET status = 'expired', change = NULL, change_at = NULL WHERE user_id = ? AND status = 'active'", [u.id]);
    await db.run("UPDATE game_sessions SET status = 'expired' WHERE user_id = ? AND status = 'active'", [u.id]);
    await db.run("DELETE FROM referral_bonuses WHERE status = 'pending' AND (referrer_id = ? OR referee_id = ?)", [u.id, u.id]);
    await db.run('DELETE FROM referrals WHERE referrer_id = ? OR referee_id = ?', [u.id, u.id]);
    await db.run('UPDATE users SET referred_by = NULL WHERE referred_by = ?', [u.id]);
    await db.run('DELETE FROM login_passes WHERE user_id = ?', [u.id]);
    await db.run('DELETE FROM user_devices WHERE user_id = ?', [u.id]); // su teléfono queda libre
    await db.run("DELETE FROM task_claims WHERE user_id = ? AND status <> 'paid'", [u.id]);
    await db.run("UPDATE task_claims SET answer = '', note = '' WHERE user_id = ?", [u.id]); // su usuario en las redes
    await db.run('DELETE FROM user_photos WHERE user_id = ?', [u.id]);
    await db.run('DELETE FROM notifications WHERE user_id = ?', [u.id]);
    await db.run('DELETE FROM activity_log WHERE user_id = ?', [u.id]);
    const files = await db.all(`SELECT m.image_path FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id
      WHERE t.user_id = ? AND m.image_path IS NOT NULL`, [u.id]);
    await db.run('DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE user_id = ?)', [u.id]);
    await db.run('DELETE FROM support_tickets WHERE user_id = ?', [u.id]);
    await db.run(`UPDATE users SET status = 'deleted', username = ?, email = NULL, password_hash = NULL, google_sub = NULL, telegram_id = NULL,
      register_ip = NULL, referred_by = NULL, bonus_spins = 0, photo_version = NULL, token_version = token_version + 1 WHERE id = ?`, [`eliminado#${u.id}`, u.id]);
    return files.map(f => f.image_path);
  });
  disconnectUser(userId);
  for (const f of images) await fs.unlink(path.join(UPLOADS_DIR, 'support', path.basename(f))).catch(() => {});
}

// Guarda la foto (o la quita con null). El tipo se decide por el contenido, no por el nombre.
async function setPhoto(userId, data) {
  let mime = null;
  if (data) {
    if (data.length > 600 * 1024) throw badRequest('La foto pesa demasiado. Prueba con otra más pequeña');
    mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[kindOf(data)];
    if (!mime) throw badRequest('Ese archivo no es una foto válida. Usa JPG, PNG o WebP');
  }
  await db.tx(async () => {
    if (mime) await db.run(`INSERT INTO user_photos (user_id, mime, data) VALUES (?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data`, [userId, mime, data]);
    else await db.run('DELETE FROM user_photos WHERE user_id = ?', [userId]);
    await db.run('UPDATE users SET photo_version = ? WHERE id = ?', [mime ? Date.now().toString(36) : null, userId]);
  });
}

module.exports = { nameChangeFrom, setPhoto, getUserFull, getWallet, deleteUser };
