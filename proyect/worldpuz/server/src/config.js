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
  mailScriptUrl: (process.env.MAIL_SCRIPT_URL || '').trim(),
  // AoyTasks y oiii, retiradas: clave de la app y secreto de los avisos, por las tareas ya hechas.
  aoytasksApiKey: (process.env.AOYTASKS_API_KEY || '').trim(),
  aoytasksSecret: (process.env.AOYTASKS_SECRET || '').trim(),
  oiiiApiKey: (process.env.OIII_API_KEY || '').trim(),
  oiiiSecret: (process.env.OIII_SECRET || '').trim(),
  // Mini app de Telegram: token del bot (secreto), su enlace y el bloque de video de AdsGram.
  telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  telegramAppUrl: (process.env.TELEGRAM_APP_URL || 'https://t.me/WorldPuzzbot/jugar').trim(),
  adsgramBlockId: (process.env.ADSGRAM_BLOCK_ID || '').trim(),
  // Lootably: enlace de integración del placement, con su {USER_ID}, y secreto del postback.
  lootablyWallUrl: (process.env.LOOTABLY_WALL_URL || '').trim(),
  lootablySecret: (process.env.LOOTABLY_SECRET || '').trim(),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: goodAdminPassword ? envAdminPassword : '', // vacía si falta, es corta o es la pública
  publicAdminPassword: PUBLIC_ADMIN_PASSWORD,
  uploadMaxBytes: 3 * 1024 * 1024
};
