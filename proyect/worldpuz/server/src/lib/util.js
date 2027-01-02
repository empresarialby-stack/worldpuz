// Utilidades compartidas. El dinero se maneja en ENTEROS de 1e4 unidades
// (0.0001 USDT) para garantizar una contabilidad exacta sin errores de coma flotante.
const crypto = require('crypto');

const U = 10000;
const n2u = (n) => Math.round(Number(n || 0) * U);   // USDT (float) -> unidades
const u2n = (u) => Math.round(Number(u || 0)) / U;  // unidades -> USDT (float)

// Clave de día según la hora de reinicio diario configurada (UTC).
function dayKey(resetHour = 0) {
  const d = new Date(Date.now() - Number(resetHour || 0) * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

// Momento (ms) en que empieza el siguiente día de juego.
const nextDayStart = (resetHour = 0) => Date.parse(`${dayKey(resetHour)}T00:00:00Z`) + (24 + Number(resetHour || 0)) * 3600 * 1000;

function dayDiff(a, b) {
  // días enteros entre dos claves YYYY-MM-DD
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function refCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[crypto.randomInt(chars.length)];
  return s;
}

function token(len = 24) {
  return crypto.randomBytes(len).toString('hex');
}

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''));
const isUsername = (s) => /^[a-zA-Z0-9_]{3,20}$/.test(String(s || ''));
// Nombres que harían creer que quien escribe es del equipo.
const isReservedName = (s) => /^_*(admin|administra|soporte|support|moderador|worldpuz|oficial|official|sistema)/i.test(String(s || ''));
// Una dirección de TON lleva dos bytes de control (CRC-16): así se detecta cualquier letra mal copiada.
function isTonAddress(text) {
  if (!/^[EU]Q[\w-]{46}$/.test(text)) return false;
  const b = Buffer.from(text, 'base64url');
  let crc = 0;
  for (const byte of b.subarray(0, 34)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1)) & 0xffff;
  }
  return b.length === 36 && b.readUInt16BE(34) === crc;
}
const isUrlSafeAddress = {
  TRC20: (s) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(s || '').trim()),
  BEP20: (s) => /^0x[a-fA-F0-9]{40}$/.test(String(s || '').trim()),
  ERC20: (s) => /^0x[a-fA-F0-9]{40}$/.test(String(s || '').trim()),
  TON: (s) => isTonAddress(String(s || '').trim())
};

function maskUsername(name) {
  const s = String(name || '');
  if (s.length <= 3) return s + '***';
  return s.slice(0, 3) + '***';
}

const PALETTE = ['#22e06b', '#ffb347', '#4aa8ff', '#ff5f8f', '#b07cff', '#35d0c8', '#ffd166', '#ff7a59'];

function avatarColor(seed) {
  let h = 0;
  for (const c of String(seed || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

// Dirección pública de la foto de un usuario, o null. La versión cambia con cada foto.
const photoUrl = (id, version) => (version ? `/api/photos/${id}?v=${version}` : null);

function badRequest(msg, code) {
  const e = new Error(msg);
  e.status = 400;
  if (code) e.code = code;
  return e;
}

module.exports = { U, n2u, u2n, dayKey, nextDayStart, dayDiff, shuffle, refCode, token, isEmail, isUsername, isReservedName, isUrlSafeAddress, isTonAddress, maskUsername, avatarColor, photoUrl, badRequest };
