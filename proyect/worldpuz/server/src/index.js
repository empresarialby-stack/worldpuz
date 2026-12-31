const http = require('http');
const { buildApp } = require('./app');
const cfg = require('./config');
const ws = require('./ws');
const { accrueAll, applyChanges } = require('./lib/profit');
const events = require('./lib/events');
const ranking = require('./lib/ranking');
const { dayTick } = require('./lib/live');
const db = require('./db');

// Un fallo suelto se registra; no debe tumbar el servidor para todos.
process.on('unhandledRejection', (e) => console.error('[worldpuz] promesa sin capturar', e));
process.on('uncaughtException', (e) => {
  console.error('[worldpuz] error sin capturar', e);
  if (!server) process.exit(1); // sin arrancar no hay nada que conservar
});

let server = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Mientras no se pueda entrar en la base (en pausa, clave cambiada, red caída, falta la
// dirección) el servidor no se cierra: abre el puerto, responde 503 con el motivo y reintenta.
// Un error del esquema sí termina tras varios intentos: así Render conserva la versión anterior.
const LOST = /timeout|terminat|connect|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|max clients|too many|starting up|shutting down|deadlock|recovery/i;
const errorText = (e) => `${e.code || ''} ${e.message} ${(e.errors || []).map(x => x.message).join(' ')}`.trim();

// Motivo sin datos privados: se puede ver desde fuera en /api/health.
function reasonOf(e, text) {
  if (/DATABASE_URL|Invalid URL|ERR_INVALID_URL/i.test(text)) return ['falta_database_url', 'DATABASE_URL falta o está mal escrita en Render, Environment.'];
  if (/tenant|paused/i.test(text)) return ['proyecto_no_encontrado', 'Supabase no encuentra el proyecto: suele estar en pausa (Restore) o el usuario o la región de DATABASE_URL no son los suyos.'];
  if (/^28|password|authentication|SASL|SCRAM/i.test(text)) return ['clave_rechazada', 'Supabase rechaza el usuario o la contraseña de DATABASE_URL.'];
  if (/too many|max clients|^53/i.test(text)) return ['sin_conexiones', 'La base no admite más conexiones ahora.'];
  return ['base_no_responde', 'La base de datos no contesta: puede estar en pausa, o ser incorrecta la dirección de DATABASE_URL.'];
}

let handler = null; // la aplicación, cuando está lista
let waitingFor = 'arrancando';
function respond(req, res) {
  if (handler) return handler(req, res);
  res.writeHead(req.method === 'OPTIONS' ? 204 : 503, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '15',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': '*'
  });
  res.end(req.method === 'OPTIONS' ? undefined : JSON.stringify({ ok: false, reason: waitingFor, error: 'El servidor está esperando a la base de datos. Vuelve a intentarlo en unos minutos.' }));
}

let opening = null;
function openPort() {
  if (!opening) opening = new Promise((resolve, reject) => {
    server = http.createServer(respond);
    server.once('error', reject);
    server.listen(cfg.port, () => {
      server.off('error', reject);
      server.on('error', (e) => console.error('[worldpuz] servidor HTTP:', e.message));
      resolve();
    });
  });
  return opening;
}

async function prepareDatabase() {
  for (let i = 1, other = 0; ; i++) {
    try { return await db.whenReady(); } catch (e) {
      const text = errorText(e);
      if (e.code === 'ERR_INVALID_URL') e.noAccess = true;
      if (!e.noAccess && !LOST.test(text) && ++other >= 3) throw e;
      let help = '';
      if (e.noAccess) { [waitingFor, help] = reasonOf(e, text); await openPort(); }
      // Con la clave mal se espera más: Supabase bloquea a quien insiste muy seguido.
      const seconds = waitingFor === 'clave_rechazada' ? 60 : Math.min(30, 2 * i);
      console.error(`[worldpuz] La base de datos no está lista (${text}). ${help} Reintento en ${seconds} s.`);
      await wait(seconds * 1000);
    }
  }
}

// Render avisa con SIGTERM al publicar: se sueltan las conexiones y se sale sin error.
function stop() {
  setTimeout(() => process.exit(0), 8000).unref();
  ws.close();
  const end = () => db.close().catch(() => {}).then(() => process.exit(0));
  if (server && server.listening) { server.close(end); server.closeIdleConnections(); } else end();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

// PostgreSQL: la conexión se prepara primero (pool + esquema + seed) y después
// se abre el puerto HTTP con la API y el WebSocket.
prepareDatabase().then(async () => {
  const app = await buildApp();               // esquema + seed ya listos en whenReady
  await openPort();
  ws.init(server);

  // Devengo de ganancias diarias de planes activos (cada 10 minutos).
  setInterval(() => { accrueAll().catch((e) => console.error(e)); }, 10 * 60 * 1000).unref();

  // Cambios de plan avisados por la administración: se aplican a su hora.
  setInterval(() => { applyChanges().catch((e) => console.error('[worldpuz] planes', e)); }, 30000).unref();

  // Expiración de partidas abandonadas (cada minuto).
  setInterval(() => {
    db.run("UPDATE game_sessions SET status = 'expired' WHERE status = 'active' AND expires_at <= ?", [new Date().toISOString()])
      .catch((e) => console.error(e));
  }, 60 * 1000).unref();

  // Eventos: empiezan y terminan a su hora, y se pagan los premios pendientes.
  const eventsTick = () => events.tick().catch((e) => console.error('[worldpuz] eventos', e));
  eventsTick();
  setInterval(eventsTick, 5000).unref();

  // Rankings: la primera ronda empieza aquí, y cada semana se cierran, se pagan y empiezan de cero.
  const rankingTick = () => ranking.tick().catch((e) => console.error('[worldpuz] ranking', e));
  await rankingTick();
  setInterval(rankingTick, 5000).unref();

  // Cambio de día de juego.
  setInterval(() => { dayTick().catch((e) => console.error('[worldpuz] día', e)); }, 5000).unref();

  handler = app;
  console.log(`[worldpuz] API y aplicación escuchando en http://localhost:${cfg.port}`);
  console.log('[worldpuz] Panel de administración: /admin');
}).catch((err) => {
  console.error('[worldpuz] No se pudo arrancar:', err);
  process.exit(1);
});
