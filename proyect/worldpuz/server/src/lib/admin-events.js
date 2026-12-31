const { sendToAdmins } = require('../ws');

// Lo que pasa en la web y le interesa al panel, en el momento.
// refresh: quién tiene una pantalla que cambia. alert: quién recibe además el aviso.
const TOPICS = {
  deposits: { refresh: ['finance', 'stats'], alert: ['finance'] },
  withdrawals: { refresh: ['finance', 'stats'], alert: ['finance'] },
  swaps: { refresh: ['finance', 'stats'], alert: [] },
  referrals: { refresh: ['referrals', 'stats'], alert: ['referrals'] },
  plans: { refresh: ['plans', 'users', 'finance', 'referrals', 'stats'], alert: ['users', 'finance'] },
  tickets: { refresh: ['tickets', 'stats'], alert: ['tickets'] },
  events: { refresh: ['events'], alert: ['events'] },
  users: { refresh: ['users', 'stats'], alert: [] }
};

// Sin título solo se actualizan las pantallas. Un fallo aquí no afecta a la petición.
function tellAdmins(topic, title = null, body = '') {
  const { refresh, alert } = TOPICS[topic];
  const has = (admin, list) => list.some(p => admin.permissions.includes(p));
  sendToAdmins('admin', (admin) => {
    if (title && has(admin, alert)) return { topic, title, body };
    return has(admin, [...refresh, ...alert]) ? { topic } : null;
  }).catch((e) => console.error('[worldpuz] aviso al panel', e.message));
}

// Para las rutas del panel: al terminar un cambio, avisa a los demás administradores.
const tellAfter = (topicOf) => (req, res, next) => {
  if (req.method !== 'GET') {
    const topic = topicOf(req);
    res.on('finish', () => { if (res.statusCode < 300 && TOPICS[topic]) tellAdmins(topic); });
  }
  next();
};

module.exports = { tellAdmins, tellAfter };
