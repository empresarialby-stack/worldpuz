const express = require('express');
const db = require('../../db');
const { n2u, u2n, badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const ranking = require('../../lib/ranking');

// Rankings semanales: premios de los tres primeros, día y hora de cierre, y ganadores anteriores.
const router = express.Router();

router.get('/', async (req, res) => {
  const { puzzles, invites, day, time } = await ranking.getConfig();
  const round = await ranking.openRound();
  const rounds = await db.all('SELECT * FROM ranking_rounds WHERE closed_at IS NOT NULL ORDER BY id DESC LIMIT 12');
  res.json({
    config: { puzzles: puzzles.map(u2n), invites: invites.map(u2n), day, time, timeZone: ranking.TIME_ZONE },
    round: { startsAt: round.starts_at, endsAt: round.ends_at },
    puzzles: await ranking.standings('puzzles', round, 20),
    invites: await ranking.standings('invites', round, 20),
    history: await Promise.all(rounds.map(async r => ({ id: r.id, startsAt: r.starts_at, endsAt: r.ends_at, winners: await ranking.winnersOf(r.id) })))
  });
});

function readPrizes(list, name) {
  const prizes = Array.isArray(list) ? list.map(p => (p === '' || p === null ? NaN : Number(p))) : [];
  if (prizes.length !== ranking.PLACES || prizes.some(p => !Number.isFinite(p) || p < 0 || p > 1e6)) throw badRequest(`Escribe los 3 premios de ${name}, de 0 a 1.000.000 CPZ`);
  const wrong = prizes.findIndex((p, i) => i > 0 && p > prizes[i - 1]);
  if (wrong > 0) throw badRequest(`En ${name}, el puesto ${wrong + 1} no puede ganar más que el puesto ${wrong}`);
  return prizes.map(n2u);
}

router.put('/', async (req, res) => {
  const { puzzles, invites, day, time } = req.body || {};
  const config = { puzzles: readPrizes(puzzles, 'puzzles'), invites: readPrizes(invites, 'invitados'), day: Number(day), time: String(time || '') };
  if (!Number.isInteger(config.day) || config.day < 0 || config.day > 6) throw badRequest('Elige el día de cierre');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.time)) throw badRequest('Escribe la hora de cierre');
  await ranking.saveConfig(config);
  await audit(req.adminId, req.adminName, 'update_ranking', 'ranking', null, { puzzles, invites, day: config.day, time: config.time });
  res.json({ ok: true });
});

module.exports = router;
