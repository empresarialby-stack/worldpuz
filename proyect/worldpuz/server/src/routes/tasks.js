const express = require('express');
const { auth, rateLimit } = require('../middleware');
const { getWallet } = require('../lib/users');
const tasks = require('../lib/tasks');

// Tareas con premio y racha diaria.
const router = express.Router();
router.use(auth);
const limit = rateLimit({ windowMs: 60 * 1000, max: 60, by: 'user' });

router.get('/', async (req, res) => {
  const { key, ...streak } = await tasks.streakState(req.userId);
  res.json({ streak, tasks: await tasks.listFor(req.userId) });
});

router.post('/streak', limit, async (req, res) => {
  const out = await tasks.claimStreak(req.userId);
  res.json({ ...out, wallet: await getWallet(req.userId) });
});

router.post('/:id/start', limit, async (req, res) => res.json(await tasks.start(req.userId, req.params.id)));

router.post('/:id/finish', limit, async (req, res) => {
  const out = await tasks.finish(req.userId, req.params.id, req.body?.answer);
  res.json({ ...out, wallet: await getWallet(req.userId) });
});

module.exports = router;
