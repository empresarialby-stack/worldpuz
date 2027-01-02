const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { badRequest, token } = require('./util');

// La web dentro de Telegram. Telegram firma con el token del bot quién abre la mini app (initData), y eso
// sustituye a la contraseña. https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
const MAX_AGE_S = 24 * 3600;
const ready = () => cfg.telegramBotToken !== '';
const info = () => (ready() ? { url: cfg.telegramAppUrl, video: cfg.adsgramBlockId !== '' } : null);

// Devuelve { id, name, start } o lanza un error si los datos no los firmó Telegram o son viejos.
function readInitData(initData) {
  if (!ready()) throw badRequest('La entrada desde Telegram todavía no está activa', 'TELEGRAM_OFF');
  const fields = new URLSearchParams(String(initData || '').slice(0, 8192));
  const given = Buffer.from(fields.get('hash') || '', 'hex');
  fields.delete('hash');
  const text = [...fields].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(cfg.telegramBotToken).digest();
  const good = crypto.createHmac('sha256', key).update(text).digest();
  let user;
  try { user = JSON.parse(fields.get('user')); } catch { /* se rechaza abajo */ }
  const age = Date.now() / 1000 - Number(fields.get('auth_date'));
  if (given.length !== good.length || !crypto.timingSafeEqual(given, good) || !Number.isSafeInteger(user?.id) || user.id <= 0 || user.is_bot) {
    throw badRequest('Telegram no confirmó tu cuenta. Cierra la aplicación y vuelve a abrirla.', 'TELEGRAM_INVALID');
  }
  if (!(age > -300 && age < MAX_AGE_S)) throw badRequest('La sesión de Telegram caducó. Cierra la aplicación y vuelve a abrirla.', 'TELEGRAM_OLD');
  return { id: String(user.id), name: String(user.username || ''), start: fields.get('start_param') || '' };
}

// Pases de un solo uso para seguir con la misma cuenta al otro lado: 'telegram' une la cuenta de Telegram
// a la de la web; 'web' abre en el navegador la sesión de la mini app. Se guarda solo su resumen.
const PASS_MINUTES = 10;
const sha = (text) => crypto.createHash('sha256').update(String(text || '')).digest('hex');
const now = () => new Date().toISOString();

async function newPass(userId, target) {
  const pass = token(16);
  await db.run('DELETE FROM login_passes WHERE expires_at < ? OR (user_id = ? AND target = ?)', [now(), userId, target]);
  await db.run('INSERT INTO login_passes (pass, user_id, target, expires_at) VALUES (?, ?, ?, ?)', [sha(pass), userId, target, new Date(Date.now() + PASS_MINUTES * 60000).toISOString()]);
  return pass;
}

// De quién es, sin gastarlo.
const passOwner = (pass, target) => db.get(`SELECT u.id, u.username FROM login_passes p JOIN users u ON u.id = p.user_id AND u.status = 'active'
  WHERE p.pass = ? AND p.target = ? AND p.expires_at > ?`, [sha(pass), target, now()]);

async function usePass(pass, target) {
  const row = await db.get('DELETE FROM login_passes WHERE pass = ? AND target = ? AND expires_at > ? RETURNING user_id', [sha(pass), target, now()]);
  const user = row && await db.get("SELECT id, username FROM users WHERE id = ? AND status = 'active'", [row.user_id]);
  if (!user) throw badRequest('Ese enlace ya no vale. Pide otro.', 'PASS_EXPIRED');
  return user;
}

module.exports = { ready, info, readInitData, newPass, passOwner, usePass };
