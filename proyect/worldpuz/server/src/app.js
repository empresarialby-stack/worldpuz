const express = require('express');
// Express 4 no enruta rechazos de handlers async al middleware de errores:
// este módulo parchea el Router para que cada `throw`/`reject` llegue al
// manejador de errores global.
require('express-async-errors');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const { UPLOADS_DIR } = require('./paths');

const authRoutes = require('./routes/auth');
const plansRoutes = require('./routes/plans');
const gameRoutes = require('./routes/game');
const walletRoutes = require('./routes/wallet');
const referralsRoutes = require('./routes/referrals');
const supportRoutes = require('./routes/support');
const notificationsRoutes = require('./routes/notifications');
const publicRoutes = require('./routes/public');
const eventsRoutes = require('./routes/events');
const rewardsRoutes = require('./routes/rewards');
const tasksRoutes = require('./routes/tasks');
const { announce } = require('./lib/live');
const adminRoutes = require('./routes/admin');
const { clientIp, rateLimit } = require('./lib/guard');

async function buildApp() {
  // El esquema y las semillas se ejecutan en db.whenReady (ver db/index.js).

  const app = express();
  app.disable('x-powered-by');
  // Detrás de Render/Nginx: sin esto todos los visitantes comparten la IP del proxy.
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const ip = clientIp(req);
    Object.defineProperty(req, 'ip', { value: ip });
    next();
  });
  // La web en Vercel lleva las mismas reglas en vercel.json.
  app.use(helmet({
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // ventana de Google
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client', 'https://telegram.org', 'https://sad.adsgram.ai'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'], mediaSrc: ['https:', 'blob:'], connectSrc: ["'self'", 'ws:', 'wss:', 'https://accounts.google.com/gsi/', 'https://api.adsgram.ai'],
        frameSrc: ['https://accounts.google.com/gsi/'], objectSrc: ['blob:'],
        baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"]
      }
    }
  }));
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  // Comprobación de estado para plataformas de despliegue (Render, etc.).
  app.get('/api/health', (req, res) => res.json({ ok: true, name: 'worldpuz-api', ts: new Date().toISOString() }));

  // Imágenes subidas por el administrador (biblioteca de puzzles).
  app.use('/uploads/puzzles', express.static(path.join(UPLOADS_DIR, 'puzzles'), {
    maxAge: '1d',
    // Un SVG subido no puede ejecutar código aunque se abra directamente.
    setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
  }));

  // API. Cada cambio avisa en vivo a las pantallas a las que les afecta.
  app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 600 }));
  app.use('/api', announce);
  app.use('/api/auth', authRoutes);
  app.use('/api/plans', plansRoutes);
  app.use('/api/game', gameRoutes);
  app.use('/api/rewards', rewardsRoutes);
  app.use('/api/tasks', tasksRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/referrals', referralsRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', publicRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // Manejador de errores (incluye errores de multer).
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.name === 'MulterError' ? 400 : 500);
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'El archivo es demasiado grande (máximo 3 MB)'
      : (status >= 500 && !err.expose ? 'Error interno. Inténtalo de nuevo.' : err.message);
    if (status >= 500) console.error('[worldpuz]', err);
    res.status(status).json({ error: message, code: status < 500 ? err.code : undefined });
  });

  // Frontend compilado (modo producción: `npm run build` en client/).
  const dist = path.join(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      }
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/ws')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  return app;
}

module.exports = { buildApp };
