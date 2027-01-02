// Anuncios y tareas de una red externa (lib/adwall.js), contra una API con una base DE PRUEBAS arrancada así:
//   LOOTABLY_WALL_URL='https://wall.example/?placementID=x&userID={USER_ID}' LOOTABLY_SECRET=prueba RATE_LIMIT_SCALE=100 npm start
//   o con OIII_API_KEY=clave OIII_SECRET=prueba OIII_API_TOKEN=token OIII_API_BASE=http://localhost:4900 (esta prueba hace de oiii ahí; y AOYTASKS_API_KEY=clave AOYTASKS_SECRET=prueba, retirada) en lugar de las dos de Lootably.
// Uso: ADMIN_PASSWORD=... npm run adwall -- http://localhost:4000 [oiii|lootably]
import crypto from 'node:crypto';

const BASE = process.argv[2] || 'http://localhost:4000';
const NET = process.argv[3] || 'oiii';
const AOY = NET !== 'lootably', OIII = NET === 'oiii';
const [OK, KO] = AOY ? ['ok', 'error'] : ['1', '0'];
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function raw(method, path, body, token) {
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: { 'X-Device': `${crypto.randomUUID()}.prueba`, ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, ...await res.json().catch(() => ({})) };
}
let n = 0;
const send = async (path, opts) => { const res = await fetch(`${BASE}/api/${path}`, opts); return `${res.status} ${await res.text()}`; };
// Un aviso como los de la red. `form` cambia cómo viaja el de AoyTasks.
async function postback(user, { id = `t${uniq}${n++}`, reward = '2.00', reversed = false, sign, form = (x) => new URLSearchParams(x), ...over } = {}) {
  if (!AOY) {
    const q = { userID: String(user), transactionID: id, ip: '10.0.0.1', revenue: '0.0040', currencyReward: reward, status: reversed ? '0' : '1', offerName: 'Video & más', ...over };
    q.hash = sign ?? crypto.createHash('sha256').update(q.userID + q.ip + q.revenue + q.currencyReward + 'prueba').digest('hex');
    return send(`lootably/postback?${new URLSearchParams(q)}`);
  }
  const q = { subId: String(user), transId: id, offer_name: 'Video & más', reward, payout: '0.004', status: reversed ? '2' : '1', userIp: '10.0.0.1', debug: '0', ...over };
  q.signature = sign ?? crypto.createHmac('sha256', 'prueba').update(q.transId + q.subId + q.reward).digest('hex');
  if (OIII) q.signature2 = sign ?? crypto.createHmac('sha256', 'prueba').update([q.subId, q.transId, q.reward, q.payout, q.status, q.debug].join('|')).digest('hex');
  return send(`${NET}/postback`, { method: 'POST', body: form(q) });
}

const admin = (await raw('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).token;
const settings = (s) => raw('PUT', '/admin/settings', s, admin);
const original = await raw('GET', '/admin/settings', undefined, admin);
await settings({ roulette_enabled: '1' }); // sale apagada
await settings({ ad_seconds: 1, min_game_seconds: 1, free_daily_puzzles: 5, free_puzzle_reward_coins: 1, roulette_free_spins: 1, adwall_enabled: 1, adwall_fallback_minutes: 10, puzzle_ad_for_plans: 0 });
const user = async (name) => { const r = await raw('POST', '/auth/register', { username: `${name}${uniq}`, email: `${name}${uniq}@gmail.com`, password: 'Password123' }); return { id: r.user.id, token: r.token }; };
const A = await user('lota'), B = await user('lotb');
const as = (u) => (method, path, body) => raw(method, path, body, u.token);
const a = as(A);
const coins = async () => (await a('GET', '/auth/me')).wallet.coins;
async function play(call = a) {
  const { session: s } = await call('POST', '/game/start', {});
  await sleep(1100);
  const { result } = await call('POST', '/game/finish', { sessionId: s.sessionId, token: s.token, placements: s.trayOrder });
  return { ...result, ref: { kind: 'puzzle', refId: result.resultId } };
}

// API de oiii simulada.
let api = { status: 500, body: {} }, asked = [];
const item = (id, reward, ad_type, url = `https://oiii.si/view/${id}`) => ({ id, title: `A${id}`, duration: '20', reward, url, ad_type });
const fake = OIII && (await import('node:http')).createServer((req, res) => {
  asked.push(req);
  res.writeHead(api.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(api.body));
}).listen(4900);

const p1 = await play();
check('el puzzle queda pendiente', p1.needsAd && await coins() === 0, p1);
let ad = await a('POST', '/rewards/ad', p1.ref);
check('abre el muro con el número del usuario', ad.provider === 'wall' && ad.url === (AOY ? `https://oiii.si/offerwall/clave/${A.id}?tab=ptc` : `https://wall.example/?placementID=x&userID=${A.id}`) && ad.ownInMs > 590000 && !ad.token && ad.walls.length === 1, ad);
if (OIII) {
  check('si la API de oiii falla, queda su lista', ad.ads.length === 0 && asked.length === 1);
  api = { status: 200, body: { data: [item(1, '9', 'Window'), item(2, '1', 'Iframe'), item(3, '3', 'Iframe'), item(4, '99', 'Iframe', 'https://otra.example/')] } };
  const direct = (await a('POST', '/rewards/ad', p1.ref)).ads;
  check('elige primero los que se ven dentro y pagan más', direct.map(x => x.title).join() === 'A3,A2,A1' && direct[0].inside && !direct[2].inside && direct[0].seconds === 20, direct);
  const last = asked.at(-1);
  check('la petición lleva usuario y token', last.url.startsWith(`/api/clave/${A.id}/`) && last.headers.authorization === 'Bearer token' && 'user-ua' in last.headers);
  const before = asked.length;
  check('mirar si está listo no pide anuncios', (await a('POST', '/rewards/ad', { ...p1.ref, check: true })).ads.length === 0 && asked.length === before);
}
await sleep(1100);
let r = await a('POST', '/rewards/claim', p1.ref);
check('esperar sin hacer la tarea no paga', r.code === 'AD_REQUIRED', r);
r = await a('POST', '/rewards/ad', { ...p1.ref, own: true });
check('el anuncio de la web no sale antes de tiempo', r.code === 'AD_REQUIRED', r);

check('firma falsa', await postback(A.id, { sign: 'ab'.repeat(32) }) === `403 ${KO}`);
check('sin firma', await postback(A.id, { sign: '' }) === `403 ${KO}`);
check('usuario que no existe', await postback(99999999) === `404 ${KO}`);
check('importe no válido', await postback(A.id, { reward: '-5' }) === `400 ${KO}`);
check('una devolución desconocida no cambia nada', await postback(A.id, { reversed: true }) === `200 ${OK}` && await coins() === 0);
if (AOY) {
  check('un aviso de prueba no paga', await postback(A.id, { debug: '1' }) === '200 ok' && await coins() === 0);
  const multi = (x) => { const f = new FormData(); for (const [k, v] of Object.entries(x)) f.append(k, v); return f; };
  check('también se entiende como multipart', await postback(A.id, { debug: '1', form: multi }) === '200 ok');
  if (OIII) {
    const old = { subId: String(A.id), transId: `a${uniq}`, reward: '1.00', status: '1', debug: '1' };
    old.signature = crypto.createHmac('sha256', 'prueba').update(old.transId + old.subId + old.reward).digest('hex');
    check('AoyTasks, retirada, aún atiende sus avisos', await send('aoytasks/postback', { method: 'POST', body: new URLSearchParams(old) }) === '200 ok');
    const q = { subId: String(A.id), transId: `f${uniq}`, reward: '2.00', payout: '0.004', status: '1', debug: '0' };
    q.signature2 = crypto.createHmac('sha256', 'prueba').update(Object.values(q).join('|')).digest('hex');
    check('la firma cubre también el pago', await send('oiii/postback', { method: 'POST', body: new URLSearchParams({ ...q, payout: '9' }) }) === '403 error' && await coins() === 0);
  }
  check('un estado desconocido se rechaza', await postback(A.id, { status: '7' }) === '400 error' && await coins() === 0);
}
await postback(A.id, { id: `dev${uniq}` });
const paid = await coins();
const back = await Promise.all([1, 2].map(() => postback(A.id, { id: `dev${uniq}`, reversed: true })));
check('anular una tarea la descuenta una vez y ya no desbloquea', paid === 2 && back.every(x => x === `200 ${OK}`) && await coins() === 0 && (await a('POST', '/rewards/claim', p1.ref)).code === 'AD_REQUIRED', { paid, back });
const same = { id: `rep${uniq}` };
const reps = await Promise.all([1, 2, 3].map(() => postback(A.id, same)));
check('la misma tarea repetida paga una vez', reps.every(x => x === `200 ${OK}`) && await coins() === 2, { reps, coins: await coins() });

r = await as(B)('POST', '/rewards/claim', p1.ref);
check('otro usuario no puede canjear', r.code === 'NOT_PENDING', r);
const p2 = await play();
let list = await a('GET', '/rewards/pending');
list = Object.values(list).filter(x => x?.kind);
check('una tarea desbloquea un solo premio', list.length === 2 && list.filter(x => !x.needsAd).length === 1, list);
ad = await a('POST', '/rewards/ad', p2.ref);
check('con una tarea hecha no hay que abrir el muro', ad.ready === true, ad);
const both = await Promise.all([p1.ref, p2.ref, p1.ref].map(x => a('POST', '/rewards/claim', x)));
check('tres canjes a la vez con una tarea pagan uno', both.filter(x => x.status === 200).length === 1 && await coins() === 3, both);

const left = Object.values(await a('GET', '/rewards/pending')).find(x => x?.kind);
await settings({ adwall_fallback_minutes: 0 });
ad = await a('POST', '/rewards/ad', left);
r = await a('POST', '/rewards/ad', { ...left, own: true });
check('con 0 minutos no hay anuncio de la web', ad.ownInMs === null && r.code === 'AD_REQUIRED', { ad, r });
await settings({ adwall_fallback_minutes: 0.01 }); 
await sleep(700); // la espera cuenta desde que se abrió el muro
ad = await a('POST', '/rewards/ad', { ...left, own: true });
r = await a('POST', '/rewards/claim', { ...left, ...ad });
check('pasada la espera sale el de la web, con su tiempo', ad.provider === 'own' && r.code === 'AD_NOT_FINISHED', { ad, r });
await sleep(1100);
r = await a('POST', '/rewards/claim', { ...left, ...ad });
check('y al terminar paga', r.status === 200 && await coins() === 4, r);

await settings({ adwall_fallback_minutes: 10 });
const prize = await raw('POST', '/admin/roulette', { label: 'Prueba', coins: 7, weight: 1000000 }, admin);
const spin = await a('POST', '/rewards/roulette/spin', {});
await raw('DELETE', `/admin/roulette/${prize.id}`, undefined, admin);
const sref = { kind: 'spin', refId: spin.spinId };
check('la ruleta pide tarea', spin.needsAd && (await a('POST', '/rewards/claim', sref)).code === 'AD_REQUIRED', spin);
await postback(A.id, { reward: '0' });
r = await a('POST', '/rewards/claim', sref);
check('y paga al confirmarse', r.status === 200 && Math.abs(await coins() - 4 - spin.coins) < 0.001, r);

await raw('POST', '/admin/plans', { name: `P${uniq}`, level: 1, price: 1, rewardCoins: 1, dailyCoins: 1, puzzlesPerDay: 5, durationDays: 30 }, admin); // la base nueva no trae planes
const plan = Object.values(await raw('GET', '/plans')).find(p => p?.price !== undefined || p?.dailyCoins !== undefined);
await raw('POST', `/admin/users/${B.id}/adjust`, { amount: 10000, currency: 'USDT', reason: 'prueba' }, admin);
await as(B)('POST', `/plans/${plan.id}/purchase`, {});
check('con plan, el puzzle no pide tarea', (await play(as(B))).needsAd === false);
await settings({ puzzle_ad_for_plans: 1 });
check('salvo que se active en el panel', (await play(as(B))).needsAd === true);
const s = await raw('GET', '/admin/settings/adwall', undefined, admin);
check('el panel ve lo confirmado', s.network === { aoytasks: 'AoyTasks', oiii: 'oiii', lootably: 'Lootably' }[NET] && s.tasks >= 2 && s.revenueUsd > 0 && !JSON.stringify(s).includes('prueba'), s);

const { status, ...before } = original;
await settings(before);
console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
