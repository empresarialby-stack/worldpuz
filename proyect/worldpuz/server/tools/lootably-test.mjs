// Anuncios y tareas de Lootably, contra una API con una base DE PRUEBAS arrancada así:
//   LOOTABLY_WALL_URL='https://wall.example/?placementID=x&userID={USER_ID}' LOOTABLY_SECRET=prueba RATE_LIMIT_SCALE=100 npm start
// Uso: ADMIN_PASSWORD=... npm run lootably -- http://localhost:4000
import crypto from 'node:crypto';

const BASE = process.argv[2] || 'http://localhost:4000';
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
async function postback(userID, over = {}) {
  const q = { userID: String(userID), transactionID: `t${uniq}${n++}`, ip: '10.0.0.1', revenue: '0.0040', currencyReward: '2.00', status: '1', offerName: 'Video & más', ...over };
  q.hash ??= crypto.createHash('sha256').update(q.userID + q.ip + q.revenue + q.currencyReward + 'prueba').digest('hex');
  const res = await fetch(`${BASE}/api/lootably/postback?${new URLSearchParams(q)}`);
  return `${res.status} ${await res.text()}`;
}

const admin = (await raw('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).token;
const settings = (s) => raw('PUT', '/admin/settings', s, admin);
const original = await raw('GET', '/admin/settings', undefined, admin);
await settings({ roulette_enabled: '1' }); // sale apagada
await settings({ ad_seconds: 1, min_game_seconds: 1, free_daily_puzzles: 5, free_puzzle_reward_coins: 1, roulette_free_spins: 1, lootably_enabled: 1, lootably_fallback_minutes: 10, puzzle_ad_for_plans: 0 });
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

const p1 = await play();
check('el puzzle queda pendiente', p1.needsAd && await coins() === 0, p1);
let ad = await a('POST', '/rewards/ad', p1.ref);
check('abre el muro con el número del usuario', ad.provider === 'lootably' && ad.url === `https://wall.example/?placementID=x&userID=${A.id}` && ad.ownInMs > 590000 && !ad.token, ad);
await sleep(1100);
let r = await a('POST', '/rewards/claim', p1.ref);
check('esperar sin hacer la tarea no paga', r.code === 'AD_REQUIRED', r);
r = await a('POST', '/rewards/ad', { ...p1.ref, own: true });
check('el anuncio de la web no sale antes de tiempo', r.code === 'AD_REQUIRED', r);

check('firma falsa', await postback(A.id, { hash: 'ab'.repeat(32) }) === '403 0');
check('sin firma', await postback(A.id, { hash: '' }) === '403 0');
check('usuario que no existe', await postback(99999999) === '404 0');
check('importe no válido', await postback(A.id, { currencyReward: '-5' }) === '400 0');
check('una devolución no paga', await postback(A.id, { status: '0' }) === '200 1' && await coins() === 0);
const same = { transactionID: `rep${uniq}` };
const reps = await Promise.all([1, 2, 3].map(() => postback(A.id, same)));
check('la misma tarea repetida paga una vez', reps.every(x => x === '200 1') && await coins() === 2, { reps, coins: await coins() });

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
await settings({ lootably_fallback_minutes: 0 });
ad = await a('POST', '/rewards/ad', left);
r = await a('POST', '/rewards/ad', { ...left, own: true });
check('con 0 minutos no hay anuncio de la web', ad.ownInMs === null && r.code === 'AD_REQUIRED', { ad, r });
await settings({ lootably_fallback_minutes: 0.01 }); 
await sleep(700); // la espera cuenta desde que se abrió el muro
ad = await a('POST', '/rewards/ad', { ...left, own: true });
r = await a('POST', '/rewards/claim', { ...left, ...ad });
check('pasada la espera sale el de la web, con su tiempo', ad.provider === 'own' && r.code === 'AD_NOT_FINISHED', { ad, r });
await sleep(1100);
r = await a('POST', '/rewards/claim', { ...left, ...ad });
check('y al terminar paga', r.status === 200 && await coins() === 4, r);

await settings({ lootably_fallback_minutes: 10 });
const prize = await raw('POST', '/admin/roulette', { label: 'Prueba', coins: 7, weight: 1000000 }, admin);
const spin = await a('POST', '/rewards/roulette/spin', {});
await raw('DELETE', `/admin/roulette/${prize.id}`, undefined, admin);
const sref = { kind: 'spin', refId: spin.spinId };
check('la ruleta pide tarea', spin.needsAd && (await a('POST', '/rewards/claim', sref)).code === 'AD_REQUIRED', spin);
await postback(A.id, { currencyReward: '0' });
r = await a('POST', '/rewards/claim', sref);
check('y paga al confirmarse', r.status === 200 && Math.abs(await coins() - 4 - spin.coins) < 0.001, r);

const plan = Object.values(await raw('GET', '/plans')).find(p => p?.price !== undefined || p?.dailyCoins !== undefined);
await raw('POST', `/admin/users/${B.id}/adjust`, { amount: 10000, currency: 'USDT', reason: 'prueba' }, admin);
await as(B)('POST', `/plans/${plan.id}/purchase`, {});
check('con plan, el puzzle no pide tarea', (await play(as(B))).needsAd === false);
await settings({ puzzle_ad_for_plans: 1 });
check('salvo que se active en el panel', (await play(as(B))).needsAd === true);
const s = await raw('GET', '/admin/settings/lootably', undefined, admin);
check('el panel ve lo confirmado', s.configured && s.tasks >= 2 && s.revenueUsd > 0 && !JSON.stringify(s).includes('prueba'), s);

const { status, ...before } = original;
await settings(before);
console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
