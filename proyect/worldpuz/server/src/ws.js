const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const cfg = require('./config');

let wss = null;
const clients = new Map(); // ws -> userId | null (invitados reciben eventos públicos)

function init(server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    let uid = null;
    try {
      const token = new URL(req.url, 'http://localhost').searchParams.get('token');
      if (token) {
        const payload = jwt.verify(token, cfg.jwtSecret);
        uid = payload.role === 'admin' ? 'admin' : String(payload.sub);
      }
    } catch (_) { uid = null; }
    clients.set(ws, uid);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => { try { ws.terminate(); } catch (_) {} clients.delete(ws); });
    if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'hello', payload: { connected: true, authed: !!uid } }));
  });

  // Heartbeat: cierra conexiones muertas.
  const interval = setInterval(() => {
    if (!wss) return;
    for (const ws of clients.keys()) {
      if (!ws.isAlive) { try { ws.terminate(); } catch (_) {} clients.delete(ws); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch (_) {}
    }
  }, 30000);
  interval.unref();
}

function broadcast(type, payload) {
  if (!wss) return;
  const msg = JSON.stringify({ type, payload });
  for (const ws of clients.keys()) {
    if (ws.readyState === 1) { try { ws.send(msg); } catch (_) {} }
  }
}

function sendToUser(userId, type, payload) {
  if (!wss) return;
  const msg = JSON.stringify({ type, payload });
  const target = String(userId);
  for (const [ws, uid] of clients) {
    if (ws.readyState === 1 && uid === target) { try { ws.send(msg); } catch (_) {} }
  }
}

// Todas las cuentas de usuario conectadas (ni visitantes ni administradores).
function sendToUsers(type, payload) {
  for (const uid of new Set(clients.values())) if (uid && uid !== 'admin') sendToUser(uid, type, payload);
}

module.exports = { init, broadcast, sendToUser, sendToUsers };
