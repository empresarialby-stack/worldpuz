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
const adminRoutes = require('./routes/admin');

async function buildApp() {
  // El esquema y las semillas se ejecutan en db.whenReady (ver db/index.js).

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Comprobación de estado para plataformas de despliegue (Render, etc.).
  app.get('/api/health', (req, res) => res.json({ ok: true, name: 'worldpuz-api', ts: new Date().toISOString() }));

  // Imágenes subidas por el administrador (biblioteca de puzzles).
  app.use('/uploads/puzzles', express.static(path.join(UPLOADS_DIR, 'puzzles'), { maxAge: '1d' }));

  // API
  app.use('/api/auth', authRoutes);
  app.use('/api/plans', plansRoutes);
  app.use('/api/game', gameRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/referrals', referralsRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api', publicRoutes);
  app.use('/api/admin', adminRoutes);

  // Manejador de errores (incluye errores de multer).
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'El archivo es demasiado grande (máximo 3 MB)'
      : (err.message || 'Error interno');
    if (status >= 500) console.error('[worldpuz]', err);
    res.status(status).json({ error: message, code: err.code || undefined });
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
