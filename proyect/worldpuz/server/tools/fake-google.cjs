// Solo para pruebas: la API arrancada con `node -r ./server/tools/fake-google.cjs` acepta las credenciales
// que firma accounts-test.mjs en vez de las de Google. La clave se crea en cada arranque.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
fs.writeFileSync(path.join(os.tmpdir(), 'worldpuz-fake-google.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
// Con el botón propio llega un permiso de acceso: aquí es la misma credencial firmada. Los correos no
// salen: el último de cada persona queda en una carpeta temporal.
const jwt = require('jsonwebtoken');
const MAIL = path.join(os.tmpdir(), 'worldpuz-fake-mail');
fs.mkdirSync(MAIL, { recursive: true });
// El script de Gmail se ejecuta de verdad, con los servicios de Google simulados.
const script = require('vm').createContext({
  MailApp: { sendEmail(mail) {
    if (mail.to.startsWith('sincorreo')) throw new Error('Service invoked too many times for one day: email.');
    fs.writeFileSync(path.join(MAIL, mail.to), JSON.stringify(mail));
  } },
  ContentService: { MimeType: {}, createTextOutput: (text) => ({ setMimeType: () => text }) }
});
require('vm').runInContext(fs.readFileSync(path.join(__dirname, 'gmail-codigos.gs'), 'utf8'), script);
const real = globalThis.fetch;
const json = (body, status = 200) => Promise.resolve(Response.json(body, { status }));
globalThis.fetch = (url, opts) => {
  if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'prueba', alg: 'RS256', use: 'sig' }] });
  if (String(url) === 'https://oauth2.googleapis.com/tokeninfo') {
    try {
      const info = jwt.verify(opts.body.get('access_token'), publicKey, { algorithms: ['RS256'] });
      return json({ ...info, email_verified: String(info.email_verified) });
    } catch { return json({ error: 'invalid_token' }, 400); }
  }
  if (String(url).startsWith('https://script.google.com/')) return Promise.resolve(new Response(script.doPost({ postData: { contents: opts.body } })));
  return real(url, opts);
};
