const { WebSocketServer } = require('ws');
const { adminFromToken, sessionUser, verifyToken } = require('./middleware');
const { clientIp } = require('./lib/guard');

const MAX_PER_IP = 60; // conexiones abiertas a la vez desde un mismo sitio

let wss = null;
const clients = new Map(); // ws -> userId | null (invitados reciben eventos públicos)
const admins = new Map();  // ws -> token de su sesión de administración

function init(server) {
  wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('error', (e) => console.error('[worldpuz] websocket', e.message));

  wss.on('connection', (ws, req) => {
    const ip = clientIp(req);
    if ([...clients.keys()].filter(c => c.ip === ip).length >= MAX_PER_IP) return ws.close(1013);
    ws.ip = ip;
    clients.set(ws, null);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => { clients.delete(ws); admins.delete(ws); });
    ws.on('error', () => { try { ws.terminate(); } catch (_) {} clients.delete(ws); admins.delete(ws); });

    // La sesión llega en el primer mensaje, { token }: en la dirección quedaría en los registros del
    // servidor. Las pestañas con la web anterior aún la mandan en la dirección.
    let asked = false;
    const enter = async (token) => {
      if (asked) return;
      asked = true;
      await identify(ws, token).catch((e) => console.error('[worldpuz] websocket', e.message));
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'hello', payload: { connected: true, authed: !!clients.get(ws) } }));
    };
    ws.on('message', (data) => { try { enter(String(JSON.parse(data).token || '')); } catch (_) { /* mensaje sin sentido */ } });
    let old = null;
    try { old = new URL(req.url, 'http://localhost').searchParams.get('token'); } catch (_) { /* sin sesión */ }
    if (old) enter(old);
  });

  // De quién es la conexión. Con una sesión que no vale queda como visitante.
  async function identify(ws, token) {
    let payload;
    try { payload = verifyToken(token); } catch (_) { return; }
    const id = payload.role === 'admin' ? (await adminFromToken(token)) && 'admin' : (await sessionUser(payload))?.id;
    if (!id || !clients.has(ws)) return;
    clients.set(ws, String(id));
    if (id === 'admin') admins.set(ws, token);
  }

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
