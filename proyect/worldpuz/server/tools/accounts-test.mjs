// Google obligatorio y una cuenta por teléfono, contra una API con una base DE PRUEBAS arrancada así:
//   JWT_SECRET=(32 caracteres o más, el mismo en la prueba) GOOGLE_CLIENT_ID=prueba MAIL_SCRIPT_URL=https://script.google.com/macros/s/prueba/exec RATE_LIMIT_SCALE=100 node -r ./server/tools/fake-google.cjs server/src/index.js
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
await settings({ google_only_signup: 1, google_confirm: 0, google_to_withdraw: 1, one_account_per_device: 1, email_code: 0 });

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

// Registro a mano: entra sin código y confirma su Google dentro
await settings({ google_only_signup: 0, google_confirm: 1, email_code: 1 });
const phoneM = phone();
const byHand = (username, body, device = phone()) => raw('POST', '/auth/register', { username, email: `${username}@gmail.com`, password: 'Password123', ...body }, { device });
check('a mano, un código de invitación falso se rechaza', (await byHand(`mano_${uniq}`, { ref: 'NOEXISTE' })).code === 'BAD_REF');
const mano = await byHand(`mano_${uniq}`, { ref: host.user.refCode }, phoneM);
check('a mano se crea con invitación y entra al momento', !!mano.token && !mano.user.googleLinked && mano.user.referredBy === host.user.id, mano);
check('una cuenta por teléfono también a mano', (await byHand(`otra_${uniq}`, {}, phoneM)).code === 'DEVICE_TAKEN');
const blocked = await Promise.all([['/game/start'], ['/rewards/claim', { kind: 'streak' }], ['/rewards/roulette/spin'], ['/events/start'], ['/wallet/swap', { amount: 1 }], ['/plans/1/purchase'], ['/tasks/1/start']].map(([p, b = {}]) => raw('POST', p, b, mano)));
check('sin confirmar no juega, no gana y no mueve dinero', blocked.every(r => r.status === 403 && r.code === 'GOOGLE_CONFIRM'), blocked);
check('pero mira su cuenta y escribe a soporte', (await raw('GET', '/game/status', undefined, mano)).status === 200 && (await raw('POST', '/support/tickets', { subject: 'Ayuda', message: 'No puedo confirmar' }, mano)).code !== 'GOOGLE_CONFIRM');
const old = { token: jwt.sign({ ...jwt.decode(mano.token), iat: Math.floor(Date.now() / 1000) - 3600 }, process.env.JWT_SECRET || 'x') };
const ask = await raw('POST', '/auth/google/link', { access: credential('mano') }, process.env.JWT_SECRET ? old : mano);
const confirmed = await send(ask.ticket, codeFor('mano'));
check('confirma con el código y sin contraseña, aunque entrara hace rato', ask.codeRequired && confirmed.user?.googleLinked && confirmed.user.email === `mano.${uniq}@gmail.com`, [ask, confirmed]);
check('y ya puede jugar', !!(await raw('POST', '/game/start', {}, mano)).session);
check('y entrar con su contraseña', !!(await login(`mano_${uniq}`, phoneM)).token);

// Entrar sin tropiezos
const again = (name, email) => raw('POST', '/auth/register', { username: name, email, password: 'Password123' }, { device: phone() });
check('dice si lo repetido es el correo o el nombre', (await again(`nuevo_${uniq}`, `mano.${uniq}@gmail.com`)).code === 'EMAIL_TAKEN' && (await again(`mano_${uniq}`, `otro${uniq}@gmail.com`)).code === 'NAME_TAKEN');
const phoneP = phone();
const pia = await raw('POST', '/auth/register', { username: ` pia_${uniq} `, email: `pia.${uniq}@gmail.com `, password: 'Password123' }, { device: phoneP });
check('los espacios que añade el teclado no estorban', pia.user?.username === `pia_${uniq}` && !!(await login(` pia_${uniq} `, phoneP)).token, pia);
const byGoogle = async (name, device) => { const a = await access(name, {}, {}, device); return a.codeRequired ? send(a.ticket, codeFor(name), device) : a; };
check('quien entra con Google en su teléfono conserva la contraseña', (await byGoogle('pia', phoneP)).user?.hasPassword === true && !!(await login(`pia_${uniq}`, phoneP)).token);
await raw('POST', '/auth/register', { username: `rita_${uniq}`, email: `rita.${uniq}@gmail.com`, password: 'Password123' }, { device: phone() });
const ritaPhone = phone();
check('desde otro teléfono la pierde, por si la creó otra persona', (await byGoogle('rita', ritaPhone)).user?.hasPassword === false && (await login(`rita_${uniq}`, ritaPhone)).status === 400);

// Contraseña olvidada
const forgot = (email, device) => raw('POST', '/auth/forgot', { email }, { device });
const newPass = (ticket, code, password, device) => raw('POST', '/auth/code', { ticket, code, password }, { device });
check('un correo sin cuenta se avisa', (await forgot(`nadie.${uniq}@gmail.com`, phone())).code === 'NO_ACCOUNT' && (await forgot(undefined, phone())).code === 'NO_ACCOUNT');
check('en el teléfono de otra persona no', (await forgot(`pia.${uniq}@gmail.com`, ritaPhone)).code === 'DEVICE_TAKEN');
const lost = await forgot(` PIA.${uniq}@gmail.com`, phoneP);
check('pide el código sin dar la sesión', lost.codeRequired && !lost.token, lost);
check('una contraseña corta no gasta el código', (await newPass(lost.ticket, codeFor('pia'), 'corta', phoneP)).status === 400);
check('un código malo no la cambia', (await newPass(lost.ticket, 'nada', 'NuevaClave1', phoneP)).code === 'CODE_WRONG');
const renewed = await newPass(lost.ticket, codeFor('pia'), 'NuevaClave1', phoneP);
check('con el bueno entra', renewed.user?.username === `pia_${uniq}` && (await raw('GET', '/auth/me', undefined, renewed)).status === 200, renewed);
check('cierra las demás sesiones y la vieja ya no vale', (await raw('GET', '/auth/me', undefined, pia)).status === 401 && (await login(`pia_${uniq}`, phoneP)).status === 400 && !!(await raw('POST', '/auth/login', { identifier: `pia_${uniq}`, password: 'NuevaClave1' }, { device: phoneP })).token);

// Nombre de usuario
const rename = (username, who = mano) => raw('POST', '/auth/username', { username }, who);
check('un nombre corto, reservado o en uso no vale', (await rename('ab')).status === 400 && (await rename('Soporte1')).status === 400 && (await rename(`ANA_${uniq}`)).code === 'NAME_TAKEN');
const names = await Promise.all([rename(`uno_${uniq}`), rename(`dos_${uniq}`)]);
const won = names.find(r => r.user);
check('se cambia una vez aunque lleguen dos a la vez', names.filter(r => r.user).length === 1 && !!won.user.nameChangeFrom, names);
check('y hay que esperar para otro', (await rename(`tres_${uniq}`)).code === 'NAME_WAIT');
check('se entra con el nombre nuevo y no con el anterior', !!(await login(won.user.username, phoneM)).token && (await login(`mano_${uniq}`, phoneM)).status === 400);
const pair = await Promise.all([rename(`igual_${uniq}`, ana), rename(`IGUAL_${uniq}`, host)]);
check('dos personas no se quedan el mismo nombre', pair.filter(r => r.user).length === 1 && pair.some(r => r.code === 'NAME_TAKEN'), pair);
await settings({ google_only_signup: 1, google_confirm: 0, email_code: 0 });

console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
