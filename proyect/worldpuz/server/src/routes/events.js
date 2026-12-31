const express = require('express');
const { auth } = require('../middleware');
const { badRequest } = require('../lib/util');
const events = require('../lib/events');
const duels = require('../lib/duels');

const router = express.Router();

// Evento en marcha, próximo o recién terminado, con su clasificación. Público, para Inicio.
router.get('/current', async (req, res) => res.json({ event: await events.current() }));

// El puzzle que toca y el puesto de quien pregunta.
router.get('/play', auth, async (req, res) => res.json(await events.playInfo(req.userId)));

router.post('/start', auth, async (req, res) => res.json({ session: await events.start(req.userId) }));

router.post('/finish', auth, async (req, res) => {
  const { sessionId, token, placements, timedOut } = req.body || {};
  if (!sessionId || !token) throw badRequest('Datos de partida incompletos');
  res.json(await events.finish(req.userId, { sessionId: Number(sessionId) || 0, token, placements, timedOut: !!timedOut }));
});

// ---- Batallas 1 contra 1 ----
// Cómo está quien pregunta: buscando, en batalla o con el resultado de la que dice (`id`).
router.get('/duel', auth, async (req, res) => res.json(await duels.state(req.userId, Number(req.query.id) || null)));
router.post('/duel/search', auth, async (req, res) => res.json(await duels.search(req.userId)));
router.post('/duel/cancel', auth, async (req, res) => { duels.leave(req.userId); res.json({ ok: true }); });
router.post('/duel/play', auth, async (req, res) => res.json({ session: await duels.play(req.userId) }));
router.post('/duel/finish', auth, async (req, res) => {
  const { sessionId, token, placements } = req.body || {};
  if (!sessionId || !token) throw badRequest('Datos de partida incompletos');
  res.json(await duels.finish(req.userId, { sessionId: Number(sessionId) || 0, token, placements }));
});

module.exports = router;
