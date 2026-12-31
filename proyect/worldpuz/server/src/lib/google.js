const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const cfg = require('../config');

// Comprueba la credencial que entrega el botón de Google: firmada por Google, emitida para
// esta web, sin caducar y con el correo verificado. Devuelve { sub, email } o null.
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let certs = { keys: [], until: 0, asked: 0 };

async function googleKey(kid) {
  const find = () => certs.keys.find(k => k.kid === kid);
  // Google cambia sus claves cada cierto tiempo. Una desconocida se busca como mucho cada 30 segundos.
  if (Date.now() > certs.until || (!find() && Date.now() - certs.asked > 30000)) {
    const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`Google respondió ${res.status}`);
    const { keys } = await res.json();
    const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600;
    certs = { keys, until: Date.now() + age * 1000, asked: Date.now() };
  }
  const jwk = find();
  return jwk ? crypto.createPublicKey({ key: jwk, format: 'jwk' }) : null;
}

async function verifyGoogle(credential) {
  // Sin nuestro ID de cliente no se puede saber si la credencial se emitió para esta web.
  if (!cfg.googleClientId || typeof credential !== 'string' || credential.length > 5000) return null;
  const kid = jwt.decode(credential, { complete: true })?.header?.kid;
  if (!kid) return null;
  let key;
  try { key = await googleKey(kid); } catch (e) {
    console.error('[worldpuz] claves de Google:', e.message);
    throw Object.assign(new Error('No se pudo hablar con Google. Inténtalo de nuevo en un momento.'), { status: 503, expose: true });
  }
  if (!key) return null;
  try {
    const info = jwt.verify(credential, key, {
      algorithms: ['RS256'], audience: cfg.googleClientId, issuer: ['https://accounts.google.com', 'accounts.google.com'], clockTolerance: 60
    });
    if (!info.sub || !info.email || info.email_verified !== true) return null;
    return { sub: String(info.sub), email: String(info.email).toLowerCase() };
  } catch { return null; }
}

module.exports = { verifyGoogle };
