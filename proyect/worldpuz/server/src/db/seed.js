const bcrypt = require('bcryptjs');
const db = require('./index');
const cfg = require('../config');
const { n2u, avatarColor } = require('../lib/util');
const { DEFAULTS } = require('../lib/settings');
const { ensureWallet } = require('../lib/ledger');

// Datos iniciales. ON CONFLICT DO NOTHING: los valores demo se cargan la
// primera vez y NO sobrescriben cambios posteriores hechos desde el panel
// administrativo. Sin niveles: los puzzles se eligen al azar y cada plan
// tiene su propio pago por puzzle (reward_per_puzzle_usdt).

const PLANS = [
  // [nivel, nombre, precio, ganancia diaria, puzzles diarios, pago por puzzle]
  [1,  'Explorador',    5,   0.10, 2,  0.05],
  [2,  'Iniciado',      10,  0.20, 3,  0.07],
  [3,  'Aprendiz',      15,  0.30, 3,  0.10],
  [4,  'Operador',      20,  0.40, 4,  0.10],
  [5,  'Analista',      30,  0.60, 4,  0.15],
  [6,  'Estratega',     40,  0.80, 5,  0.16],
  [7,  'Inversor',      50,  1.00, 5,  0.20],
  [8,  'Trader',        75,  1.50, 6,  0.25],
  [9,  'Especialista',  100, 2.00, 6,  0.33],
  [10, 'Profesional',   150, 3.00, 7,  0.43],
  [11, 'Experto',       200, 4.00, 7,  0.57],
  [12, 'Élite',         300, 6.00, 8,  0.75],
  [13, 'Maestro',       400, 8.00, 8,  1.00],
  [14, 'Leyenda',       500, 10.00, 9, 1.11],
  [15, 'Titán',         750, 15.00, 10, 1.50]
];

const DURATION_DAYS = 30;

const PUZZLES = [
  // [clave imagen, nombre, moneda]
  ['btc',    'Bitcoin',            'BTC'],
  ['eth',    'Ethereum',           'ETH'],
  ['usdt',   'Tether USDT',        'USDT'],
  ['bnb',    'BNB',                'BNB'],
  ['sol',    'Solana',             'SOL'],
  ['xrp',    'XRP',                'XRP'],
  ['doge',   'Dogecoin',           'DOGE'],
  ['ada',    'Cardano',            'ADA'],
  ['trx',    'TRON',               'TRX'],
  ['ltc',    'Litecoin',           'LTC'],
  ['avax',   'Avalanche',          'AVAX'],
  ['dot',    'Polkadot',           'DOT'],
  ['link',   'Chainlink',          'LINK'],
  ['ton',    'Toncoin',            'TON'],
  ['xlm',    'Stellar',            'XLM'],
  ['shib',   'Shiba Inu',          'SHIB'],
  ['bch',    'Bitcoin Cash',       'BCH'],
  ['xmr',    'Monero',             'XMR'],
  ['sui',    'Sui',                'SUI'],
  ['pepe',   'Pepe',               'PEPE'],
  ['wallet', 'Billetera Digital',  'WALLET'],
  ['chain',  'Red Blockchain',     'CHAIN'],
  ['mining', 'Minería Cripto',     'MINING'],
  ['web3',   'Ecosistema Web3',    'WEB3'],
  ['defi',   'Finanzas DeFi',      'DEFI'],
  ['nft',    'Tokens NFT',         'NFT']
];

const ANNOUNCEMENTS = [
  ['official', 'Bienvenida a Worldpuz', 'Resuelve puzzles de criptomonedas, consigue recompensas, invita amigos y escala posiciones en la comunidad. La biblioteca de puzzles crece cada semana con nuevos proyectos cripto. Recuerda: las ganancias mostradas son parámetros ilustrativos y no constituyen rendimientos garantizados.'],
  ['news', 'Puzzles aleatorios con pago por plan', 'Cada partida sale un puzzle aleatorio de la biblioteca: la imagen aparece casi completa y solo arrastras las piezas que faltan. Cada plan tiene su propio pago por puzzle y su cantidad diaria de partidas.'],
  ['update', 'Novedades del panel de cuenta', 'Historial completo de movimientos, retiros con comisión calculada automáticamente, soporte con imágenes adjuntas y acceso con Google: entra con tu cuenta de Google y la sesión queda fija en el dispositivo.']
];

async function seed() {
  for (const [level, name, price, daily, puzzles, rpp] of PLANS) {
    await db.run(`INSERT INTO plans (id, level, name, price_usdt, daily_profit_usdt, reward_per_puzzle_usdt, puzzles_per_day, duration_days)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [level, level, name, n2u(price), n2u(daily), n2u(rpp), puzzles, DURATION_DAYS]);
  }
  // El seed inserta ids explícitos: alinea la secuencia para los planes que cree el admin.
  await db.run(`SELECT setval(pg_get_serial_sequence('plans', 'id'), (SELECT COALESCE(MAX(id), 1) FROM plans))`);

  for (const [key, name, coin] of PUZZLES) {
    const existing = await db.get('SELECT id FROM puzzles WHERE name = ?', [name]);
    if (!existing) {
      await db.run('INSERT INTO puzzles (name, coin, image_path) VALUES (?, ?, ?)', [name, coin, `/puzzles/${key}.svg`]);
    }
  }

  for (const [k, v] of Object.entries(DEFAULTS)) {
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', [k, String(v)]);
  }

  for (const [kind, title, body] of ANNOUNCEMENTS) {
    const existing = await db.get('SELECT id FROM announcements WHERE title = ?', [title]);
    if (!existing) await db.run('INSERT INTO announcements (title, body, kind) VALUES (?, ?, ?)', [title, body, kind]);
  }

  // Administrador
  const adminExists = await db.get('SELECT id FROM admin_users WHERE lower(username) = lower(?)', [cfg.adminUsername]);
  if (!adminExists) {
    await db.run('INSERT INTO admin_users (username, password_hash, role) VALUES (?, ?, ?)',
      [cfg.adminUsername, bcrypt.hashSync(cfg.adminPassword, 10), 'admin']);
    console.log(`[worldpuz] Administrador creado → usuario: ${cfg.adminUsername}`);
  }

  // Cuenta demo documentada (para probar la plataforma; se puede suspender/borrar desde el admin)
  const demoExists = await db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [cfg.demoUsername]);
  if (!demoExists) {
    const info = await db.run(`INSERT INTO users (username, email, password_hash, avatar_color, ref_code)
                               VALUES (?, ?, ?, ?, ?) RETURNING id`,
      [cfg.demoUsername, 'demo@worldpuz.app', bcrypt.hashSync(cfg.demoPassword, 10), avatarColor(cfg.demoUsername), 'DEMO0001']);
    await ensureWallet(info.lastInsertRowid);
    console.log('[worldpuz] Cuenta demo creada → usuario: demo / contraseña en .env.example');
  }
}

module.exports = { seed, PLANS, PUZZLES, DURATION_DAYS };
