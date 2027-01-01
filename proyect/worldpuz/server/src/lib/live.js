const db = require('../db');
const { dayKey } = require('./util');
const { getNumber } = require('./settings');
const { tellAdmins } = require('./admin-events');
const { broadcast, sendToUser } = require('../ws');

// Tiempo real de toda la web. Aquí solo se dice QUÉ cambió ({ topic }); cada pantalla abierta
// vuelve a pedir sus datos. Temas: me (lo propio), settings, plans, puzzles, roulette, tasks,
// community, activity y day (empieza otro día de juego).
const changed = (topic) => db.afterCommit(() => broadcast('changed', { topic }));
const touch = (userId) => db.afterCommit(() => sendToUser(userId, 'changed', { topic: 'me' }));

// Quien invitó ve al momento los avances de su invitado.
async function touchReferrer(userId) {
  const r = await db.get('SELECT referrer_id FROM referrals WHERE referee_id = ?', [userId]);
  if (r) touch(r.referrer_id);
}

// Lo que cambia al guardar algo en cada sección del panel: temas públicos y temas del panel.
const ADMIN = {
  settings: { web: ['settings'], panel: ['settings'] },
  announcements: { web: ['community'], panel: ['community'] },
  plans: { web: ['plans'], panel: ['plans'] },
  roulette: { web: ['roulette', 'settings'], panel: ['roulette'] },
  tasks: { web: ['tasks', 'settings'], panel: ['tasks'] },
  library: { web: ['puzzles'], panel: ['library'] },
  team: { web: [], panel: ['team'] },
  users: { web: ['activity'], panel: ['referrals', 'deposits', 'withdrawals', 'tickets'] }
};

// Con muchas partidas seguidas, el panel se entera una vez cada dos segundos.
let timer = null;
function playSoon() {
  if (!timer) timer = setTimeout(() => { timer = null; tellAdmins('play'); }, 2000).unref();
}

// Después de cada cambio que sale bien, avisa a las pantallas a las que les afecta.
function announce(req, res, next) {
  if (req.method === 'GET') return next();
  const [section, ...rest] = req.path.split('/').filter(Boolean);
  const sub = rest[0] === 'settings' && rest[1] === 'announcements' ? rest[1] : rest[0];
  res.on('finish', () => {
    if (res.statusCode >= 300) return;
    if (section === 'admin') {
      const { web = [], panel = [] } = ADMIN[sub] || {};
      web.forEach(changed);
      panel.forEach(t => tellAdmins(t));
      return;
    }
    // Empezar una partida o un anuncio no cambia nada que se vea.
    if (!req.userId || ['start', 'ad'].includes(sub) || rest[1] === 'start' || (sub === 'duel' && rest[1] !== 'finish')) return;
    touch(req.userId);
    if (['game', 'rewards', 'events', 'plans', 'tasks'].includes(section)) {
      playSoon();
      touchReferrer(req.userId).catch((e) => console.error('[worldpuz] aviso', e.message));
    }
  });
  next();
}

// Al empezar otro día de juego hay puzzles y tiradas nuevas.
let today = null;
async function dayTick() {
  const key = dayKey(await getNumber('daily_reset_hour_utc'));
  if (today && today !== key) changed('day');
  today = key;
}

module.exports = { announce, changed, touch, touchReferrer, dayTick };
