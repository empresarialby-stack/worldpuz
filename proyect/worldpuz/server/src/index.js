const http = require('http');
const { buildApp } = require('./app');
const cfg = require('./config');
const ws = require('./ws');
const { accrueAll } = require('./lib/profit');
const events = require('./lib/events');
const ranking = require('./lib/ranking');
const { dayTick } = require('./lib/live');
const db = require('./db');

// Un fallo suelto se registra; no debe tumbar el servidor para todos.
process.on('unhandledRejection', (e) => console.error('[worldpuz] promesa sin capturar', e));

// PostgreSQL: la conexión se prepara primero (pool + esquema + seed) y después
// se abre el puerto HTTP con la API y el WebSocket.
db.whenReady().then(async () => {
  const app = await buildApp();               // esquema + seed ya listos en whenReady
  const server = http.createServer(app);

  ws.init(server);

  // Devengo de ganancias diarias de planes activos (cada 10 minutos).
  setInterval(() => { accrueAll().catch((e) => console.error(e)); }, 10 * 60 * 1000).unref();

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

  server.listen(cfg.port, () => {
    console.log(`[worldpuz] API y aplicación escuchando en http://localhost:${cfg.port}`);
    console.log('[worldpuz] Panel de administración: /admin');
  });
}).catch((err) => {
  console.error('[worldpuz] Error inicializando PostgreSQL:', err.message);
  process.exit(1);
});
