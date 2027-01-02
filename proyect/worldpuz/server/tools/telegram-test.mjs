// La entrada desde Telegram y el video de AdsGram, contra una API con una base DE PRUEBAS arrancada así:
//   TELEGRAM_BOT_TOKEN=1:prueba ADSGRAM_BLOCK_ID=123 JWT_SECRET=(32 caracteres o más, el mismo en la prueba) RATE_LIMIT_SCALE=100 node server/src/index.js
// Uso: JWT_SECRET=... ADMIN_PASSWORD=... node server/tools/telegram-test.mjs http://localhost:4000
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const { isTonAddress } = require('../src/lib/util.js');

const BASE = process.argv[2] || 'http://localhost:4000';
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`); };
const raw = async (method, path, body, { token, device } = {}) => {
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(device && { 'X-Device': device }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, ...await res.json().catch(() => ({})) };
};
const phone = () => `${crypto.randomBytes(16).toString('hex')}.${crypto.randomBytes(4).toString('hex')}`;
const base = Date.now();
export const sign = (fields, token = '1:prueba') => {
  const all = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'x', signature: 'abc', ...fields };
  const text = Object.keys(all).sort().map(k => `${k}=${all[k]}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  return new URLSearchParams({ ...all, hash: crypto.createHmac('sha256', key).update(text).digest('hex') }).toString();
};
const tg = (n, start, more = {}) => sign({ user: JSON.stringify({ id: base + n, first_name: 'Ñandú & co', username: `tg_${n}_${uniq}` }), ...(start && { start_param: start }), ...more });
const enter = (initData, device = phone(), path = '', body = {}) => raw('POST', `/auth/telegram${path}`, { initData, ...body }, { device });

const admin = { token: (await raw('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).token };
await raw('PUT', '/admin/settings', { google_only_signup: 0, google_confirm: 1, one_account_per_device: 1, email_code: 0, ad_seconds: 3, streak_ad: 1 }, admin);
check('la web sabe que hay mini app', (await raw('GET', '/config')).telegram?.url.startsWith('https://t.me/') && (await raw('GET', '/config')).telegram.video);

// La firma
const good = tg(1);
check('con otro token se rechaza', (await enter(sign({ user: '{"id":5}' }, '2:otro'))).code === 'TELEGRAM_INVALID');
check('con un dato cambiado se rechaza', (await enter(good.replace('query_id=x', 'query_id=y'))).code === 'TELEGRAM_INVALID');
check('sin firma se rechaza', (await enter('user=%7B%22id%22%3A5%7D')).code === 'TELEGRAM_INVALID');
check('sin usuario se rechaza', (await enter(sign({}))).code === 'TELEGRAM_INVALID');
check('vieja se rechaza', (await enter(tg(1, '', { auth_date: String(Math.floor(Date.now() / 1000) - 90000) }))).code === 'TELEGRAM_OLD');
check('vacía se rechaza', (await enter(undefined)).status === 400);

// Cuenta nueva
const device = phone();
const first = await enter(good, device);
check('quien llega por primera vez elige nombre', first.newcomer && first.name === `tg_1_${uniq}` && !first.token, first);
const ana = await enter(good, device, '/create', { username: `tana_${uniq}` });
check('crea su cuenta', ana.token && ana.user.telegramLinked && !ana.user.googleLinked && !ana.user.email, ana);
check('la segunda vez entra sola', (await enter(good, device)).user?.id === ana.user.id);
check('no crea otra con el mismo Telegram', (await enter(good, phone(), '/create', { username: `otra_${uniq}` })).code === 'TELEGRAM_USED');
check('otro Telegram en el mismo teléfono no crea cuenta', (await enter(tg(2), device, '/create', { username: `otra_${uniq}` })).code === 'DEVICE_TAKEN');
const two = await Promise.all([1, 2].map(i => enter(tg(3), phone(), '/create', { username: `doble${i}_${uniq}` })));
check('dos altas a la vez dejan una', two.filter(r => r.token).length === 1, two);
const beto = await enter(tg(4, `r_${ana.user.refCode}`), phone(), '/create', { username: `tbeto_${uniq}`, ref: ana.user.refCode });
check('cuenta quien invitó', beto.user?.referredBy === ana.user.id, beto);

// Jugar y el video
const day = await raw('GET', '/tasks', null, ana);
check('juega sin confirmar Google', (await raw('POST', '/rewards/ad', { kind: 'puzzle', refId: 1 }, ana)).code === 'NOT_PENDING');
const streak = { kind: 'streak', refId: day.streak?.dayKey ?? day.streak?.refId ?? day.streak?.key };
const ad = await raw('POST', '/rewards/ad', { ...streak, telegram: true }, ana);
check('en Telegram toca el video de AdsGram', ad.provider === 'adsgram' && ad.blockId === '123' && ad.seconds === 3, { ad, streak: day.streak });
check('en la web no', (await raw('POST', '/rewards/ad', streak, ana)).provider === 'own');
check('no se cobra antes de tiempo', (await raw('POST', '/rewards/claim', { ...streak, adId: ad.adId, token: ad.token }, ana)).code === 'AD_NOT_FINISHED');
await new Promise(r => setTimeout(r, 3100));
check('se cobra al terminar', (await raw('POST', '/rewards/claim', { ...streak, adId: ad.adId, token: ad.token }, ana)).status === 200);
check('no se cobra dos veces', (await raw('POST', '/rewards/claim', { ...streak, adId: ad.adId, token: ad.token }, ana)).status === 400);

// Misma cuenta en la web y en Telegram
const webPhone = phone();
const carla = await raw('POST', '/auth/register', { username: `carla_${uniq}`, email: `carla${uniq}@gmail.com`, password: 'Password123' }, { device: webPhone });
const passOf = async (who, extra) => new URL((await raw('POST', '/auth/pass', { to: 'telegram', ...extra }, who)).url).searchParams.get('startapp');
const old = { token: jwt.sign({ ...jwt.decode(carla.token), iat: Math.floor(Date.now() / 1000) - 3600 }, process.env.JWT_SECRET) };
check('con la sesión vieja pide la contraseña', (await raw('POST', '/auth/pass', { to: 'telegram' }, old)).code === 'PASSWORD_NEEDED');
check('con ella da el pase', !!await passOf(old, { password: 'Password123' }));
const pass = await passOf(carla);
const arrives = await enter(tg(5, pass));
check('pregunta antes de unir', arrives.newcomer && arrives.link?.username === `carla_${uniq}`, arrives);
check('un Telegram ya unido no toma otra cuenta', (await enter(tg(1, pass), device, '/link', { usePass: true })).code === 'TELEGRAM_USED');
const tgPhone = phone();
const linked = await enter(tg(5, pass), tgPhone, '/link', { usePass: true });
check('une y entra en la misma cuenta', linked.user?.id === carla.user.id && linked.user.telegramLinked, linked);
check('el pase vale una vez', (await enter(tg(6, pass), phone(), '/link', { usePass: true })).code === 'PASS_EXPIRED');
check('otro Telegram no se une a esa cuenta', (await enter(tg(6), phone(), '/link', { identifier: `carla_${uniq}`, password: 'Password123' })).code === 'TELEGRAM_USED');
await raw('POST', '/auth/register', { username: `dario_${uniq}`, email: `dario${uniq}@gmail.com`, password: 'Password123' }, { device: phone() });
check('con mala contraseña no se une', (await enter(tg(7), phone(), '/link', { identifier: `dario_${uniq}`, password: 'nada12345' })).status === 400);
check('con la buena sí', (await enter(tg(7), phone(), '/link', { identifier: `dario_${uniq}`, password: 'Password123' })).user?.username === `dario_${uniq}`);

// Una cuenta abierta dentro de Telegram sin estar unida
const eva = await raw('POST', '/auth/register', { username: `eva_${uniq}`, email: `eva${uniq}@gmail.com`, password: 'Password123' }, { device: phone() });
const join = (initData, who) => raw('POST', '/auth/telegram/join', { initData }, who);
check('unir la cuenta abierta exige sesión y firma', (await join(tg(20), {})).status === 401 && (await join('x', eva)).code === 'TELEGRAM_INVALID');
check('no con un Telegram de otra cuenta', (await join(good, eva)).code === 'TELEGRAM_USED');
const joined = await join(tg(20), eva);
check('une la cuenta abierta y ya juega sin Google', joined.user?.id === eva.user.id && joined.user.telegramId === String(base + 20) && (await raw('POST', '/game/start', {}, joined)).code !== 'GOOGLE_CONFIRM', joined);
check('y no se cambia por otro Telegram', (await join(tg(21), joined)).code === 'TELEGRAM_USED');

// De Telegram al navegador
check('una sesión sin la firma no saca el pase', (await raw('POST', '/auth/pass', { to: 'web' }, ana)).code === 'TELEGRAM_INVALID');
check('ni con la firma de otra persona', (await raw('POST', '/auth/pass', { to: 'web', initData: tg(4) }, ana)).code === 'TELEGRAM_INVALID');
const web = await raw('POST', '/auth/pass', { to: 'web', initData: good }, ana);
check('el pase dice de quién es', (await raw('POST', '/auth/pass/check', { pass: web.pass })).username === `tana_${uniq}`);
check('un pase de navegador no une un Telegram', (await enter(tg(8, web.pass), phone(), '/link', { usePass: true })).code === 'PASS_EXPIRED');
check('abre la cuenta en el navegador', (await raw('POST', '/auth/pass/enter', { pass: web.pass }, { device: phone() })).user?.id === ana.user.id);
check('y solo una vez', (await raw('POST', '/auth/pass/enter', { pass: web.pass }, { device: phone() })).code === 'PASS_EXPIRED');

// Suspendida y borrada
await raw('POST', `/admin/users/${beto.user.id}/suspend`, {}, admin);
const s = await enter(tg(4));
check('suspendida no entra', s.code === 'SUSPENDED', s);

const gone = await raw('DELETE', `/admin/users/${carla.user.id}`, { confirm: `carla_${uniq}`, username: `carla_${uniq}`, reason: 'prueba' }, admin);
check('borrada libera su Telegram', gone.status === 200 && (await enter(tg(5))).newcomer, gone);

// Red TON
check('dirección de TON correcta', isTonAddress('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'));
check('con una letra cambiada no', !isTonAddress('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDt') && !isTonAddress('0x1'));

console.log(`\n${ok} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
