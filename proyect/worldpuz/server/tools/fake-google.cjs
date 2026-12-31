// Solo para pruebas: la API arrancada con `node -r ./server/tools/fake-google.cjs` acepta las credenciales
// que firma accounts-test.mjs en vez de las de Google. La clave se crea en cada arranque.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
fs.writeFileSync(path.join(os.tmpdir(), 'worldpuz-fake-google.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const real = globalThis.fetch;
globalThis.fetch = (url, opts) => (String(url) === 'https://www.googleapis.com/oauth2/v3/certs'
  ? Promise.resolve(Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'prueba', alg: 'RS256', use: 'sig' }] }))
  : real(url, opts));
