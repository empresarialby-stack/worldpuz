// Google obligatorio y una cuenta por teléfono, contra una API con una base DE PRUEBAS arrancada así:
//   GOOGLE_CLIENT_ID=prueba MAIL_SCRIPT_URL=https://script.google.com/macros/s/prueba/exec RATE_LIMIT_SCALE=100 node -r ./server/tools/fake-google.cjs server/src/index.js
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
await settings({ google_only_signup: 1, google_to_withdraw: 1, one_account_per_device: 1, email_code: 0 });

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

// El botón con el diseño de la web entrega un permiso de acceso en vez de una credencial
const access = (name, claims, opts, device = phone(), body) => raw('POST', '/auth/google', { access: credential(name, claims, opts), ...body }, { device });
const jose = await access('jose');
check('se entra con el botón propio', jose.created && jose.user.email === `jose.${uniq}@gmail.com`, jose);
check('un permiso dado a otra web se rechaza', (await access('jose', {}, { aud: 'otra' })).code === 'GOOGLE_INVALID');
check('un permiso inventado se rechaza', (await access('jose', {}, { key: stranger })).code === 'GOOGLE_INVALID');
check('un permiso con el correo sin verificar se rechaza', (await access('jose', { email_verified: false })).code === 'GOOGLE_INVALID');

// Código por correo
await settings({ email_code: 1 });
const mailTo = (name) => JSON.parse(fs.readFileSync(`${os.tmpdir()}/worldpuz-fake-mail/${name}.${uniq}@gmail.com`));
const codeFor = (name) => /^\d{6}/.exec(mailTo(name).subject)[0];
const send = (ticket, code, device) => raw('POST', '/auth/code', { ticket, code }, { device });
const phoneK = phone();
const kike = await access('kike', {}, {}, phoneK, { username: `kike_${uniq}`, ref: ana.user.refCode });
check('una cuenta nueva pide el código y aún no entra', kike.codeRequired && !kike.token && !kike.user && !JSON.stringify(kike).includes(codeFor('kike')), kike);
check('y todavía no existe', !(await raw('GET', `/admin/users?q=kike_${uniq}`, undefined, admin))[0]);
const good = codeFor('kike');
check('un código equivocado no vale', (await send(kike.ticket, good === '000000' ? '000001' : '000000', phoneK)).code === 'CODE_WRONG');
check('el código de otro ticket no vale', (await send('f'.repeat(48), good, phoneK)).code === 'CODE_EXPIRED');
const both = await Promise.all([send(kike.ticket, good, phoneK), send(kike.ticket, good, phoneK)]);
const done = both.find(r => r.token);
check('el bueno crea la cuenta, una sola vez', both.filter(r => r.token).length === 1 && done.user.username === `kike_${uniq}` && done.user.referredBy === ana.user.id, both);
check('la segunda vez ya no lo pide', !!(await access('kike', {}, {}, phoneK)).token);
check('otro teléfono con cuenta se rechaza antes de mandar nada', (await access('leo', {}, {}, phoneK)).code === 'DEVICE_TAKEN' && !fs.existsSync(`${os.tmpdir()}/worldpuz-fake-mail/leo.${uniq}@gmail.com`));
const joseAgain = await access('jose');
check('quien ya entraba con Google lo escribe una vez', joseAgain.codeRequired && (await send(joseAgain.ticket, codeFor('jose'))).user?.id === jose.user.id && !!(await access('jose')).token);
const mia = await access('mia');
const wrong = await Promise.all(Array.from({ length: 8 }, () => send(mia.ticket, 'nada')));
check('con cinco fallos deja de valer, aunque luego sea el bueno', wrong.filter(r => r.code === 'CODE_WRONG').length === 4 && (await send(mia.ticket, codeFor('mia'))).code === 'CODE_EXPIRED', wrong);
check('hay que esperar para pedir otro', (await raw('POST', '/auth/code/resend', { ticket: mia.ticket })).code === 'WAIT');
const many = [];
for (let i = 0; i < 6; i++) many.push((await access('mia')).status);
check('cinco códigos por hora a un mismo correo', many.filter(x => x === 200).length === 4 && many.at(-1) === 429, many);
const failed = await access('sincorreo');
check('si el correo no sale, lo dice y no crea nada', failed.status === 503 && /correo/.test(failed.error), failed);
await settings({ google_only_signup: 0 });
const nora = `nora.${uniq}`;
const reg = await raw('POST', '/auth/register', { username: `nora_${uniq}`, email: `${nora}@gmail.com`, password: 'Password123' }, { device: phone() });
const noraIn = await send(reg.ticket, codeFor('nora'), phone());
check('el registro con contraseña también lo pide', reg.codeRequired && !!noraIn.token, noraIn);
const tie = await raw('POST', '/auth/google/link', { access: credential('noragoogle'), password: 'Password123' }, { token: noraIn.token });
const tied = await send(tie.ticket, codeFor('noragoogle'));
check('vincular Google lo pide y después queda vinculado', tie.codeRequired && tied.user?.googleLinked && !tied.token, tied);
await settings({ google_only_signup: 1 });

// Un invitado es válido con Google y un día completo, en cualquier orden
await settings({ google_only_signup: 0, email_code: 0, min_game_seconds: 0, free_daily_puzzles: 2, referral_approved_coins: 1 });
const host = await google('anfitrion', phone());
const hostRefs = () => raw('GET', '/referrals', undefined, { token: host.token });
const playOne = async (u) => { const { session: x } = await raw('POST', '/game/start', {}, u); await raw('POST', '/game/finish', { sessionId: x.sessionId, token: x.token, placements: x.trayOrder }, u); };
const g1 = await google('invgoogle', phone(), { ref: host.user.refCode });
await playOne(g1);
check('con Google y un solo puzzle aún no es válido', (await hostRefs()).guests[0].missing.join() === 'day');
await playOne(g1);
let hr = await hostRefs();
check('con Google y el día completo es válido y paga 1 CPZ', hr.stats.approved === 1 && hr.stats.bonusesCredited === 1, hr);
const g2 = await raw('POST', '/auth/register', { username: `sing_${uniq}`, email: `sing.${uniq}@gmail.com`, password: 'Password123', ref: host.user.refCode }, { device: phone() });
await playOne(g2); await playOne(g2);
hr = await hostRefs();
check('sin Google no es válido aunque complete el día', hr.stats.approved === 1 && hr.stats.ranked === 1 && hr.guests[0].missing.join() === 'google', hr);
await raw('POST', '/auth/google/link', { access: credential('singgoogle'), password: 'Password123' }, g2);
hr = await hostRefs();
check('al vincular Google pasa a ser válido', hr.stats.approved === 2 && hr.stats.ranked === 2 && hr.stats.bonusesCredited === 2, hr);
await settings({ google_only_signup: 1 });

console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
