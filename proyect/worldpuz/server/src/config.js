require('./env');

// Un secreto corto se puede adivinar probando, y con él cualquiera firmaría sesiones de administrador.
const MIN_SECRET = 32;
const EXAMPLE_SECRETS = ['', 'worldpuz-dev-secret-change-me', 'cambia-esto-por-un-secreto-largo-y-aleatorio', 'cambia-esto'];
const envSecret = process.env.JWT_SECRET || '';
const PUBLIC_ADMIN_PASSWORD = 'Worldpuz2026!'; // salió en el repositorio: ya no vale para nadie
const envAdminPassword = process.env.ADMIN_PASSWORD || '';
const goodAdminPassword = envAdminPassword.length >= 10 && envAdminPassword !== PUBLIC_ADMIN_PASSWORD;

module.exports = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  jwtSecret: envSecret,
  jwtSecretIsDefault: EXAMPLE_SECRETS.includes(envSecret) || envSecret.length < MIN_SECRET, // db/migrate.js pone uno propio
  jwtExpires: '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: goodAdminPassword ? envAdminPassword : '', // vacía si falta, es corta o es la pública
  publicAdminPassword: PUBLIC_ADMIN_PASSWORD,
  demoUsername: process.env.DEMO_USERNAME || 'demo',
  demoPassword: process.env.DEMO_PASSWORD || '', // sin contraseña no se crea la cuenta demo
  uploadMaxBytes: 3 * 1024 * 1024
};
