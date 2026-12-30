require('./env');

const EXAMPLE_SECRETS = ['', 'worldpuz-dev-secret-change-me', 'cambia-esto-por-un-secreto-largo-y-aleatorio', 'cambia-esto'];
const envSecret = process.env.JWT_SECRET || '';
const DEFAULT_ADMIN_PASSWORD = 'Worldpuz2026!';

module.exports = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  jwtSecret: envSecret,
  jwtSecretIsDefault: EXAMPLE_SECRETS.includes(envSecret), // db/migrate.js pone uno propio
  jwtExpires: '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD,
  defaultAdminPassword: DEFAULT_ADMIN_PASSWORD,
  demoUsername: process.env.DEMO_USERNAME || 'demo',
  demoPassword: process.env.DEMO_PASSWORD || '', // sin contraseña no se crea la cuenta demo
  uploadMaxBytes: 3 * 1024 * 1024
};
