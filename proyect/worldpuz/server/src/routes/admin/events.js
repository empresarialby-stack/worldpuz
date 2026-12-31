const express = require('express');
const db = require('../../db');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const events = require('../../lib/events');
const duels = require('../../lib/duels');

// Eventos de puzzles: crear, editar, activar (ahora o a una hora) y desactivar.
const router = express.Router();
const MAX_MINUTES = 30 * 24 * 60;
const MAX_POOL = 100000;

const eventJson = (e) => ({
  id: e.id, kind: e.kind, poolSize: e.pool_size, battleSeconds: e.battle_seconds, name: e.name, description: e.description, status: e.status, durationMinutes: e.duration_minutes,
  prizes: events.prizesOf(e).map(u2n), startsAt: e.starts_at, endsAt: e.ends_at
});

async function find(req) {
  const e = await db.get('SELECT * FROM events WHERE id = ?', [Number(req.params.id) || 0]);
  if (!e) throw Object.assign(new Error('Evento no encontrado'), { status: 404 });
  return e;
}

router.get('/', async (req, res) => {
  const rows = await db.all(`SELECT e.*, (SELECT COUNT(*) FROM event_results r WHERE r.event_id = e.id) AS solved,
      (SELECT COUNT(DISTINCT user_id) FROM event_results r WHERE r.event_id = e.id) AS players,
      (SELECT COUNT(*) FROM duels d WHERE d.event_id = e.id AND d.status = 'finished') AS battles
    FROM events e ORDER BY e.id DESC LIMIT 100`);
  res.json(rows.map(e => ({ ...eventJson(e), solved: e.solved, players: e.players, battles: e.battles })));
});

// Clasificación y, si terminó, lo que cobró cada puesto.
router.get('/:id', async (req, res) => {
  const e = await find(req);
  res.json({ event: eventJson(e), ranking: await events.standings(e.id, 50), winners: await events.winnersOf(e.id) });
});

function readEvent(body = {}) {
  const name = String(body.name || '').trim().slice(0, 60);
  const description = String(body.description || '').trim().slice(0, 300);
  const minutes = Number(body.durationMinutes);
  const prizes = Array.isArray(body.prizes) ? body.prizes.map(Number) : [];
  if (!name) throw badRequest('Escribe el nombre del evento');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) throw badRequest('La duración debe estar entre 1 minuto y 30 días');
  if (body.kind === 'pool') {
    const poolSize = Number(body.poolSize);
    if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > MAX_POOL) throw badRequest(`Escribe cuántos puzzles tiene el pool, de 1 a ${MAX_POOL}`);
    return { kind: 'pool', name, description, minutes, prizes: [], poolSize, battleSeconds: null };
  }
  if (body.kind === 'duel') {
    const battleSeconds = Number(body.battleSeconds);
    if (!Number.isInteger(battleSeconds) || battleSeconds < 30 || battleSeconds > 3600) throw badRequest('Cada batalla debe durar entre 30 segundos y 60 minutos', 'BAD_BATTLE');
    if (battleSeconds + 10 > minutes * 60) throw badRequest('El evento debe durar más que una batalla', 'BAD_BATTLE');
    checkPrizes(prizes, duels.PLACES);
    return { kind: 'duel', name, description, minutes, prizes: prizes.map(n2u), poolSize: null, battleSeconds };
  }
  checkPrizes(prizes, events.PLACES);
  return { kind: 'race', name, description, minutes, prizes: prizes.map(n2u), poolSize: null, battleSeconds: null };
}

function checkPrizes(prizes, places) {
  if (prizes.length !== places || prizes.some(p => !Number.isFinite(p) || p < 0 || p > 1e6)) throw badRequest(`Escribe el premio de los ${places} puestos, de 0 a 1.000.000 CPZ`);
  if (prizes[0] <= 0) throw badRequest('El puesto 1 necesita un premio mayor que 0');
  const wrong = prizes.findIndex((p, i) => i > 0 && p > prizes[i - 1]);
  if (wrong > 0) throw badRequest(`El puesto ${wrong + 1} no puede ganar más que el puesto ${wrong}`);
}

router.post('/', async (req, res) => {
  const v = readEvent(req.body);
  const r = await db.run('INSERT INTO events (kind, pool_size, battle_seconds, name, description, prizes, duration_minutes) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
    [v.kind, v.poolSize, v.battleSeconds, v.name, v.description, JSON.stringify(v.prizes), v.minutes]);
  await audit(req.adminId, req.adminName, 'create_event', 'event', r.lastInsertRowid, v.name);
  await events.publish();
  res.json({ ok: true, id: r.lastInsertRowid });
});

router.put('/:id', async (req, res) => {
  const v = readEvent(req.body);
  const { id } = await find(req);
  await db.tx(async () => {
    const e = await db.get('SELECT * FROM events WHERE id = ? FOR UPDATE', [id]);
    if (!['draft', 'scheduled', 'active'].includes(e.status)) throw badRequest('Un evento terminado no se puede cambiar', 'EVENT_CLOSED');
    const ends = e.starts_at && events.later(e.starts_at, v.minutes);
    if (e.status === 'active') {
      if (v.kind !== e.kind) throw badRequest('Con el evento en marcha no se puede cambiar el tipo', 'KIND_LOCKED');
      if (v.poolSize < e.pool_size) throw badRequest('Con el pool en marcha la cantidad de puzzles solo puede subir', 'POOL_LOWERED');
      // Quien ya está jugando no puede perder lo que se le ofreció.
      if (events.prizesOf(e).some((p, i) => v.prizes[i] < p)) throw badRequest('Con el evento en marcha los premios solo pueden subir', 'PRIZE_LOWERED');
      if (ends <= new Date().toISOString()) throw badRequest('Con esa duración el evento ya habría terminado. Usa Desactivar', 'ALREADY_OVER');
    }
    await db.run('UPDATE events SET kind = ?, pool_size = ?, battle_seconds = ?, name = ?, description = ?, prizes = ?, duration_minutes = ?, ends_at = ? WHERE id = ?',
      [v.kind, v.poolSize, v.battleSeconds, v.name, v.description, JSON.stringify(v.prizes), v.minutes, ends, e.id]);
  });
  await audit(req.adminId, req.adminName, 'update_event', 'event', id, v.name);
  await events.publish();
  res.json({ ok: true });
});

// Sin fecha empieza ya. Con una fecha futura queda programado.
router.post('/:id/activate', async (req, res) => {
  const e = await find(req);
  if (!['draft', 'scheduled'].includes(e.status)) throw badRequest('Este evento ya se activó', 'NOT_READY');
  if (req.body?.startsAt) {
    const at = Date.parse(req.body.startsAt);
    if (!(at > Date.now()) || at > Date.now() + 365 * 86400000) throw badRequest('Elige una fecha futura, como mucho dentro de un año');
    const starts = new Date(at).toISOString();
    const r = await db.run("UPDATE events SET status = 'scheduled', starts_at = ?, ends_at = ? WHERE id = ? AND status IN ('draft', 'scheduled')",
      [starts, events.later(starts, e.duration_minutes), e.id]);
    if (!r.changes) throw badRequest('Este evento ya se activó', 'NOT_READY');
    await events.publish();
  } else if (!await events.activate(e.id)) {
    throw badRequest('Ya hay otro evento en marcha. Desactívalo antes o programa este', 'EVENT_ACTIVE');
  }
  await audit(req.adminId, req.adminName, req.body?.startsAt ? 'schedule_event' : 'activate_event', 'event', e.id, e.name);
  res.json({ ok: true });
});

// Un evento programado vuelve a borrador. Uno en marcha termina ya, pagando o no los premios.
router.post('/:id/deactivate', async (req, res) => {
  const e = await find(req);
  const pay = req.body?.pay;
  if (e.status === 'scheduled') {
    const r = await db.run("UPDATE events SET status = 'draft', starts_at = NULL, ends_at = NULL WHERE id = ? AND status = 'scheduled'", [e.id]);
    if (!r.changes) throw badRequest('El evento acaba de empezar', 'EVENT_ACTIVE');
    await events.publish();
  } else {
    if (typeof pay !== 'boolean') throw badRequest('Indica si se pagan los premios');
    if (!await events.close(e.id, pay)) throw badRequest('Este evento no está en marcha', 'EVENT_CLOSED');
  }
  await audit(req.adminId, req.adminName, 'deactivate_event', 'event', e.id, e.status === 'scheduled' ? 'sin programar' : pay ? 'con premios' : 'sin premios');
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const e = await find(req);
  const r = await db.run("DELETE FROM events WHERE id = ? AND status = 'draft'", [e.id]);
  if (!r.changes) throw badRequest('Solo se puede borrar un evento que no se ha activado', 'NOT_DRAFT');
  await audit(req.adminId, req.adminName, 'delete_event', 'event', e.id, e.name);
  await events.publish();
  res.json({ ok: true });
});

module.exports = router;
