// Capa de datos — PostgreSQL (driver pg, Pool de conexiones).
// Migración completa desde SQLite/sql.js: misma forma de uso (get/all/run/exec)
// pero asíncrona. Los marcadores `?` del estilo SQLite se convierten
// automáticamente a `$1..$n`, por lo que las consultas siguen siendo legibles.
//
// Transacciones: db.tx(async (t) => { … }) ejecuta la función dentro de una
// transacción real. Las llamadas a db.get/db.all/db.run hechas DENTRO de la
// función (incluidas las de lib/credit, notify, etc.) se enrutan
// automáticamente a la misma conexión gracias a AsyncLocalStorage, de modo que
// el código de negocio no necesita saber si está dentro de una transacción.
//
// El dinero sigue en ENTEROS de 1e4 unidades (0.0001 USDT) y los timestamps en
// TEXTO ISO-8601 UTC (comparables lexicográficamente y parses con Date.parse).
const pg = require('pg');
const { AsyncLocalStorage } = require('async_hooks');
// schema.js y seed.js se requieren dentro de whenReady(): lo requieren a este
// módulo, y cargarlos aquí crearía una dependencia circular con exports parciales.

// BIGINT (int8, oid 20) llega como texto por defecto; las cifras del servidor
// caben de sobra en un number seguro (< 2^53), se convierte una sola vez aquí.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1700, (v) => parseFloat(v)); // numeric → number

let pool = null;
const txStore = new AsyncLocalStorage();

function databaseUrl() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) return url;
  const { PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE } = process.env;
  if (PGUSER || PGHOST) {
    return `postgres://${encodeURIComponent(PGUSER || 'postgres')}:${encodeURIComponent(PGPASSWORD || '')}@${PGHOST || 'localhost'}:${PGPORT || 5432}/${PGDATABASE || 'worldpuz'}`;
  }
  return null;
}

function toPgSql(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function extractReturningId(result) {
  if (result.rows && result.rows.length && result.rows[0] && result.rows[0].id !== undefined) {
    return Number(result.rows[0].id);
  }
  return 0;
}

async function query(sql, params = []) {
  const client = txStore.getStore();
  const runner = client || pool;
  return runner.query(toPgSql(sql), params);
}

async function get(sql, params = []) {
  const result = await query(sql, params);
  return result.rows[0];
}

async function all(sql, params = []) {
  const result = await query(sql, params);
  return result.rows;
}

async function run(sql, params = []) {
  const result = await query(sql, params);
  return { changes: result.rowCount, lastInsertRowid: extractReturningId(result) };
}

async function exec(sql) {
  const client = txStore.getStore();
  const runner = client || pool;
  return runner.query(sql);
}

// Transacción real de PostgreSQL con enrutamiento automático del store.
async function tx(fn) {
  const current = txStore.getStore();
  if (current) return fn();                     // transacción anidada: se une a la actual
  const client = await pool.connect();
  try {
    client.onCommit = [];
    await client.query('BEGIN');
    const out = await txStore.run(client, fn);
    await client.query('COMMIT');
    for (const after of client.onCommit) { try { after(); } catch (e) { console.error('[worldpuz] tras guardar', e); } }
    return out;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ya revertida */ }
    throw err;
  } finally {
    client.release();
  }
}

// Ejecuta fn cuando lo guardado ya se puede leer: al confirmar la transacción, o ya si no hay.
function afterCommit(fn) {
  const client = txStore.getStore();
  if (client) client.onCommit.push(fn);
  else fn();
}

async function whenReady() {
  const url = databaseUrl();
  if (!url) {
    const e = new Error('Falta DATABASE_URL (ej.: postgres://usuario:clave@host:5432/worldpuz). Define la conexión PostgreSQL en las variables de entorno.');
    e.noAccess = true;
    throw e;
  }
  // Supabase, Neon y Render cifran con certificados propios: se cifra sin validar la CA.
  // sslmode se quita de la URL porque pg le daría prioridad sobre la opción ssl.
  const needsSsl = /sslmode=(require|prefer|no-verify)/i.test(url) || /\.supabase\.(co|com)[:/]/i.test(url) || process.env.PGSSL === 'require';
  if (pool) await pool.end().catch(() => {}); // intento anterior
  pool = new pg.Pool({
    connectionString: url.replace(/([?&])sslmode=[^&]*(&|$)/i, (_, a, b) => (b ? a : '')),
    max: 7, // Supabase admite 15 por proyecto: al publicar conviven dos servidores
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
    keepAlive: true,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined
  });
  // Supabase corta conexiones cuando quiere. Sin estos manejadores, Node cierra el proceso
  // con status 1; con ellos la conexión rota se descarta y la siguiente consulta abre otra.
  pool.on('error', (e) => console.error('[worldpuz] conexión en reposo perdida:', e.message));
  pool.on('connect', (c) => c.on('error', (e) => console.error('[worldpuz] conexión perdida:', e.message)));
  let client;
  try {
    client = await pool.connect();
    const v = await client.query('SELECT version()');
    console.log('[worldpuz] PostgreSQL conectado:', v.rows[0].version.split(',')[0]);
  } catch (e) {
    e.noAccess = true; // no se llegó a entrar en la base: no es un fallo del esquema
    throw e;
  } finally {
    if (client) client.release();
  }
  // Requeridos aquí (no en la cabecera) para evitar la dependencia circular:
  // seed.js/schema.js requieren este módulo.
  const { ensureSchema } = require('./schema');
  const { migrate, adjustPlans } = require('./migrate');
  const { seed } = require('./seed');
  // Todo o nada: si algo falla, la base queda como estaba. El bloqueo evita que
  // dos instancias migren a la vez durante un despliegue.
  await tx(async () => {
    await exec('SELECT pg_advisory_xact_lock(742026)');
    await ensureSchema(exec);
    await migrate();
    await seed();
    await adjustPlans();
  });
}

async function close() {
  if (pool) await pool.end();
}

module.exports = { query, get, all, run, exec, tx, afterCommit, whenReady, close };
