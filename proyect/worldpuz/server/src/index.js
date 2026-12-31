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
  if (!started) process.exit(1); // sin arrancar no hay nada que conservar
});

let started = false;
let server = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Si la base no contesta al arrancar, se espera y se reintenta en vez de cerrar. Un error
// que no es de conexión (por ejemplo, del esquema) sí termina tras varios intentos.
const LOST = /timeout|terminat|connect|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|max clients|too many|starting up|shutting down|deadlock|recovery/i;
async function prepareDatabase() {
  for (let i = 1, other = 0; ; i++) {
    try { return await db.whenReady(); } catch (e) {
      const text = `${e.code || ''} ${e.message} ${(e.errors || []).map(x => x.message).join(' ')}`;
      if (!process.env.DATABASE_URL && /DATABASE_URL/.test(text)) throw e;
      if (!LOST.test(text) && ++other >= 3) throw e;
      const seconds = Math.min(30, 2 * i);
      console.error(`[worldpuz] La base de datos no está lista (${text.trim()}). Reintento en ${seconds} s.`);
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
  server = http.createServer(app);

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

  server.on('error', (e) => {
    console.error('[worldpuz] No se pudo abrir el puerto:', e.message);
    if (!started) process.exit(1);
  });
  server.listen(cfg.port, () => {
    started = true;
    console.log(`[worldpuz] API y aplicación escuchando en http://localhost:${cfg.port}`);
    console.log('[worldpuz] Panel de administración: /admin');
  });
}).catch((err) => {
  console.error('[worldpuz] No se pudo arrancar:', err);
  process.exit(1);
});
