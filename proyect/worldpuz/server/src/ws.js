const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const cfg = require('./config');
const { adminFromToken, sessionUser } = require('./middleware');

let wss = null;
const clients = new Map(); // ws -> userId | null (invitados reciben eventos públicos)
const admins = new Map();  // ws -> token de su sesión de administración

function init(server) {
  wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('error', (e) => console.error('[worldpuz] websocket', e.message));

  wss.on('connection', async (ws, req) => {
    let uid = null;
    let payload = null;
    try {
      const token = new URL(req.url, 'http://localhost').searchParams.get('token');
      if (token) {
        payload = jwt.verify(token, cfg.jwtSecret);
        if (payload.role === 'admin') { uid = 'admin'; admins.set(ws, token); }
      }
    } catch (_) { uid = null; }
    clients.set(ws, uid);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => { clients.delete(ws); admins.delete(ws); });
    ws.on('error', () => { try { ws.terminate(); } catch (_) {} clients.delete(ws); admins.delete(ws); });
    if (payload && !uid) {
      const user = await sessionUser(payload).catch(() => null);
      if (user && clients.has(ws)) { uid = String(user.id); clients.set(ws, uid); }
    }
    if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'hello', payload: { connected: true, authed: !!uid } }));
  });

  // Heartbeat: cierra conexiones muertas.
  const interval = setInterval(() => {
    if (!wss) return;
    for (const ws of clients.keys()) {
      if (!ws.isAlive) { try { ws.terminate(); } catch (_) {} clients.delete(ws); admins.delete(ws); continue; }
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

// Corta las conexiones de un usuario cuya sesión ya no vale. Su web lo comprueba y sale.
function disconnectUser(userId) {
  for (const [ws, uid] of clients) if (uid === String(userId)) ws.close();
}

// Todas las cuentas de usuario conectadas (ni visitantes ni administradores).
function sendToUsers(type, payload) {
  for (const uid of new Set(clients.values())) if (uid && uid !== 'admin') sendToUser(uid, type, payload);
}

// A cada administrador conectado, lo que build(admin) devuelva (null: nada). La sesión y los
// permisos se leen en cada envío, así un cambio de permisos vale al momento.
async function sendToAdmins(type, build) {
  await Promise.all([...admins].map(async ([ws, token]) => {
    const admin = await adminFromToken(token);
    if (!admin) return ws.close();
    const payload = build(admin);
    if (payload && ws.readyState === 1) ws.send(JSON.stringify({ type, payload }));
  }));
}

function close() {
  for (const ws of clients.keys()) ws.close(1001);
}

module.exports = { init, close, broadcast, sendToUser, sendToUsers, sendToAdmins, disconnectUser };
