// Prueba integral contra una API en marcha con una base de datos DE PRUEBAS:
// crea usuarios, planes y retiros, y cambia ajustes. No usar con la base real.
// Arranca la API con RATE_LIMIT_SCALE=100: la prueba hace en unos minutos lo de mucha gente.
// Uso: ADMIN_PASSWORD=... npm run smoke -- http://localhost:4000
const BASE = process.argv[2] || 'http://localhost:4000';
const { ADMIN_PASSWORD } = process.env;
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => {
  cond ? ok++ : fail++;
  console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ' ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))}`);
};
const near = (a, b) => Math.abs(a - b) < 0.0002;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function raw(method, path, body, token) {
  const res = await fetch(BASE + '/api' + path, {
    method,
    headers: { ...(path === '/auth/register' && { 'X-Device': `${crypto.randomUUID()}.prueba` }), ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
async function call(method, path, body, token) {
  const r = await raw(method, path, body, token);
  if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
}
async function refuses(name, code, ...args) {
  const r = await raw(...args);
  check(name, r.status === 400 && (!code || r.json.code === code), r);
}

// Escucha lo que llega en vivo con esa sesión (null: visitante).
const listen = (token) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`);
  const got = [];
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'admin') got.push(m.payload); };
  ws.onopen = () => { if (token) ws.send(JSON.stringify({ token })); resolve({ got, close: () => ws.close(), titles: (topic) => got.filter(x => x.topic === topic && x.title), topics: () => new Set(got.map(x => x.topic)) }); };
  ws.onerror = reject;
});

let n = 0;
async function newUser(ref) {
  const name = `${"uvwxyzqrst"[n++]}${uniq.slice(-2)}_${uniq}`;
  const j = await call('POST', '/auth/register', { username: name, email: `${name}@gmail.com`, password: 'Password123', ref });
  return { name, token: j.token, id: j.user.id, ref: j.user.refCode };
}
const masked = (u) => u.name.slice(0, 3) + "***"; // el banner no publica el nombre entero
const wallet = async (u) => (await call('GET', '/auth/me', undefined, u.token)).wallet;
async function play(u) {
  const { session } = await call('POST', '/game/start', {}, u.token);
  await sleep(1100);
  return call('POST', '/game/finish', { sessionId: session.sessionId, token: session.token, placements: session.trayOrder }, u.token);
}

const admin = (await call('POST', '/admin/login', { username: 'admin', password: ADMIN_PASSWORD })).token;
const settings = (s) => call('PUT', '/admin/settings', s, admin);
const give = (u, amount, currency) => call('POST', `/admin/users/${u.id}/adjust`, { amount, currency, reason: 'prueba' }, admin);
const original = await call('GET', '/admin/settings', undefined, admin);
await settings({
  coin_value_usdt: 0.01, ad_seconds: 1, min_game_seconds: 1, free_daily_puzzles: 2, free_puzzle_reward_coins: 1, puzzle_bonus_coins: 0,
  roulette_enabled: 1, roulette_free_spins: 1, roulette_plan_spins: 2, roulette_ad_for_plans: 1, swap_min_coins: 100, swap_fee_pct: 0,
  min_withdrawal_usdt: 10, withdrawal_fee_pct: 2, bonus_registration_coins: 50, bonus_registration_release: 'on_first_plan',
  bonus_first_plan_pct: 5, commission_puzzle_pct: 1, referral_approved_coins: 1, referral_valid_days: 3
});

// Público
const cfg = await call('GET', '/config');
check('la configuración pública trae la moneda', cfg.coin.symbol === 'CPZ' && cfg.coin.value === 0.01, cfg);
check('una ruta desconocida devuelve 404', (await raw('GET', '/no-existe')).status === 404);
check('sin sesión devuelve 401', (await raw('GET', '/game/status')).status === 401);
const plans = await call('GET', '/plans');
check('cada plan muestra el total que devuelve', plans.every(p => p.returns.coins >= p.dailyCoins * p.durationDays + p.rewardCoins * p.puzzlesPerDay * p.durationDays), plans[0]);
check('planes ordenados con pago en monedas', plans.length >= 3 && plans.every((p, i) => p.rewardCoins >= 0 && (!i || p.level > plans[i - 1].level)));

// Registro, acceso y referidos
const A = await newUser();
const B = await newUser(A.ref.toLowerCase());
await refuses('código de referido inexistente', null, 'POST', '/auth/register', { username: `z${uniq}`, email: `z${uniq}@gmail.com`, password: 'Password123', ref: 'NOEXISTE' });
await refuses('usuario repetido', null, 'POST', '/auth/register', { username: A.name, email: `y${uniq}@gmail.com`, password: 'Password123' });
await refuses('Google sin configurar se rechaza', null, 'POST', '/auth/google', { credential: 'a.b.c' });
check('acceso con contraseña', !!(await call('POST', '/auth/login', { identifier: A.name, password: 'Password123' })).token);
let refs = await call('GET', '/referrals', undefined, A.token);
check('el invitado aparece en la lista, aún sin aprobar', refs.guests.some(g => g.username === B.name && !g.approved) && refs.stats.approved === 0, refs);
check('el registro sale en el banner', (await call('GET', '/activity')).some(a => a.kind === 'register' && a.username === masked(B)));

// Puzzle gratis: exige anuncio
let r = await play(B);
refs = await call('GET', '/referrals', undefined, A.token);
check('un puzzle suelto no hace válido al invitado', refs.stats.approved === 0 && refs.guests[0].missing.join() === 'day' && (await wallet(A)).coins === 0, refs);
check('puzzle gratis queda pendiente de anuncio', r.result?.needsAd === true && r.wallet.coins === 0, r);
const ref1 = { kind: 'puzzle', refId: r.result.resultId };
await refuses('canjear sin anuncio', 'AD_REQUIRED', 'POST', '/rewards/claim', ref1, B.token);
let ad = await call('POST', '/rewards/ad', ref1, B.token);
await refuses('canjear antes de que acabe el anuncio', 'AD_NOT_FINISHED', 'POST', '/rewards/claim', { ...ref1, ...ad }, B.token);
await refuses('otro usuario no puede canjearlo', 'NOT_PENDING', 'POST', '/rewards/ad', ref1, A.token);
await sleep(1100);
const twice = await Promise.all([1, 2, 3].map(() => raw('POST', '/rewards/claim', { ...ref1, ...ad }, B.token)));
check('tres canjes a la vez pagan uno solo', twice.filter(x => x.status === 200).length === 1 && (await wallet(B)).coins === 1, twice);
check('un puzzle sin plan no da comisión', (await wallet(A)).coins === 0, await wallet(A));
check('el puzzle gratis no sale en el banner', !(await call('GET', '/activity')).some(a => a.kind === 'puzzle' && a.username === masked(B)));

// Validaciones de la partida
let s = (await call('POST', '/game/start', {}, B.token)).session;
await refuses('demasiado rápido', 'TOO_FAST', 'POST', '/game/finish', { sessionId: s.sessionId, token: s.token, placements: s.trayOrder }, B.token);
s = (await call('POST', '/game/start', {}, B.token)).session;
await sleep(1100);
await refuses('piezas mal puestas', 'INVALID_PLACEMENT', 'POST', '/game/finish', { sessionId: s.sessionId, token: s.token, placements: [...s.trayOrder].reverse() }, B.token);
const day = () => call('GET', '/game/today', undefined, B.token);
const t1 = await day(), t2 = await day();
check('recargar no cambia el puzzle que toca', t1.puzzle.id === t2.puzzle.id && t1.done.length === 1 && t1.puzzle.name !== t1.done[0].name, { t1, t2 });
s = (await call('POST', '/game/start', { puzzleId: t1.puzzle.id + 1 }, B.token)).session;
check('no se puede elegir otro puzzle', s.puzzleId === t1.puzzle.id && new Set([...s.preSlots, ...s.trayOrder]).size === 9, s);
r = await play(B);
const t3 = await day();
check('al terminar: resumen de hoy y cuenta atrás', t3.puzzle === null && t3.remaining === 0 && t3.done.length === 2 && t3.resetsInMs > 0 && t3.resetsInMs <= 86400000, t3);
await refuses('límite diario', 'DAILY_LIMIT', 'POST', '/game/start', {}, B.token);
refs = await call('GET', '/referrals', undefined, A.token);
check('completar los puzzles del día lo hace válido: suma en el ranking y paga 1 CPZ una vez, sin giro', refs.stats.approved === 1 && refs.stats.ranked === 1 && refs.stats.valid === 0 && refs.history.filter(b => b.kind === 'valid_guest').length === 1 && near((await wallet(A)).coins, 1), refs);
const pendingFree = { kind: 'puzzle', refId: r.result.resultId };

// Planes: uno solo
const [p1, p2, p3] = plans;
await refuses('sin saldo no hay plan', null, 'POST', `/plans/${p1.id}/purchase`, {}, B.token);
await give(B, 100, 'USDT'); await give(A, 100, 'USDT');
await call('POST', `/plans/${p1.id}/purchase`, {}, A.token);
await call('POST', `/plans/${p1.id}/purchase`, {}, B.token);
const both = await Promise.all([1, 2].map(() => raw('POST', `/plans/${p2.id}/purchase`, {}, B.token)));
const wB = await wallet(B);
check('dos compras a la vez cobran una', both.filter(x => x.status === 200).length === 1 && near(wB.available, 100 - p1.price - p2.price), { both, wB });
let me = await call('GET', '/auth/me', undefined, B.token);
check('el plan nuevo sustituye al anterior', me.user.plan?.level === p2.level, me.user);
await refuses('no se puede bajar de plan', 'PLAN_DOWNGRADE', 'POST', `/plans/${p1.id}/purchase`, {}, B.token);
check('el plan de otro usuario no cambia', (await call('GET', '/auth/me', undefined, A.token)).user.plan?.level === p1.level);
const bonus = 50 + p1.price * 0.05 / 0.01;
check('bono de registro y de primer plan', near((await wallet(A)).coins, 1 + bonus), { got: (await wallet(A)).coins, want: 1 + bonus });

// Con plan: sin anuncio, y el servidor sigue vivo tras mejorar de plan
let before = (await wallet(B)).coins;
r = await play(B);
check('con plan se cobra sin anuncio', r.result?.needsAd === false && near(r.wallet.coins, before + p2.rewardCoins), r);
const aWithPlan = (await wallet(A)).coins;
check('un puzzle con plan paga el 1 % a quien invitó', near(aWithPlan, 1 + bonus + Math.round(p2.rewardCoins * 100) / 10000), { aWithPlan, bonus, reward: p2.rewardCoins });
await call('POST', '/rewards/claim', pendingFree, B.token);
check('uno resuelto antes del plan no da comisión aunque se cobre después', near((await wallet(A)).coins, aWithPlan));
check('un premio pendiente se cobra sin anuncio al tener plan', near((await wallet(B)).coins, before + p2.rewardCoins + 1));
check('el puzzle con plan sale en el banner', (await call('GET', '/activity')).some(a => a.kind === 'puzzle' && a.username === masked(B)));
await sleep(200);
check('el ranking de puzzles cuenta al jugador', (await call('GET', '/rankings')).puzzles.rows.some(x => x.userId === B.id && x.score === 3) && (await raw('GET', '/health')).status === 200);

// Ruleta
let ro = await call('GET', '/rewards/roulette', undefined, B.token);
check('probabilidades visibles que suman 100', near(ro.prizes.reduce((a, p) => a + p.chance, 0), 100) && ro.spinsLeft === 2, ro);
const old = (await call('GET', '/admin/roulette', undefined, admin)).prizes;
const prize = await call('POST', '/admin/roulette', { label: 'Prueba', coins: 7, weight: 1000000 }, admin);
const spins = await Promise.all([1, 2, 3, 4].map(() => raw('POST', '/rewards/roulette/spin', {}, B.token)));
check('no se superan las tiradas del día', spins.filter(x => x.status === 200).length === 2, spins);
const sp = spins.find(x => x.status === 200).json;
check('la ruleta exige anuncio', sp.needsAd === true || sp.coins === 0, sp);
before = (await wallet(B)).coins;
await refuses('canjear la ruleta sin anuncio', 'AD_REQUIRED', 'POST', '/rewards/claim', { kind: 'spin', refId: sp.spinId }, B.token);
ad = await call('POST', '/rewards/ad', { kind: 'spin', refId: sp.spinId }, B.token);
await sleep(1100);
await call('POST', '/rewards/claim', { kind: 'spin', refId: sp.spinId, ...ad }, B.token);
check('la ruleta paga el premio', near((await wallet(B)).coins, before + sp.coins));
check('el resultado de la ruleta sale en el banner', (await call('GET', '/activity')).some(a => a.kind === 'roulette' && a.username === masked(B)));
await call('PUT', `/admin/roulette/${prize.id}`, { label: 'Otro', coins: 9, weight: 0, active: false }, admin);
check('el admin edita premios', (await call('GET', '/admin/roulette', undefined, admin)).prizes.some(p => p.id === prize.id && p.coins === 9 && !p.active));
await call('DELETE', `/admin/roulette/${prize.id}`, undefined, admin);
check('el admin quita premios', (await call('GET', '/admin/roulette', undefined, admin)).prizes.length === old.length);

// Días distintos jugando: un giro extra, una sola vez, que se gasta después de los del día
const D = await newUser(A.ref);
const spinsOf = async (u) => call('GET', '/rewards/roulette', undefined, u.token);
await settings({ referral_valid_days: 2 });
const s0 = await spinsOf(A);
await play(D);
check('un día no basta para ganar el giro', (await spinsOf(A)).bonusSpins === s0.bonusSpins && (await call('GET', '/referrals', undefined, A.token)).guests.some(g => g.id === D.id && g.days === 1 && !g.valid));
await settings({ referral_valid_days: 1 });
await play(D);
const s1 = await spinsOf(A);
check('cumplir los días da un giro gratis', s1.bonusSpins === s0.bonusSpins + 1 && (await call('GET', '/notifications', undefined, A.token)).notifications.some(x => x.kind === 'spin'), { s0, s1 });
const extra = await Promise.all(Array.from({ length: s1.spinsLeft + 2 }, () => raw('POST', '/rewards/roulette/spin', {}, A.token)));
const s2 = await spinsOf(A);
check('los giros gratis se gastan una vez', extra.filter(x => x.status === 200).length === s1.spinsLeft && s2.bonusSpins === 0 && s2.spinsLeft === 0, { s1, s2 });

// Panel en vivo: el dueño, un administrador con finanzas, un moderador de tickets, un usuario y un visitante
const member = async (username, role, permissions, by = admin) => {
  const { id } = await call('POST', '/admin/team', { username, password: 'ClaveEquipo01', role, permissions }, by);
  return { id, token: (await call('POST', '/admin/login', { username, password: 'ClaveEquipo01' })).token };
};
const boss = await member(`boss_${uniq}`, 'admin', ['finance', 'tickets', 'users']);
const helper = await member(`help_${uniq}`, 'moderator', ['tickets']);
const [liveOwner, liveBoss, liveHelper, liveUser, liveGuest] = await Promise.all([listen(admin), listen(boss.token), listen(helper.token), listen(A.token), listen(null)]);
const E = await newUser(A.ref);

// Un administrador gestiona el equipo, sin tocar la cuenta principal ni pasar de sus permisos
const small = await member(`peq_${uniq}`, 'moderator', ['tickets'], boss.token);
const peer = await member(`par_${uniq}`, 'admin', ['finance', 'users'], boss.token);
const ownerId = (await call('GET', '/admin/team', undefined, boss.token)).members.find(m => m.role === 'owner').id;
const tries = async (list) => Promise.all(list.map(async ([m, path, body]) => { const x = await raw(m, `/admin/team${path}`, body, boss.token); return [x.status, x.json.code]; }));
const onOwner = await tries([['DELETE', `/${ownerId}`], ['PUT', `/${ownerId}`, { role: 'moderator', permissions: ['users'], active: false }], ['POST', `/${ownerId}/password`, { password: 'OtraClave12345' }]]);
check('un administrador no puede tocar la cuenta principal', onOwner.every(([st, c]) => st === 400 && c === 'OWNER_LOCKED') && (await raw('GET', '/admin/me', undefined, admin)).status === 200, onOwner);
const strong = await member(`gran_${uniq}`, 'admin', ['settings', 'finance']);
const beyond = await tries([['POST', '', { username: `x_${uniq}`, password: 'ClaveEquipo01', role: 'admin', permissions: ['settings'] }], ['PUT', `/${small.id}`, { role: 'moderator', permissions: ['tickets', 'settings'] }],
  ['POST', `/${strong.id}/password`, { password: 'OtraClave12345' }], ['DELETE', `/${strong.id}`]]);
check('un administrador no reparte ni alcanza permisos que no tiene', beyond.every(([st]) => st === 403), beyond);
const self = await tries([['PUT', `/${boss.id}`, { role: 'admin', permissions: ['finance'] }], ['DELETE', `/${boss.id}`]]);
check('nadie cambia su propia cuenta desde el equipo', self.every(([, c]) => c === 'SELF_LOCKED'), self);
await call('PUT', `/admin/team/${small.id}`, { role: 'moderator', permissions: ['tickets', 'users'] }, boss.token);
for (const id of [small.id, peer.id]) await call('DELETE', `/admin/team/${id}`, undefined, boss.token);
await call('DELETE', `/admin/team/${strong.id}`, undefined, admin);
check('un moderador no gestiona el equipo', (await raw('GET', '/admin/team', undefined, helper.token)).status === 403);

// Equipo y permisos
const modName = `mod_${uniq}`;
await refuses('una cuenta necesita permisos', null, 'POST', '/admin/team', { username: modName, password: 'ClaveModerador1', role: 'moderator', permissions: ['inventado'] }, admin);
await refuses('contraseña corta', null, 'POST', '/admin/team', { username: modName, password: 'corta', role: 'moderator', permissions: ['users'] }, admin);
const mod = await call('POST', '/admin/team', { username: modName, password: 'ClaveModerador1', role: 'moderator', permissions: ['users', 'tickets'] }, admin);
const modLogin = () => raw('POST', '/admin/login', { username: modName, password: 'ClaveModerador1' });
let mt = (await modLogin()).json.token;
const codes = async (token, paths) => Object.fromEntries(await Promise.all(paths.map(async ([m, p, b]) => [`${m} ${p}`, (await raw(m, p, b, token)).status])));
const yes = await codes(mt, [['GET', '/admin/me'], ['GET', '/admin/users'], ['GET', '/admin/tickets']]);
const no = await codes(mt, [['GET', '/admin/team'], ['POST', '/admin/team', {}], ['GET', '/admin/settings'], ['PUT', '/admin/settings', { coin_value_usdt: 5 }], ['GET', '/admin/settings/announcements'],
  ['GET', '/admin/finance/deposits'], ['POST', '/admin/finance/deposits/1/approve', {}], ['GET', '/admin/plans'], ['GET', '/admin/roulette'], ['GET', '/admin/library/puzzles'], ['GET', '/admin/referrals'],
  ['GET', '/admin/stats/overview'], ['GET', '/admin/audit-logs'], ['POST', `/admin/users/${A.id}/adjust`, { amount: 5, currency: 'USDT', reason: 'x' }]]);
check('el moderador entra solo donde tiene permiso', Object.values(yes).every(x => x === 200) && Object.values(no).every(x => x === 403), { yes, no });
await call('PUT', `/admin/team/${mod.id}`, { role: 'admin', permissions: ['settings'] }, admin);
const after = await codes(mt, [['GET', '/admin/users'], ['GET', '/admin/plans'], ['POST', '/admin/plans', {}], ['DELETE', '/admin/plans/1']]);
check('los permisos nuevos valen al momento', after['GET /admin/users'] === 403 && after['GET /admin/plans'] === 200 && after['POST /admin/plans'] === 403 && after['DELETE /admin/plans/1'] === 403, after);
await call('POST', `/admin/team/${mod.id}/password`, { password: 'ClaveModerador2' }, admin);
check('cambiar su contraseña cierra su sesión', (await raw('GET', '/admin/me', undefined, mt)).status === 401 && (await modLogin()).status === 400);
mt = (await call('POST', '/admin/login', { username: modName, password: 'ClaveModerador2' })).token;
const own = await call('POST', '/admin/password', { current: 'ClaveModerador2', next: 'ClaveModerador3' }, mt);
check('al cambiar la propia se sigue dentro', (await raw('GET', '/admin/me', undefined, mt)).status === 401 && (await raw('GET', '/admin/me', undefined, own.token)).status === 200);
await call('PUT', `/admin/team/${mod.id}`, { role: 'moderator', permissions: ['users'], active: false }, admin);
check('una cuenta desactivada no entra', (await raw('GET', '/admin/me', undefined, own.token)).status === 401 && (await raw('POST', '/admin/login', { username: modName, password: 'ClaveModerador3' })).status === 400);
const owner = (await call('GET', '/admin/team', undefined, admin)).members.find(m => m.role === 'owner');
await refuses('la cuenta principal no se quita', 'OWNER_LOCKED', 'DELETE', `/admin/team/${owner.id}`, undefined, admin);
await refuses('la cuenta principal no pierde permisos', 'OWNER_LOCKED', 'PUT', `/admin/team/${owner.id}`, { role: 'moderator', permissions: ['users'] }, admin);
await call('DELETE', `/admin/team/${mod.id}`, undefined, admin);
check('una cuenta quitada desaparece', !(await call('GET', '/admin/team', undefined, admin)).members.some(m => m.id === mod.id));

// Eventos: puzzles sin límite que no pagan, y premios del puesto 1 al 10 al terminar
for (const e of await call('GET', '/admin/events', undefined, admin)) if (['active', 'scheduled'].includes(e.status)) await call('POST', `/admin/events/${e.id}/deactivate`, { pay: false }, admin);
const PRIZES = [100, 50, 25, 10, 9, 8, 7, 6, 5, 4];
const evBody = { name: `Maratón ${uniq}`, description: 'Prueba', durationMinutes: 1440, prizes: PRIZES };
await refuses('un evento necesita los 10 premios', null, 'POST', '/admin/events', { ...evBody, prizes: [5, 4] }, admin);
await refuses('un puesto no gana más que el anterior', null, 'POST', '/admin/events', { ...evBody, prizes: [5, 9, 0, 0, 0, 0, 0, 0, 0, 0] }, admin);
const ev = await call('POST', '/admin/events', evBody, admin);
const now = async () => (await call('GET', '/events/current')).event;
check('un borrador no se ve en la web', (await now())?.id !== ev.id);
await refuses('sin evento en marcha no se juega', 'EVENT_OVER', 'POST', '/events/start', {}, A.token);
await call('POST', `/admin/events/${ev.id}/activate`, { startsAt: new Date(Date.now() + 2500).toISOString() }, admin);
let cur = await now();
check('programado: se anuncia con su cuenta atrás', cur.id === ev.id && cur.status === 'scheduled' && cur.startsInMs > 0 && cur.startsInMs <= 2500, cur);
await sleep(3000);
cur = await now();
check('empieza solo a su hora y dura lo previsto', cur.status === 'active' && Math.abs(cur.endsInMs - 86400000) < 8000 && cur.prizes.join() === PRIZES.join(), cur);
await sleep(100);
check('al empezar avisa a los usuarios', (await call('GET', '/notifications', undefined, A.token)).notifications.some(x => x.kind === 'event'));
const ev2 = await call('POST', '/admin/events', { ...evBody, name: 'Otro' }, admin);
await refuses('no hay dos eventos a la vez', 'EVENT_ACTIVE', 'POST', `/admin/events/${ev2.id}/activate`, {}, admin);
await call('DELETE', `/admin/events/${ev2.id}`, undefined, admin);
const evStart = async (u) => (await call('POST', '/events/start', {}, u.token)).session;
const evEnd = (u, x, extra = {}) => raw('POST', '/events/finish', { sessionId: x.sessionId, token: x.token, placements: x.trayOrder, ...extra }, u.token);
const evPlay = async (u) => { const x = await evStart(u); await sleep(1100); const y = await evEnd(u, x); if (y.status !== 200) throw new Error(JSON.stringify(y)); return { ...y.json.result, puzzleId: x.puzzleId }; };
const snap = async (u) => ({ coins: (await wallet(u)).coins, done: (await call('GET', '/game/status', undefined, u.token)).completedToday });
const evBefore = await snap(B);
const solvedB = [await evPlay(B), await evPlay(B), await evPlay(B), await evPlay(B)];
check('en el evento se juega sin límite y sin repetir puzzle', solvedB[3].solved === 4 && new Set(solvedB.map(x => x.puzzleId)).size === 4, solvedB);
check('sus puzzles no pagan ni gastan los del día', JSON.stringify(await snap(B)) === JSON.stringify(evBefore), { evBefore, after: await snap(B) });
await evPlay(D); await evPlay(A);
check('en un empate va delante quien llegó antes', (await now()).ranking.map(x => x.userId).join() === [B.id, D.id, A.id].join(), (await now()).ranking);
await evPlay(A);
check('quien resuelve más adelanta', (await now()).ranking.map(x => x.userId).join() === [B.id, A.id, D.id].join(), (await now()).ranking);
let es = await evStart(A);
check('demasiado rápido no suma', (await evEnd(A, es)).json.code === 'TOO_FAST');
es = await evStart(A); await sleep(1100);
check('piezas mal puestas no suman', (await evEnd(A, es, { placements: [...es.trayOrder].reverse() })).json.code === 'INVALID_PLACEMENT');
es = await evStart(A); await sleep(1100);
check('una partida del evento no se cobra como diaria', (await raw('POST', '/game/finish', { sessionId: es.sessionId, token: es.token, placements: es.trayOrder }, A.token)).json.code === 'SESSION_NOT_FOUND');
const three = await Promise.all([1, 2, 3].map(() => evEnd(A, es)));
check('la misma partida suma una vez', three.filter(x => x.status === 200).length === 1 && (await call('GET', '/events/play', undefined, A.token)).me.solved === 3, three);
await refuses('en marcha los premios no bajan', 'PRIZE_LOWERED', 'PUT', `/admin/events/${ev.id}`, { ...evBody, prizes: PRIZES.map(x => x / 2) }, admin);
await call('PUT', `/admin/events/${ev.id}`, { ...evBody, durationMinutes: 2880, prizes: [120, ...PRIZES.slice(1)] }, admin);
cur = await now();
check('en marcha se puede alargar y subir premios', cur.prizes[0] === 120 && cur.endsInMs > 86400000 * 1.9, cur);
check('un usuario no administra eventos', (await raw('POST', `/admin/events/${ev.id}/deactivate`, { pay: true }, A.token)).status !== 200 && (await raw('GET', '/admin/events', undefined, helper.token)).status === 403);
await refuses('al desactivar hay que decidir los premios', null, 'POST', `/admin/events/${ev.id}/deactivate`, {}, admin);
const evWallets = async () => Promise.all([B, A, D, E].map(async u => (await wallet(u)).coins));
const w0 = await evWallets();
es = await evStart(D); await sleep(1100);
const stops = await Promise.all([1, 2, 3].map(() => raw('POST', `/admin/events/${ev.id}/deactivate`, { pay: true }, admin)));
const w1 = await evWallets();
check('paga una vez a cada puesto y nada a los demás', stops.filter(x => x.status === 200).length === 1 && w1.map((x, i) => Math.round((x - w0[i]) * 100) / 100).join() === '120,50,25,0', { w0, w1, stops });
check('un puzzle acabado después no cuenta', (await evEnd(D, es)).json.code === 'EVENT_OVER');
cur = await now();
check('la web enseña a los ganadores', cur.status === 'finished' && cur.ranking.map(x => `${x.position}:${x.userId}:${x.solved}`).join() === `1:${B.id}:4,2:${A.id}:3,3:${D.id}:1`, cur);
const evTx = (await call('GET', '/wallet/transactions?type=event_prize', undefined, B.token)).transactions;
check('el premio queda en el historial y en los avisos', evTx.length === 1 && evTx[0].amount === 120 && (await call('GET', '/notifications', undefined, B.token)).notifications.some(x => x.kind === 'event' && x.title.includes('puesto 1')), evTx);
check('el panel ve lo que cobró cada puesto', (await call('GET', `/admin/events/${ev.id}`, undefined, admin)).winners.every(x => x.paid));
await refuses('un evento terminado no se cambia', 'EVENT_CLOSED', 'PUT', `/admin/events/${ev.id}`, evBody, admin);
const ev3 = await call('POST', '/admin/events', { ...evBody, name: 'Cancelado' }, admin);
await call('POST', `/admin/events/${ev3.id}/activate`, {}, admin);
await evPlay(E);
await call('POST', `/admin/events/${ev3.id}/deactivate`, { pay: false }, admin);
check('cancelar no paga premios', (await evWallets())[3] === w1[3] && (await now()).id === ev.id);

// Pool: una bolsa de puzzles para todos, 1 CPZ por cada uno, al terminar
const poolBody = { kind: 'pool', name: `Pool ${uniq}`, durationMinutes: 60, poolSize: 3 };
await refuses('un pool necesita su cantidad de puzzles', null, 'POST', '/admin/events', { ...poolBody, poolSize: 0 }, admin);
const pl = await call('POST', '/admin/events', poolBody, admin);
await call('POST', `/admin/events/${pl.id}/activate`, {}, admin);
cur = await now();
check('el pool enseña cuántos quedan y lo que paga', cur.kind === 'pool' && cur.pool.size === 3 && cur.pool.left === 3 && cur.pool.reward === 1, cur);
await refuses('en marcha el pool no baja', 'POOL_LOWERED', 'PUT', `/admin/events/${pl.id}`, { ...poolBody, poolSize: 2 }, admin);
await refuses('en marcha no cambia de tipo', 'KIND_LOCKED', 'PUT', `/admin/events/${pl.id}`, evBody, admin);
await call('PUT', `/admin/events/${pl.id}`, { ...poolBody, poolSize: 4 }, admin);
const p0 = await evWallets();
await evPlay(B); await evPlay(A);
const p1b = await evPlay(B);
check('mientras dura no paga', (await evWallets()).join() === p0.join() && p1b.poolLeft === 1, p1b);
const last3 = [[A, await evStart(A)], [D, await evStart(D)], [E, await evStart(E)]];
await sleep(1100);
const rush = await Promise.all(last3.map(([u, x]) => evEnd(u, x)));
const lucky = rush.findIndex(x => x.status === 200);
const p1w = await evWallets(); // B, A, D, E
const gains = p1w.map((x, i) => Math.round((x - p0[i]) * 100) / 100);
const expect = [2, 1, 0, 0]; expect[lucky + 1] += 1;
check('tres a la vez por el último: lo gana uno', rush.filter(x => x.status === 200).length === 1 && rush.filter(x => x.json.code === 'EVENT_OVER').length === 2, rush);
check('al agotarse termina y paga 1 CPZ por puzzle', gains.join() === expect.join() && (await now()).status === 'finished', { gains, expect });
const pl2 = await call('POST', '/admin/events', { ...poolBody, name: 'Pool a medias', poolSize: 50 }, admin);
await call('POST', `/admin/events/${pl2.id}/activate`, {}, admin);
await evPlay(E); await evPlay(E);
await call('POST', `/admin/events/${pl2.id}/deactivate`, { pay: true }, admin);
check('terminar antes paga lo resuelto', near((await evWallets())[3], p1w[3] + 2) && (await call('GET', `/admin/events/${pl2.id}`, undefined, admin)).winners.map(x => x.coins).join() === '2');

// Batallas 1 contra 1: empareja a quien está en la página y cobran los tres que más ganan
const duBody = { kind: 'duel', name: `Duelo ${uniq}`, durationMinutes: 60, battleSeconds: 30, prizes: [40, 20, 10] };
await refuses('una batalla necesita su duración', 'BAD_BATTLE', 'POST', '/admin/events', { ...duBody, battleSeconds: 5 }, admin);
await refuses('las batallas tienen 3 premios', null, 'POST', '/admin/events', { ...duBody, prizes: PRIZES }, admin);
const du = await call('POST', '/admin/events', duBody, admin);
await call('POST', `/admin/events/${du.id}/activate`, {}, admin);
const duel = (u, id) => call('GET', `/events/duel${id ? `?id=${id}` : ''}`, undefined, u.token);
const seek = (u) => call('POST', '/events/duel/search', {}, u.token);
await refuses('en las batallas no hay puzzles sueltos', 'EVENT_OVER', 'POST', '/events/start', {}, A.token);
check('sin rival sigue buscando', (await seek(A)).state === 'searching' && (await duel(A)).state === 'searching');
await call('POST', '/events/duel/cancel', {}, A.token);
check('quien cancela o no está no es rival', (await duel(A)).state === 'idle' && (await seek(B)).state === 'searching');
await call('POST', '/events/duel/cancel', {}, B.token);
await Promise.all([A, B, D, E].map(seek));
const inBattle = await Promise.all([A, B, D, E].map(u => duel(u)));
const pairOf = Object.fromEntries([A, B, D, E].map((u, i) => [u.id, inBattle[i].duel?.rival.userId]));
check('cuatro a la vez forman dos parejas', inBattle.every(x => x.state === 'battle') && [A, B, D, E].every(u => pairOf[pairOf[u.id]] === u.id && pairOf[u.id] !== u.id), pairOf);
await refuses('no se juega antes de la salida', 'DUEL_WAIT', 'POST', '/events/duel/play', {}, A.token);
await sleep(Math.max(...inBattle.map(x => x.duel.startsInMs)) + 50);
const byId = Object.fromEntries([A, B, D, E].map(u => [u.id, u]));
const [w, l] = [A, byId[pairOf[A.id]]];                                       // w gana 2 a 1
const [t1st, t2nd] = [A, B, D, E].filter(u => u !== w && u !== l);            // empatan a 1: gana quien llega antes
const dPlay = async (u) => (await call('POST', '/events/duel/play', {}, u.token)).session;
const dEnd = (u, x) => raw('POST', '/events/duel/finish', { sessionId: x.sessionId, token: x.token, placements: x.trayOrder }, u.token);
const [sw, sl, s1st, s2nd] = await Promise.all([w, l, t1st, t2nd].map(dPlay));
check('los dos tienen el mismo puzzle', sw.puzzleId === sl.puzzleId && s1st.puzzleId === s2nd.puzzleId);
await sleep(1100);
check('una partida de batalla no vale fuera de ella', (await raw('POST', '/events/finish', { sessionId: sw.sessionId, token: sw.token, placements: sw.trayOrder }, w.token)).json.code === 'SESSION_NOT_FOUND');
const twiceW = await Promise.all([dEnd(w, sw), dEnd(w, sw)]);
const nextW = twiceW.find(x => x.status === 200).json;
check('el mismo puzzle suma una vez y llega el siguiente', twiceW.filter(x => x.status === 200).length === 1 && nextW.solved === 1 && nextW.session.puzzleId !== sw.puzzleId, twiceW);
await dEnd(l, sl); await dEnd(t1st, s1st); await sleep(20); await dEnd(t2nd, s2nd);
await sleep(1100); await dEnd(w, nextW.session);
const mid = (await duel(l)).duel;
check('el marcador se ve en el momento', mid.me.solved === 1 && mid.rival.solved === 2 && mid.status === 'active', mid);
const ids = Object.fromEntries(inBattle.map((x, i) => [[A, B, D, E][i].id, x.duel.id]));
await sleep(mid.endsInMs + 2200);
const res = await Promise.all([w, l, t1st, t2nd].map(u => duel(u, ids[u.id])));
check('gana quien resuelve más; en un empate, quien llegó antes', res.map(x => x.duel?.winner).join() === 'me,rival,me,rival' && res.every(x => x.state === 'result'), res);
cur = await now();
check('clasifica por batallas ganadas y luego por puzzles', cur.kind === 'duel' && cur.ranking.map(x => `${x.userId}:${x.wins}:${x.solved}`).slice(0, 2).join() === `${w.id}:1:2,${t1st.id}:1:1` && cur.ranking.length === 4, cur.ranking);
await Promise.all([seek(w), seek(l)]);
check('se puede jugar otra', (await duel(w)).state === 'battle');
const wd0 = await Promise.all([w, l, t1st, t2nd].map(async u => (await wallet(u)).coins));
await call('POST', `/admin/events/${du.id}/deactivate`, { pay: true }, admin);
const wd1 = await Promise.all([w, l, t1st, t2nd].map(async u => (await wallet(u)).coins));
check('cobran por puesto y sin ganar batallas no hay premio', wd1.map((x, i) => Math.round(x - wd0[i])).join() === '40,0,20,0', { wd0, wd1 });
check('una batalla a medias se cancela y no cuenta', (await call('GET', `/admin/events/${du.id}`, undefined, admin)).winners.map(x => x.wins).join() === '1,1' && !['battle', 'searching'].includes((await duel(w)).state));

// Foto de perfil
const photo = async (u, bytes, name = 'foto.png') => { const fd = new FormData(); fd.append('photo', new Blob([bytes]), name); const r = await fetch(`${BASE}/api/auth/photo`, { method: 'POST', headers: { Authorization: `Bearer ${u.token}` }, body: fd }); return { status: r.status, json: await r.json() }; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
check('un archivo que no es foto se rechaza', (await photo(B, Buffer.from('<svg onload=alert(1)>'))).status === 400);
const ph = await photo(B, PNG);
const img = await fetch(BASE + ph.json.user.photo);
check('la foto se guarda y la ve cualquiera', ph.status === 200 && img.status === 200 && img.headers.get('content-type') === 'image/png' && Buffer.from(await img.arrayBuffer()).equals(PNG), ph);
check('la foto sale en el ranking', (await call('GET', '/rankings')).puzzles.rows.find(x => x.userId === B.id).photo === ph.json.user.photo);
await call('DELETE', `/admin/users/${B.id}/photo`, undefined, admin);
check('el panel puede quitarla', (await call('GET', '/auth/me', undefined, B.token)).user.photo === null && (await fetch(BASE + ph.json.user.photo)).status === 404);

// Ajustar o quitar el plan de un usuario: siempre con aviso
const G = await newUser();
const planOf = async () => (await call('GET', '/auth/me', undefined, G.token)).user.plan;
const chg = { action: 'adjust', noticeDays: 3, reason: 'prueba', planId: p2.id, puzzlesPerDay: 7, rewardCoins: 2.5, dailyCoins: 4, expiresAt: new Date(Date.now() + 40 * 86400000).toISOString() };
await refuses('sin plan no hay nada que ajustar', 'NO_PLAN', 'POST', `/admin/users/${G.id}/plan`, chg, admin);
// Poner un plan a quien no tiene: gratis, al momento y sin contar como su primera compra
const H = await newUser(A.ref);
const gift = { planId: p1.id, puzzlesPerDay: 6, rewardCoins: 1.5, dailyCoins: 2, reason: 'regalo', expiresAt: chg.expiresAt };
await refuses('un plan puesto a mano necesita un final válido', 'BAD_END', 'POST', `/admin/users/${H.id}/plan/assign`, { ...gift, expiresAt: '2020-01-01' }, admin);
await call('POST', `/admin/users/${H.id}/plan/assign`, gift, admin);
const hp = (await call('GET', '/auth/me', undefined, H.token)), hd = await call('GET', `/admin/users/${H.id}`, undefined, admin);
check('la administración pone un plan sin cobrarlo', hp.user.plan.id === p1.id && hp.user.plan.puzzlesPerDay === 6 && hp.wallet.available === 0 && hd.currentPlan.assigned && !hd.transactions.some(t => t.type === 'plan_purchase'), hd);
await refuses('no se pone un segundo plan', 'HAS_PLAN', 'POST', `/admin/users/${H.id}/plan/assign`, gift, admin);
await give(H, 100, 'USDT');
const firstPlans = async () => (await call('GET', '/referrals', undefined, A.token)).history.filter(b => b.kind === 'first_plan').length;
const fp0 = await firstPlans();
await call('POST', `/plans/${p2.id}/purchase`, {}, H.token);
check('su primera compra sigue premiando a quien lo invitó', await firstPlans() === fp0 + 1);
await give(G, 100, 'USDT');
await call('POST', `/plans/${p1.id}/purchase`, {}, G.token);
await refuses('no se cambia sin avisar con tiempo', 'NOTICE', 'POST', `/admin/users/${G.id}/plan`, { ...chg, noticeDays: 0 }, admin);
await refuses('hay que decir el motivo', null, 'POST', `/admin/users/${G.id}/plan`, { ...chg, reason: '' }, admin);
await refuses('no puede terminar antes de cambiar', 'BAD_END', 'POST', `/admin/users/${G.id}/plan`, { ...chg, expiresAt: new Date().toISOString() }, admin);
await call('POST', `/admin/users/${G.id}/plan`, chg, admin);
let gp = await planOf();
check('avisa y el plan sigue igual hasta la fecha', gp.id === p1.id && gp.puzzlesPerDay === p1.puzzlesPerDay && gp.change.puzzlesPerDay === 7 && Math.abs(Date.parse(gp.change.at) - Date.now() - 3 * 86400000) < 60000
  && (await call('GET', '/notifications', undefined, G.token)).notifications.some(x => x.title.startsWith('Tu plan cambia el')), gp);
await call('DELETE', `/admin/users/${G.id}/plan`, undefined, admin);
check('el cambio se puede cancelar', (await planOf()).change === null);
await call('POST', `/admin/users/${G.id}/plan`, { action: 'remove', noticeDays: 5, reason: 'prueba', refund: 3 }, admin);
gp = await planOf();
check('quitarlo también se avisa, con su devolución', gp.id === p1.id && gp.change.action === 'remove' && gp.change.refund === 3, gp);

// Contraseña nueva y eliminar usuario
const F = await newUser(A.ref);
const staff = await member(`cta_${uniq}`, 'moderator', ['users']);
check('sin el permiso no se cambian contraseñas ni se elimina', (await raw('POST', `/admin/users/${F.id}/password`, { password: 'OtraClave1' }, staff.token)).status === 403 && (await raw('DELETE', `/admin/users/${F.id}`, { confirm: F.name }, staff.token)).status === 403);
await call('DELETE', `/admin/team/${staff.id}`, undefined, admin);
await refuses('contraseña corta de usuario', null, 'POST', `/admin/users/${F.id}/password`, { password: 'corta' }, admin);
await call('POST', `/admin/users/${F.id}/password`, { password: 'ClaveNueva99' }, admin);
const signIn = (identifier, password) => raw('POST', '/auth/login', { identifier, password });
check('la contraseña nueva entra, la anterior no y su sesión se cierra', (await raw('GET', '/auth/me', undefined, F.token)).status === 401 && (await signIn(F.name, 'Password123')).status === 400 && (await signIn(F.name, 'ClaveNueva99')).status === 200);
F.token = (await signIn(F.name, 'ClaveNueva99')).json.token;
await give(F, 100, 'USDT'); await give(F, 500, 'CPZ');
await call('POST', `/plans/${p1.id}/purchase`, {}, F.token);
await play(F);
await call('POST', '/support/tickets', { subject: 'Borrar', body: 'hola' }, F.token);
await call('POST', '/wallet/withdrawals', { amount: 20, network: 'TRC20', address: 'T' + 'A'.repeat(33) }, F.token);
await refuses('eliminar exige repetir el nombre', 'CONFIRM', 'DELETE', `/admin/users/${F.id}`, { confirm: 'otro' }, admin);
await refuses('no se elimina con un retiro por resolver', 'PENDING_MONEY', 'DELETE', `/admin/users/${F.id}`, { confirm: F.name }, admin);
const wdF = (await call('GET', '/admin/finance/withdrawals', undefined, admin)).find(w => w.username === F.name).id;
await call('POST', `/admin/finance/withdrawals/${wdF}/reject`, { note: 'x' }, admin);
await call('DELETE', `/admin/users/${F.id}`, { confirm: F.name }, admin);
check('el eliminado no entra ni sale en el panel', (await raw('GET', '/auth/me', undefined, F.token)).status === 401 && (await signIn(F.name, 'ClaveNueva99')).status === 400 && (await raw('GET', `/admin/users/${F.id}`, undefined, admin)).status === 404
  && !(await call('GET', '/admin/users', undefined, admin)).some(u => u.id === F.id) && (await raw('POST', `/admin/users/${F.id}/reactivate`, {}, admin)).status === 404);
const traces = JSON.stringify([await call('GET', '/admin/finance/withdrawals', undefined, admin), await call('GET', '/admin/finance/transactions', undefined, admin), await call('GET', '/referrals', undefined, A.token), await call('GET', '/admin/tickets', undefined, admin), await call('GET', '/rankings')]);
check('su nombre desaparece y sus movimientos siguen', !traces.includes(F.name) && traces.includes(`eliminado#${F.id}`));
const again = await raw('POST', '/auth/register', { username: F.name, email: `${F.name}@gmail.com`, password: 'Password123' });
check('su nombre y correo quedan libres', again.status === 200 && again.json.user.id !== F.id, again);

// Rankings: premios, cierre a su hora y vuelta a cero. Se cierra en el próximo minuto de La Habana
const rk = await call('GET', '/admin/ranking', undefined, admin);
const rkBody = { ...rk.config, puzzles: [30, 20, 10], invites: [15, 5, 0] };
await refuses('un puesto del ranking no gana más que el anterior', null, 'PUT', '/admin/ranking', { ...rkBody, puzzles: [1, 2, 0] }, admin);
await call('PUT', '/admin/ranking', rkBody, admin);
let rks = await call('GET', '/rankings');
check('el ranking enseña premios y cuenta atrás', rks.puzzles.prizes.join() === '30,20,10' && rks.endsInMs > 0 && rks.endsInMs <= 7 * 86400000, rks);
const seenRk = await call('GET', '/admin/ranking', undefined, admin);
const dailyB = (await call('GET', `/admin/users/${B.id}`, undefined, admin)).puzzles;
check('suma solo puzzles del día, no de eventos; los invitados, solo con un día completo', dailyB === 3 && rks.puzzles.rows.find(x => x.userId === B.id).score === dailyB && !rks.puzzles.rows.some(x => x.userId === E.id) && rks.invites.rows.find(x => x.userId === A.id)?.score >= 1 && seenRk.invites.find(x => x.userId === A.id).score < (await call('GET', '/referrals', undefined, A.token)).stats.total, { rks });
const rankCoins = async () => Object.fromEntries(await Promise.all([A, B, D, E].map(async u => [u.id, (await wallet(u)).coins])));
const r0 = await rankCoins();
const close = new Date(Date.now() + (Date.now() % 60000 > 50000 ? 120000 : 60000));
const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: rk.config.timeZone, hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit' }).formatToParts(close).map(x => [x.type, x.value]));
await call('PUT', '/admin/ranking', { ...rkBody, day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), time: `${parts.hour}:${parts.minute}` }, admin);
rks = await call('GET', '/rankings');
check('cambiar el cierre mueve la cuenta atrás', rks.endsInMs <= 120000, rks.endsInMs);
await sleep(rks.endsInMs + 9500);
const rks2 = await call('GET', '/rankings');
const r1 = await rankCoins();
const won = {};
for (const b of ['puzzles', 'invites']) for (const x of rks[b].rows.slice(0, 3)) won[x.userId] = (won[x.userId] || 0) + rks[b].prizes[x.position - 1];
check('al cerrar cobran solo los tres primeros', Object.keys(r0).every(k => near(r1[k] - r0[k], won[k] || 0)), { r0, r1, won });
check('la semana nueva empieza de cero y recuerda a los ganadores', !rks2.puzzles.rows.length && !rks2.invites.rows.length && rks2.puzzles.last[0].userId === rks.puzzles.rows[0].userId && rks2.endsInMs > 6.9 * 86400000, rks2);
await call('PUT', '/admin/ranking', rk.config, admin);

// Canje de monedas
const C = await newUser();
await give(C, 1000, 'CPZ');
await refuses('canje por debajo del mínimo', null, 'POST', '/wallet/swap', { coins: 50, rate: 0.01 }, C.token);
await refuses('canje con precio antiguo', 'RATE_CHANGED', 'POST', '/wallet/swap', { coins: 200, rate: 0.5 }, C.token);
await refuses('canje sin monedas suficientes', null, 'POST', '/wallet/swap', { coins: 5000, rate: 0.01 }, C.token);
r = await call('POST', '/wallet/swap', { coins: 200, rate: 0.01 }, C.token);
check('200 CPZ son 2 USDT', near(r.wallet.available, 2) && near(r.wallet.coins, 800), r);
await settings({ coin_value_usdt: 0.05, swap_fee_pct: 10 });
r = await call('POST', '/wallet/swap', { coins: 800, rate: 0.05 }, C.token);
check('el nuevo valor y la comisión se aplican', near(r.wallet.available, 38) && r.wallet.coins === 0, r);
await settings({ coin_value_usdt: 0.01, swap_fee_pct: 0 });
await refuses('valor de moneda no válido', null, 'PUT', '/admin/settings', { coin_value_usdt: 'abc' }, admin);

// Retiros
const PAY_TX = 'ab12'.repeat(16);
const addr = 'T' + 'A'.repeat(33);
const wd = await Promise.all([1, 2].map(() => raw('POST', '/wallet/withdrawals', { amount: 30, network: 'TRC20', address: addr }, C.token)));
let wC = await wallet(C);
check('no se retira dos veces el mismo saldo', wd.filter(x => x.status === 200).length === 1 && near(wC.available, 8) && near(wC.pending, 30), { wd, wC });
let list = await call('GET', '/admin/finance/withdrawals', undefined, admin);
let id = list.find(w => w.username === C.name).id;
await call('POST', `/admin/finance/withdrawals/${id}/reject`, { note: 'prueba' }, admin);
wC = await wallet(C);
check('al rechazar vuelve el saldo', near(wC.available, 38) && near(wC.pending, 0), wC);
await call('POST', '/wallet/withdrawals', { amount: 30, network: 'TRC20', address: addr }, C.token);
id = (await call('GET', '/admin/finance/withdrawals', undefined, admin)).find(w => w.username === C.name && w.status === 'pending').id;
const ap = await Promise.all([1, 2].map(() => raw('POST', `/admin/finance/withdrawals/${id}/approve`, {}, admin)));
check('sin pagos con transacción la página pública está vacía', (await call('GET', '/payments')).count === 0);
await refuses('un hash que no es de la red', 'TXID_BAD', 'POST', `/admin/finance/withdrawals/${id}/complete`, { txid: 'abc' }, admin);
await call('POST', `/admin/finance/withdrawals/${id}/complete`, { txid: ` ${PAY_TX} ` }, admin);
const paid = await call('GET', '/payments');
check('el retiro pagado sale en la página pública, sin nombre completo ni billetera', paid.count === 1 && paid.users === 1 && paid.list[0].url.endsWith(PAY_TX) && paid.list[0].username.endsWith('***') && !JSON.stringify(paid).includes('address') && (await call('GET', '/config')).payments === true, paid);
wC = await wallet(C);
check('aprobar y completar', ap.filter(x => x.status === 200).length === 1 && near(wC.available, 8) && near(wC.pending, 0) && near(wC.totalWithdrawn, 30), { ap, wC });
await refuses('retiro mínimo', null, 'POST', '/wallet/withdrawals', { amount: 1, network: 'TRC20', address: addr }, C.token);

// Depósitos
await settings({ deposits_enabled: 0 });
const dep = await call('GET', '/wallet/deposit-info', undefined, C.token);
check('depósitos cerrados: no se enseña ninguna dirección', dep.networks.length === 0 && dep.paymentMethods.length === 0, dep);
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', EVM = '0x' + 'ab12'.repeat(10); // contrato público de USDT, solo como formato
const nets = (address, evm = '') => JSON.stringify([{ key: 'TRC20', name: 'Tron', address }, { key: 'BEP20', name: 'BNB', address: evm }]);
await settings({ deposits_enabled: 0, payment_methods: '[]', deposit_networks: nets('') });
await refuses('no se abren sin dirección', 'NO_DEPOSIT_OPTION', 'PUT', '/admin/settings', { deposits_enabled: 1 }, admin);
await refuses('una letra cambiada en la dirección se detecta', 'BAD_ADDRESS', 'PUT', '/admin/settings', { deposit_networks: nets(TRON.replace('q8Z', 'q9Z')), deposits_enabled: 1 }, admin);
await refuses('no se registra con los depósitos cerrados', 'DEPOSITS_CLOSED', 'POST', '/wallet/deposits', { amount: 20, network: 'TRC20', txid: 'x' }, C.token);
await settings({ deposits_enabled: 1, min_deposit_usdt: 5, deposit_networks: nets(` ${TRON} `, EVM), payment_methods: JSON.stringify([{ key: 'bp', name: 'Binance Pay', details: 'ID 555', active: 1 }]) });
const open = await call('GET', '/wallet/deposit-info', undefined, C.token);
check('depósitos abiertos: direcciones y métodos a la vista', open.networks.length === 2 && open.networks[0].address === TRON && open.paymentMethods.length === 1, open);
const hash = (uniq + 'a'.repeat(64)).replace(/[^a-f0-9]/g, '0').slice(0, 64);
const deposit = (amount, txid, network = 'TRC20') => ['POST', '/wallet/deposits', { amount, network, txid }, C.token];
await refuses('hace falta TXID o comprobante', 'PROOF_REQUIRED', ...deposit(20, ''));
await refuses('depósito mínimo', null, ...deposit(1, hash));
const sent = await Promise.all([raw(...deposit(20, hash)), raw(...deposit(20, `https://tronscan.org/#/transaction/${hash.toUpperCase()}`))]);
check('el mismo envío solo se registra una vez', sent.filter(x => x.status === 200).length === 1 && sent.some(x => x.json.code === 'TXID_USED'), sent);
const d1 = sent.find(x => x.status === 200).json.deposit.id;
const form = new FormData();
form.set('amount', '7'); form.set('network', 'pago:bp'); form.set('proof', new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' }), 'recibo.png');
const up = await fetch(BASE + '/api/wallet/deposits', { method: 'POST', headers: { Authorization: `Bearer ${C.token}` }, body: form });
const d2 = (await up.json()).deposit?.id;
const listed = await call('GET', '/admin/finance/deposits?status=pending', undefined, admin);
const withProof = listed.find(x => x.id === d2);
const proof = async (token) => fetch(BASE + withProof.proofUrl, { headers: { Authorization: `Bearer ${token}` } });
const seen = await proof(admin);
check('el administrador ve el comprobante', seen.status === 200 && seen.headers.get('content-type') === 'image/png' && (await seen.arrayBuffer()).byteLength === 8);
check('otra persona no ve el comprobante', (await proof(C.token)).status !== 200);
const prev = await wallet(C);
const okd = await Promise.all([1, 2].map(() => raw('POST', `/admin/finance/deposits/${d1}/approve`, { amount: 18.5 }, admin)));
check('se acredita una vez la cantidad recibida', okd.filter(x => x.status === 200).length === 1 && near((await wallet(C)).available, prev.available + 18.5), okd);
await call('POST', `/admin/finance/deposits/${d2}/reject`, { note: 'No llegó' }, admin);
await refuses('un depósito rechazado no se aprueba', null, 'POST', `/admin/finance/deposits/${d2}/approve`, {}, admin);
await refuses('no se quita la última dirección estando abiertos', 'NO_DEPOSIT_OPTION', 'PUT', '/admin/settings', { deposit_networks: nets(''), payment_methods: '[]' }, admin);
wC = await wallet(C);

// Notificaciones
const notes = async (u) => call('GET', '/notifications', undefined, u.token);
let nc = await notes(C);
const has = (title, kind) => nc.notifications.some(x => x.title === title && x.kind === kind && !x.read);
check('avisos de depósito y de retiro', has('Depósito acreditado', 'deposit') && has('Depósito rechazado', 'deposit') && has('Retiro completado', 'withdrawal'), nc.notifications.slice(0, 8));
const pub = await call('POST', '/admin/settings/announcements', { title: 'Día de pago', body: 'Los retiros se pagan los viernes', kind: 'payment' }, admin);
nc = await notes(C);
check('una publicación avisa a todos', pub.notified >= 3 && has('Día de pago', 'payment'), pub);
await call('POST', '/admin/settings/announcements', { title: 'Sin aviso', body: 'x', kind: 'news', notify: false }, admin);
await call('POST', '/notifications/read', {}, C.token);
nc = await notes(C);
check('se puede publicar sin avisar y marcar todo como leído', nc.unread === 0 && !nc.notifications.some(x => x.title === 'Sin aviso'), nc);

// Movimientos: la suma cuadra con cada saldo
const tx = await call('GET', '/wallet/transactions?limit=100', undefined, C.token);
const rows = tx.items || tx.transactions || tx;
const sum = (c) => rows.filter(t => t.currency === c).reduce((a, t) => a + t.amount, 0);
check('los movimientos cuadran con los saldos', near(sum('USDT'), wC.available) && near(sum('CPZ'), wC.coins), { usdt: sum('USDT'), cpz: sum('CPZ'), wC });

// Administración de planes
const level = 99;
const np = await call('POST', '/admin/plans', { level, name: 'Prueba', price: 1, dailyCoins: 1, rewardCoins: 2, puzzlesPerDay: 1, durationDays: 5 }, admin);
const adminPlans = await call('GET', '/admin/plans', undefined, admin);
const mine = adminPlans.find(p => p.level === level);
const wheel = (await call('GET', '/rewards/roulette', undefined, C.token)).prizes;
const spinAvg = wheel.reduce((sum, p) => sum + p.coins * p.chance / 100, 0); // con plan hay una tirada más al día
check('crear plan con su devolución calculada', !!mine && Math.abs(mine.returns.coins - (1 * 5 + (2 * 1 + spinAvg) * 6)) < 0.06, { np, mine });
await call('PUT', `/admin/plans/${mine.id}`, { level, name: 'Prueba 2', price: 1, dailyCoins: 1, rewardCoins: 3, puzzlesPerDay: 1, durationDays: 5 }, admin);
check('editar plan', (await call('GET', '/plans')).find(p => p.id === mine.id)?.rewardCoins === 3);
await call('POST', `/plans/${mine.id}/purchase`, {}, C.token);
await call('PUT', `/admin/plans/${mine.id}`, { level, name: 'Prueba 2', price: 1, dailyCoins: 9, rewardCoins: 9, puzzlesPerDay: 9, durationDays: 5 }, admin);
const bought = await call('GET', '/game/today', undefined, C.token);
check('quien ya compró conserva sus condiciones', bought.reward === 3 && bought.quota === 1, bought);
await call('DELETE', `/admin/plans/${mine.id}`, undefined, admin);
check('un plan quitado ya no se vende', !(await call('GET', '/plans')).some(p => p.id === mine.id));
const pay = (await notes(C)).nextPayment;
check('próximo pago del plan', pay?.coins === 1 && Date.parse(pay.at) > Date.now() && Date.parse(pay.at) - Date.now() <= 86400000, pay);
check('quien lo compró lo conserva', (await call('GET', '/auth/me', undefined, C.token)).user.plan?.name === 'Prueba 2');
check('se puede reutilizar el nivel', !!(await call('POST', '/admin/plans', { level, name: 'Otro', price: 1, dailyCoins: 0, rewardCoins: 1, puzzlesPerDay: 1, durationDays: 5 }, admin)));
await call('DELETE', `/admin/plans/${(await call('GET', '/plans')).find(p => p.level === level).id}`, undefined, admin);

// El resto del panel responde
// Lo que llegó en vivo al panel durante toda la prueba
const { ticketId } = await call('POST', '/support/tickets', { subject: 'Ayuda en vivo', body: 'hola' }, C.token);
await sleep(300);
const heard = (l) => Object.fromEntries(['deposits', 'withdrawals', 'plans', 'tickets', 'referrals'].map(t => [t, l.titles(t).length]));
check('depósitos, retiros, planes, tickets y bonos llegan al momento', Object.values(heard(liveOwner)).every(x => x > 0) && liveOwner.titles('deposits')[0].body.startsWith(C.name), heard(liveOwner));
check('un administrador recibe lo de sus permisos', ['deposits', 'withdrawals', 'plans', 'tickets'].every(t => liveBoss.titles(t).length) && !liveBoss.topics().has('referrals'), heard(liveBoss));
check('un moderador no recibe lo que no le toca', liveHelper.titles('tickets').length === 2 && [...liveHelper.topics()].every(t => ['tickets', 'team'].includes(t)), liveHelper.got);
check('usuarios y visitantes no reciben avisos del panel', !liveUser.got.length && !liveGuest.got.length, [liveUser.got, liveGuest.got]);
const todo = await call('GET', '/admin/pending', undefined, helper.token);
check('pendientes según permisos', todo.tickets > 0 && todo.deposits === 0 && todo.withdrawals === 0, todo);
await call('PUT', `/admin/team/${helper.id}`, { role: 'moderator', permissions: ['library'] }, admin);
await call('POST', `/admin/team/${boss.id}/password`, { password: 'OtraClave12345' }, admin);
await sleep(300);
const [h0, b0, o0] = [liveHelper, liveBoss, liveOwner].map(l => l.got.length);
await call('POST', `/admin/tickets/${ticketId}/close`, {}, admin);
await sleep(300);
check('sin permiso o con la sesión cerrada ya no llega nada', liveHelper.got.length === h0 && liveBoss.got.length === b0 && liveOwner.got.length > o0);
for (const l of [liveOwner, liveBoss, liveHelper, liveUser, liveGuest]) l.close();
for (const id of [boss.id, helper.id]) await call('DELETE', `/admin/team/${id}`, undefined, admin);

for (const p of ['/admin/stats/overview', '/admin/stats/daily', '/admin/users', `/admin/users/${C.id}`, '/admin/finance/deposits', '/admin/finance/swaps', '/admin/finance/transactions', '/admin/referrals', '/admin/library/puzzles', '/admin/settings/announcements', '/admin/audit-logs', '/admin/tickets', '/admin/ranking']) {
  const x = await raw('GET', p, undefined, admin);
  check(`GET ${p}`, x.status === 200, x);
}
for (const p of ['/notifications', '/wallet/deposits', '/wallet/withdrawals', '/wallet/swap', '/game/status', '/referrals']) {
  const x = await raw('GET', p, undefined, C.token);
  check(`GET ${p}`, x.status === 200, x);
}
check('un usuario no entra al panel', [401, 403].includes((await raw('GET', '/admin/stats/overview', undefined, C.token)).status));
await refuses('cambiar contraseña exige la actual', null, 'POST', '/admin/password', { current: 'mala', next: 'OtraClave2026' }, admin);

// Una base antigua puede traer una dirección que hoy no se aceptaría: esa se deja vacía.
if ((await raw('PUT', '/admin/settings', original, admin)).status !== 200) await settings({ ...original, deposits_enabled: 0, deposit_networks: nets('') });
console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
