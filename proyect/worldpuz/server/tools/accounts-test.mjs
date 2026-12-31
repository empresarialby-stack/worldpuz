// Google obligatorio y una cuenta por teléfono, contra una API con una base DE PRUEBAS arrancada así:
//   GOOGLE_CLIENT_ID=prueba RATE_LIMIT_SCALE=100 node -r ./server/tools/fake-google.cjs server/src/index.js
// Uso: ADMIN_PASSWORD=... npm run accounts -- http://localhost:4000
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
const jwt = createRequire(import.meta.url)('jsonwebtoken');

const BASE = process.argv[2] || 'http://localhost:4000';
const KEY = fs.readFileSync(`${os.tmpdir()}/worldpuz-fake-google.pem`);
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`); };
async function raw(method, path, body, { token, device } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(device && { 'X-Device': device }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, ...await res.json().catch(() => ({})) };
}
const phone = (traits = crypto.randomBytes(4).toString('hex')) => `${crypto.randomBytes(16).toString('hex')}.${traits}`;
const credential = (name, claims = {}, opts = {}) => jwt.sign(
  { sub: `sub-${name}-${uniq}`, email: `${name}.${uniq}@gmail.com`, email_verified: true, ...claims }, opts.key || KEY,
  { algorithm: 'RS256', keyid: opts.kid || 'prueba', audience: opts.aud || 'prueba', issuer: opts.iss || 'https://accounts.google.com', expiresIn: opts.exp || 600 });
const google = (name, device, body) => raw('POST', '/auth/google', { credential: credential(name), ...body }, { device });
const register = (username, device) => raw('POST', '/auth/register', { username, email: `${username}@gmail.com`, password: 'Password123' }, { device });
const login = (identifier, device) => raw('POST', '/auth/login', { identifier, password: 'Password123' }, { device });

const admin = { token: (await raw('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).token };
const settings = (s) => raw('PUT', '/admin/settings', s, admin);
await settings({ google_only_signup: 1, google_to_withdraw: 1, one_account_per_device: 1 });

// Solo Google
const cfg = await raw('GET', '/config');
check('la web recibe el ID de cliente', cfg.google.clientId === 'prueba' && cfg.google.onlySignup && cfg.oneAccountPerDevice, cfg);
check('no se crean cuentas con un correo escrito a mano', (await register(`x${uniq}`, phone())).code === 'GOOGLE_ONLY');
const { privateKey: stranger } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
for (const [name, c] of [
  ['firmada por otro', credential('malo', {}, { key: stranger })], ['de otra web', credential('malo', {}, { aud: 'otra' })],
  ['de otro emisor', credential('malo', {}, { iss: 'https://ejemplo.com' })], ['caducada', credential('malo', {}, { exp: -300 })],
  ['con el correo sin verificar', credential('malo', { email_verified: false })], ['con una clave desconocida', credential('malo', {}, { kid: 'otra' })],
  ['firmada con la clave pública como secreto', jwt.sign({ sub: '1', email: 'a@b.co', email_verified: true }, 'x', { keyid: 'prueba', audience: 'prueba', issuer: 'https://accounts.google.com' })],
  ['que no es texto', { a: 1 }]
]) check(`se rechaza una credencial ${name}`, (await raw('POST', '/auth/google', { credential: c }, { device: phone() })).code === 'GOOGLE_INVALID');

// Una cuenta por teléfono
const phoneA = phone();
check('sin identificador no se crea la cuenta', (await google('ana')).code === 'DEVICE_REQUIRED');
check('un nombre reservado se rechaza', (await google('ana', phoneA, { username: `soporte${uniq}` })).status === 400);
const ana = await google('ana', phoneA, { username: `ana_${uniq}` });
check('cuenta nueva con Google y el nombre elegido', ana.created && ana.user.username === `ana_${uniq}` && ana.user.googleLinked, ana);
check('otra cuenta en el mismo teléfono se rechaza', (await google('beto', phoneA)).code === 'DEVICE_TAKEN');
check('su dueña vuelve a entrar', (await google('ana', phoneA)).status === 200);
check('su dueña entra también en otro teléfono', (await google('ana', phone())).status === 200);
check('un código de invitación falso se rechaza', (await google('beto', phone(), { ref: 'NOEXISTE' })).code === 'BAD_REF');
const phoneB = phone();
const beto = await google('beto', phoneB, { ref: ana.user.refCode });
check('sin nombre, sale del correo, y cuenta quien invitó', beto.created && beto.user.referredBy === ana.user.id, beto);
check('nadie entra en el teléfono de otra persona', (await google('beto', phoneA)).code === 'DEVICE_TAKEN');
check('un nombre en uso se rechaza', (await google('caro', phone(), { username: beto.user.username })).code === 'NAME_TAKEN');
const race = await Promise.all(((d) => ['r1', 'r2', 'r3', 'r4'].map(n => google(n, d)))(phone()));
check('cuatro altas a la vez en un teléfono: solo una pasa', race.filter(r => r.created).length === 1, race);

// Excepciones y avisos en el panel
const row = async (id) => raw('GET', `/admin/users/${id}`, undefined, admin);
await raw('POST', `/admin/users/${ana.user.id}/device`, { free: true }, admin);
const dani = await google('dani', phoneA);
check('con permiso para compartir, entra otra persona', dani.created, dani);
check('y las dos siguen entrando', (await google('ana', phoneA)).status === 200 && (await google('dani', phoneA)).status === 200);
check('una tercera no', (await google('eva', phoneA)).code === 'DEVICE_TAKEN');
check('el panel las relaciona', (await row(dani.user.id)).sharedWith.some(o => o.id === ana.user.id && o.same));
const traits = `t${uniq}`;
const [f, g] = [await google('fede', phone(traits)), await google('gabi', phone(traits))];
check('incógnito en un aparato igual: pasa, pero sale como posible', (await row(g.user.id)).sharedWith.some(o => o.id === f.user.id && !o.same));
check('borrar una cuenta libera su teléfono', (await raw('DELETE', `/admin/users/${beto.user.id}`, { confirm: beto.user.username }, admin)).ok && (await google('hugo', phoneB)).created);

// Cuentas con contraseña
await settings({ google_only_signup: 0 });
const phoneI = phone();
const iris = await register(`iris_${uniq}`, phoneI);
check('con la regla quitada se puede con contraseña', iris.user?.googleLinked === false, iris);
check('entrar con contraseña respeta el teléfono', (await login(`iris_${uniq}`, phoneI)).status === 200 && (await login(`iris_${uniq}`, phoneA)).code === 'DEVICE_TAKEN');
const mine = { token: iris.token };
await raw('POST', `/admin/users/${iris.user.id}/adjust`, { amount: 100, currency: 'USDT', reason: 'prueba' }, admin);
const withdraw = () => raw('POST', '/wallet/withdrawals', { amount: 50, network: 'BEP20', address: `0x${'a'.repeat(40)}` }, mine);
check('sin Google no se retira', (await withdraw()).code === 'GOOGLE_NEEDED');
const link = (name, password) => raw('POST', '/auth/google/link', { credential: credential(name), password }, mine);
check('vincular pide la contraseña', (await link('iris', 'mala')).status === 400);
check('no se vincula el Google de otra cuenta', (await link('ana', 'Password123')).code === 'GOOGLE_USED');
const linked = await link('iris', 'Password123');
check('se vincula y toma el correo de Google', linked.user?.googleLinked && linked.user.email === `iris.${uniq}@gmail.com`, linked);
check('ya se puede retirar', (await withdraw()).status === 200);
check('y entrar con Google en la misma cuenta', (await google('iris', phoneI)).user?.id === iris.user.id);
await settings({ google_only_signup: 1 });

console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
