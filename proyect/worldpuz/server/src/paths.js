// Rutas de datos persistentes con overrides por entorno.
// Plataformas como Render montan discos persistentes en rutas fijas:
// define DATA_DIR y UPLOADS_DIR (p. ej. /var/data/worldpuz/data y
// /var/data/worldpuz/uploads) para que los datos sobrevivan a los redeploys.
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '..', 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
for (const sub of ['puzzles', 'proofs', 'support']) {
  fs.mkdirSync(path.join(UPLOADS_DIR, sub), { recursive: true });
}

module.exports = { DATA_DIR, UPLOADS_DIR };
