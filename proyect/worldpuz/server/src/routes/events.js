const express = require('express');
const { auth } = require('../middleware');
const { badRequest } = require('../lib/util');
const events = require('../lib/events');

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

module.exports = router;
