const express = require('express');
const { auth } = require('../middleware');
const { getWallet } = require('../lib/users');
const rewards = require('../lib/rewards');
const { clientIp } = require('../lib/guard');

// Canje de premios con anuncio y ruleta.
const router = express.Router();
router.use(auth);

router.get('/pending', async (req, res) => res.json(await rewards.listPending(req.userId)));

router.post('/ad', async (req, res) => {
  const { kind, refId, own, check } = req.body || {};
  const visitor = check === true ? undefined : { ip: clientIp(req), ua: String(req.headers['user-agent'] || '').slice(0, 400) };
  res.json(await rewards.startAd(req.userId, kind, refId, { own: own === true, visitor }));
});

router.post('/claim', async (req, res) => {
  const out = await rewards.claim(req.userId, req.body || {});
  res.json({ ...out, wallet: await getWallet(req.userId) });
});

router.get('/roulette', async (req, res) => res.json(await rewards.rouletteInfo(req.userId)));
router.post('/roulette/spin', async (req, res) => res.json(await rewards.spin(req.userId)));

module.exports = router;
