const net = require('net');

// Protección contra abusos. Los contadores viven en memoria: la API corre en un solo servidor.

// RATE_LIMIT_SCALE sube los límites para la prueba integral, que hace en un minuto lo de cientos de personas.
const SCALE = Math.max(1, Number(process.env.RATE_LIMIT_SCALE) || 1);

// En Render todo entra por Cloudflare, que escribe la dirección real en esta cabecera (y borra la
// que mande el visitante). En otro servidor no se puede confiar en ella.
function clientIp(req) {
  const cf = process.env.RENDER ? req.headers['cf-connecting-ip'] : null;
  if (cf && net.isIP(cf)) return cf;
  // El WebSocket no pasa por Express: aquí se lee lo que añadió el último proxy, igual que en req.ip.
  return req.ip || String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || 'unknown';
}

function counter(windowMs) {
  const hits = new Map();
  setInterval(() => { for (const [k, r] of hits) if (Date.now() - r.start > windowMs) hits.delete(k); }, windowMs).unref();
  return {
    add(key) {
      let r = hits.get(key);
      if (!r || Date.now() - r.start > windowMs) { r = { count: 0, start: Date.now() }; hits.set(key, r); }
      return ++r.count;
    },
    undo(key) { const r = hits.get(key); if (r && --r.count <= 0) hits.delete(key); },
    clear: (key) => hits.delete(key)
  };
}

const tooMany = (message) => Object.assign(new Error(message), { status: 429, code: 'TOO_MANY' });

// Límite por visitante o, con by: 'user', por cuenta (después de auth).
function rateLimit({ windowMs = 15 * 60 * 1000, max = 40, by = 'ip', message = 'Demasiadas solicitudes. Intenta más tarde.' } = {}) {
  const hits = counter(windowMs);
  const check = (req) => { if (hits.add(by === 'user' ? req.userId : req.ip) > max * SCALE) throw tooMany(message); };
  return Object.assign((req, res, next) => { check(req); next(); }, { check });
}

// Intentos de contraseña: 10 por cuenta desde un mismo sitio y 50 entre todos, cada 15 minutos.
// Se cuentan antes de comprobar la contraseña, para que no sirva mandar muchas a la vez.
function loginGuard() {
  const pairs = counter(15 * 60 * 1000);
  const accounts = counter(15 * 60 * 1000);
  return {
    take(ip, account) {
      if (pairs.add(`${ip} ${account}`) > 10 || accounts.add(account) > 50) throw tooMany('Demasiados intentos con esta cuenta. Espera 15 minutos y vuelve a probar.');
    },
    ok(ip, account) { pairs.clear(`${ip} ${account}`); accounts.undo(account); }
  };
}

module.exports = { clientIp, rateLimit, loginGuard };
