// Tareas, racha diaria, grupos y ruleta apagada, contra una API con una base DE PRUEBAS recién creada.
// Arranca la API con RATE_LIMIT_SCALE=100. Para probar los días de la racha mueve fechas en la base.
// Uso: ADMIN_PASSWORD=... DATABASE_URL=... npm run tasks -- http://localhost:4000
import pg from 'pg';

const BASE = process.argv[2] || 'http://localhost:4000';
const sql = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function raw(method, path, body, token) {
  const res = await fetch(`${BASE}/api${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Device': `${crypto.randomUUID()}.prueba`, ...(token && { Authorization: `Bearer ${token}` }) }
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
async function call(...args) {
  const r = await raw(...args);
  if (r.status !== 200) throw new Error(`${args[0]} ${args[1]}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
}
const refuses = async (name, code, ...args) => { const r = await raw(...args); check(name, r.status === 400 && (!code || r.json.code === code), r); };
let n = 0;
async function newUser(ref) {
  const username = `${'abcdefgh'[n++]}t_${uniq}`;
  const j = await call('POST', '/auth/register', { username, email: `${username}@gmail.com`, password: 'Password123', ref });
  return { username, token: j.token, id: j.user.id, ref: j.user.refCode };
}
const coins = async (u) => (await call('GET', '/auth/me', undefined, u.token)).wallet.coins;
const mine = (u) => call('GET', '/tasks', undefined, u.token);
const taskOf = async (u, id) => (await mine(u)).tasks.find(t => t.id === id);

const admin = (await call('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).token;
const A = await newUser();
const B = await newUser(A.ref);

// De salida
let cfg = await call('GET', '/config');
check('la ruleta sale apagada y los grupos sin enlace', cfg.rouletteEnabled === false && cfg.groups.telegram === '' && cfg.groups.whatsapp === '' && cfg.referral.validSpins === 0, cfg);
await refuses('apagada, no se puede girar', 'ROULETTE_OFF', 'POST', '/rewards/roulette/spin', {}, A.token);
let m = await mine(A);
check('sale sin tareas y con la racha en el día 1', m.tasks.length === 0 && m.streak.enabled && m.streak.day === 1 && !m.streak.claimed && m.streak.rewards.join() === '1,2,3,4,5,6,7', m);
check('sin sesión no se entra', (await raw('GET', '/tasks')).status === 401);

// Racha
const back = (u, days) => sql.query("UPDATE streak_days SET day_key = to_char(day_key::date - $2::int, 'YYYY-MM-DD') WHERE user_id = $1", [u.id, days]);
const streakRaw = async (u, ad) => raw('POST', '/rewards/claim', { kind: 'streak', refId: (await mine(u)).streak.refId, ...ad }, u.token);
const C = await newUser();
await call('PUT', '/admin/settings', { ad_seconds: 1 }, admin);
check('la racha pide anuncio', (await mine(C)).streak.needsAd && (await streakRaw(C)).json.code === 'AD_REQUIRED' && await coins(C) === 0);
const ad = await call('POST', '/rewards/ad', { kind: 'streak', refId: m.streak.refId }, C.token);
check('sin terminar el anuncio no paga', (await streakRaw(C, ad)).json.code === 'AD_NOT_FINISHED');
await sleep(1100);
check('con el anuncio visto paga', (await streakRaw(C, ad)).json.coins === 1 && await coins(C) === 1);
check('solo una vez al día', (await streakRaw(C, ad)).json.code === 'STREAK_DONE');
await refuses('no vale la racha de otro día', 'NOT_PENDING', 'POST', '/rewards/claim', { kind: 'streak', refId: 20200101 }, B.token);
await call('PUT', '/admin/settings', { streak_ad: 0 }, admin);
const many = await Promise.all([1, 2, 3].map(() => streakRaw(A)));
check('tres clics a la vez pagan un día', many.filter(r => r.status === 200).length === 1 && await coins(A) === 1, many);
const days = [1];
for (let d = 2; d <= 8; d++) { await back(A, 1); days.push((await streakRaw(A)).json.coins); }
check('paga 1, 2, 3… 7 y al día siguiente empieza en 1', days.join() === '1,2,3,4,5,6,7,1' && await coins(A) === 29, days);
await back(A, 1);
check('el segundo día de la nueva semana toca 2', (await mine(A)).streak.day === 2);
await back(A, 1);
check('saltarse un día vuelve al día 1', (await streakRaw(A)).json.coins === 1);
await call('PUT', '/admin/tasks/streak', { enabled: true, step: 2 }, admin);
check('el panel cambia el valor de la racha', (await mine(B)).streak.rewards.join() === '2,4,6,8,10,12,14');
await call('PUT', '/admin/tasks/streak', { enabled: false, step: 1 }, admin);
await refuses('racha desactivada', 'STREAK_OFF', 'POST', '/rewards/claim', { kind: 'streak', refId: m.streak.refId }, B.token);
await call('PUT', '/admin/tasks/streak', { enabled: true, step: 1 }, admin);

// Crear tareas
const visit = { kind: 'visit', title: 'Visita la web', url: 'example.com/hola', coins: 3, seconds: 1, review: false, dailyLimit: 0, active: true };
const bad = async (name, patch) => refuses(name, null, 'POST', '/admin/tasks', { ...visit, ...patch }, admin);
await bad('sin enlace', { url: '' });
await bad('enlace con código', { url: 'javascript:alert(1)' });
await bad('Telegram exige un enlace de Telegram', { kind: 'telegram', url: 'https://example.com' });
await bad('premio 0', { coins: 0 });
await bad('tipo inventado', { kind: 'otro' });
check('un usuario no crea tareas', (await raw('POST', '/admin/tasks', visit, A.token)).status !== 200);
const add = async (patch) => (await call('POST', '/admin/tasks', { ...visit, ...patch }, admin)).id;

// Entrar a una página, una sola vez
const v = await add({});
let t = await taskOf(A, v);
check('la tarea sale con su premio y su enlace', t.coins === 3 && t.url === 'https://example.com/hola' && t.status === 'todo', t);
await refuses('no se cobra sin abrirla', 'NOT_STARTED', 'POST', `/tasks/${v}/finish`, {}, A.token);
await call('POST', `/tasks/${v}/start`, {}, A.token);
await refuses('no se cobra antes de tiempo', 'TOO_SOON', 'POST', `/tasks/${v}/finish`, {}, A.token);
await call('PUT', `/admin/tasks/${v}`, { ...visit, coins: 9 }, admin); // el premio era 3 al empezar
await sleep(1100);
let before = await coins(A);
const fin = await Promise.all([1, 2, 3].map(() => raw('POST', `/tasks/${v}/finish`, {}, A.token)));
check('tres cobros a la vez pagan uno, al valor prometido', fin.filter(r => r.status === 200).length === 1 && await coins(A) === before + 3, fin);
await refuses('una sola vez por usuario', 'TASK_DONE', 'POST', `/tasks/${v}/start`, {}, A.token);
check('el valor nuevo vale para los demás', (await taskOf(B, v)).coins === 9 && (await taskOf(A, v)).status === 'done');

// Seguir un perfil, con revisión
const s = await add({ kind: 'social', title: 'Síguenos', url: 'https://instagram.com/worldpuz', coins: 5, seconds: 0, review: true });
await call('POST', `/tasks/${s}/start`, {}, A.token);
await refuses('pide el usuario de la red', 'ANSWER_REQUIRED', 'POST', `/tasks/${s}/finish`, {}, A.token);
before = await coins(A);
check('queda en revisión sin pagar', (await call('POST', `/tasks/${s}/finish`, { answer: '@ana' }, A.token)).review === true && await coins(A) === before && (await taskOf(A, s)).status === 'review');
let rev = (await call('GET', '/admin/tasks', undefined, admin)).reviews;
check('el panel la ve por revisar', rev.length === 1 && rev[0].answer === '@ana' && (await call('GET', '/admin/pending', undefined, admin)).tasks === 1, rev);
await call('POST', `/admin/tasks/reviews/${rev[0].id}`, { approve: false, note: 'No apareces' }, admin);
t = await taskOf(A, s);
check('rechazada: no paga, explica y se puede repetir', t.status === 'todo' && t.rejected === 'No apareces' && await coins(A) === before, t);
await call('POST', `/tasks/${s}/start`, {}, A.token);
await call('POST', `/tasks/${s}/finish`, { answer: '@ana2' }, A.token);
await call('DELETE', `/admin/tasks/${s}`, undefined, admin); // quitarla no pierde lo enviado
rev = (await call('GET', '/admin/tasks', undefined, admin)).reviews;
const twice = await Promise.all([1, 2].map(() => raw('POST', `/admin/tasks/reviews/${rev[0].id}`, { approve: true }, admin)));
check('aprobada dos veces paga una', twice.filter(r => r.status === 200).length === 1 && await coins(A) === before + 5, twice);
check('avisa al usuario', (await call('GET', '/notifications', undefined, A.token)).notifications.filter(x => x.kind === 'task').length === 2);

// Ver un anuncio, dos veces al día
await call('PUT', '/admin/settings', { ad_seconds: 1 }, admin);
const a = await add({ kind: 'ad', title: 'Mira un anuncio', url: '', coins: 2, dailyLimit: 2 });
before = await coins(A);
const watch = async () => {
  const c = { kind: 'task', refId: (await call('POST', `/tasks/${a}/start`, {}, A.token)).claimId };
  await refuses('la tarea de anuncio no se cobra sin verlo', 'AD_REQUIRED', 'POST', '/rewards/claim', c, A.token);
  const ad = await call('POST', '/rewards/ad', c, A.token);
  await refuses('ni antes de que termine', 'AD_NOT_FINISHED', 'POST', '/rewards/claim', { ...c, ...ad }, A.token);
  await refuses('ni como tarea de enlace', 'NOT_STARTED', 'POST', `/tasks/${a}/finish`, {}, A.token);
  await sleep(1100);
  return call('POST', '/rewards/claim', { ...c, ...ad }, A.token);
};
await watch(); await watch();
check('paga cada anuncio', await coins(A) === before + 4);
await refuses('hasta el límite del día', 'TASK_DONE', 'POST', `/tasks/${a}/start`, {}, A.token);
await sql.query("UPDATE task_claims SET day_key = '2000-01-01' WHERE task_id = $1", [a]);
check('al día siguiente vuelve a salir', (await taskOf(A, a)).status === 'todo');
await call('PUT', `/admin/tasks/${a}`, { kind: 'ad', title: 'x', coins: 2, dailyLimit: 2, active: false }, admin);
await refuses('oculta, no se puede hacer', 'TASK_GONE', 'POST', `/tasks/${a}/start`, {}, A.token);
const tx = (await call('GET', '/wallet/transactions?type=task', undefined, A.token)).transactions;
check('todo queda en el historial', tx.length === 4 && tx.reduce((x, y) => x + y.amount, 0) === 12, tx);

// Grupos, ruleta y permisos
await refuses('WhatsApp exige su enlace', 'BAD_LINK', 'PUT', '/admin/settings', { whatsapp_url: 'https://example.com' }, admin);
await call('PUT', '/admin/settings', { telegram_url: '@worldpuz', whatsapp_url: 'chat.whatsapp.com/AbC' }, admin);
cfg = await call('GET', '/config');
check('los enlaces de los grupos llegan a la web', cfg.groups.telegram === 'https://t.me/worldpuz' && cfg.groups.whatsapp === 'https://chat.whatsapp.com/AbC', cfg.groups);
await call('PUT', '/admin/settings', { referral_valid_days: 1, min_game_seconds: 0 }, admin);
const play = async (u) => { const { session: x } = await call('POST', '/game/start', {}, u.token); return call('POST', '/game/finish', { sessionId: x.sessionId, token: x.token, placements: x.trayOrder }, u.token); };
const spins = async () => (await call('GET', '/rewards/roulette', undefined, A.token)).bonusSpins;
await play(B);
check('con la ruleta apagada el giro del invitado espera', await spins() === 0);
await call('PUT', '/admin/roulette/enabled', { enabled: true }, admin);
check('el panel vuelve a abrir la ruleta', (await call('GET', '/config')).rouletteEnabled === true);
await play(B);
check('y el giro pendiente se gana al seguir jugando', await spins() === 1);
await call('PUT', '/admin/roulette/enabled', { enabled: false }, admin);
const name = `tk_${uniq}`;
await call('POST', '/admin/team', { username: name, password: 'ClaveEquipo01', role: 'moderator', permissions: ['tickets'] }, admin);
const mod = (await call('POST', '/admin/login', { username: name, password: 'ClaveEquipo01' })).token;
check('sin permiso no se entra a las tareas del panel', (await raw('GET', '/admin/tasks', undefined, mod)).status === 403);

// Rankings de 3 y borrar a un usuario
for (let i = 0; i < 4; i++) await play(await newUser());
check('cada ranking enseña solo 3', (await call('GET', '/rankings')).puzzles.rows.length === 3 && (await call('GET', '/admin/ranking', undefined, admin)).puzzles.length >= 5);
await call('DELETE', `/admin/users/${A.id}`, { confirm: A.username }, admin);
check('al eliminar a un usuario se borra lo que escribió', (await sql.query("SELECT 1 FROM task_claims WHERE user_id = $1 AND (answer <> '' OR status <> 'paid')", [A.id])).rowCount === 0);

console.log(`\n${ok} correctas, ${fail} con error`);
await sql.end();
process.exit(fail ? 1 : 0);
