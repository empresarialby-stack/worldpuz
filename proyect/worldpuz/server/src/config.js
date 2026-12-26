require('./env');

module.exports = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'worldpuz-dev-secret-change-me',
  jwtExpires: '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'Worldpuz2026!',
  demoUsername: process.env.DEMO_USERNAME || 'demo',
  demoPassword: process.env.DEMO_PASSWORD || 'Demo1234!',
  uploadMaxBytes: 3 * 1024 * 1024
};
