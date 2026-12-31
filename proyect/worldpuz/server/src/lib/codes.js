const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { badRequest, token } = require('./util');
const { mailReady, sendCode } = require('./mailer');
const { isOn } = require('./settings');

// Código de 6 números que llega al correo antes de crear o vincular una cuenta. Lo que se iba a
// hacer espera en `payload` hasta que el código es correcto. El navegador solo recibe un ticket.
const MINUTES = 10; // también lo dice el correo, en tools/gmail-codigos.gs
const TRIES = 5;
const WAIT_MS = 60 * 1000;
const PER_HOUR = 5; // códigos a un mismo correo

const codeNeeded = async () => mailReady() && await isOn('email_code');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const hashCode = (ticket, code) => crypto.createHmac('sha256', cfg.jwtSecret).update(`${ticket}.${code}`).digest('hex');
const iso = (ms) => new Date(ms).toISOString();
const view = (ticket, email) => ({ codeRequired: true, ticket, email, minutes: MINUTES, waitSeconds: WAIT_MS / 1000 });

// Apunta el envío antes de mandarlo, para que varias peticiones a la vez no pasen del límite.
async function reserve(email) {
  await db.tx(async () => {
    await db.query('SELECT pg_advisory_xact_lock(742028, hashtext(?))', [email]);
    const { c } = await db.get('SELECT COUNT(*) AS c FROM email_sends WHERE email = ? AND at > ?', [email, iso(Date.now() - 3600000)]);
    if (c >= PER_HOUR) throw Object.assign(new Error('Ya enviamos varios códigos a ese correo. Espera una hora y vuelve a probar.'), { status: 429, code: 'TOO_MANY' });
    await db.run('INSERT INTO email_sends (email, at) VALUES (?, ?)', [email, iso(Date.now())]);
  });
}

const newCode = () => String(crypto.randomInt(1e6)).padStart(6, '0');

async function askCode(kind, email, payload) {
  const old = iso(Date.now() - 24 * 3600000);
  await db.run('DELETE FROM email_codes WHERE expires_at < ?', [old]);
  await db.run('DELETE FROM email_sends WHERE at < ?', [old]);
  await reserve(email);
  const [ticket, code, now] = [token(), newCode(), Date.now()];
  await sendCode(email, code);
  await db.run('INSERT INTO email_codes (ticket, kind, email, payload, code, sent_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [sha(ticket), kind, email, JSON.stringify(payload), hashCode(ticket, code), iso(now), iso(now + MINUTES * 60000)]);
  return view(ticket, email);
}

const EXPIRED = () => badRequest('Ese código ya no vale. Vuelve a empezar para recibir otro.', 'CODE_EXPIRED');

async function resendCode(ticket) {
  const row = await db.get('SELECT * FROM email_codes WHERE ticket = ?', [sha(String(ticket || ''))]);
  if (!row) throw EXPIRED();
  if (Date.now() - Date.parse(row.sent_at) < WAIT_MS) throw badRequest('Espera un minuto antes de pedir otro código', 'WAIT');
  await reserve(row.email);
  const [code, now] = [newCode(), Date.now()];
  await sendCode(row.email, code);
  await db.run('UPDATE email_codes SET code = ?, tries = 0, sent_at = ?, expires_at = ? WHERE ticket = ?',
    [hashCode(ticket, code), iso(now), iso(now + MINUTES * 60000), row.ticket]);
  return view(ticket, row.email);
}

// Devuelve { kind, payload } una sola vez. Cada intento se cuenta antes de mirar el código.
async function useCode(ticket, code) {
  const id = sha(String(ticket || ''));
  const row = await db.get(`UPDATE email_codes SET tries = tries + 1 WHERE ticket = ? AND tries < ? AND expires_at > ? RETURNING code, tries`, [id, TRIES, iso(Date.now())]);
  if (!row) throw EXPIRED();
  const given = hashCode(ticket, String(code || '').replace(/\s/g, ''));
  if (!crypto.timingSafeEqual(Buffer.from(given), Buffer.from(row.code))) {
    const left = TRIES - row.tries;
    throw left > 0 ? badRequest(`El código no es correcto. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`, 'CODE_WRONG') : EXPIRED();
  }
  const done = await db.get('DELETE FROM email_codes WHERE ticket = ? RETURNING kind, payload', [id]);
  if (!done) throw EXPIRED();
  return { kind: done.kind, payload: JSON.parse(done.payload) };
}

module.exports = { codeNeeded, askCode, resendCode, useCode };
