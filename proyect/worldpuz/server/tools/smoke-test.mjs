// Prueba integral de Worldpuz contra el backend real (PostgreSQL).
// Uso: node tools/smoke-test.mjs [http://localhost:4000]
// Cubre: salud, registro con Gmail y referido, Google inválido, login,
// planes con pago por puzzle, juego aleatorio 3×3, límite diario, depósitos
// y retiros con flujo administrativo, billeteras/métodos de pago editables,
// referidos, notificaciones, público y estadísticas.
const BASE = process.argv[2] || 'http://localhost:4000';
let ok = 0, fail = 0;
const uniq = Date.now().toString(36).slice(-6);

function check(name, cond, extra = '') {
  if (cond) { ok++; console.log(`✓ ${name}`); }
  else { fail++; console.log(`✗ ${name} ${extra}`); }
}

async function call(method, path, body, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + '/api' + path, {
    method, headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let json = {};
  try { json = await res.json(); } catch {}
  if (!res.ok) throw Object.assign(new Error(json.error || `HTTP ${res.status}`), { status: res.status, code: json.code, json });
  return { status: res.status, json };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function expectError(name, fn, code) {
  try { await fn(); check(name, false, '(no lanzó error)'); }
  catch (e) { check(name, e.status === 400 && (!code || e.code === code), `status=${e.status} code=${e.code || '-'} ${e.message}`); }
}

// ---------- 1. Salud y público ----------
{
  const res = await fetch(BASE + '/api/health');
  const j = await res.json();
  check('health responde ok', res.status === 200 && j.ok === true);
  const { json: cfg } = await call('GET', '/config');
  check('config pública', typeof cfg.minDeposit === 'number' && typeof cfg.siteUrl === 'string');
  const { json: acts } = await call('GET', '/activity?limit=5');
  check('actividad pública', Array.isArray(acts));
  const { json: rank } = await call('GET', '/ranking');
  check('ranking público', Array.isArray(rank));
  const { json: anns } = await call('GET', '/announcements');
  check('anuncios sembrados', anns.length >= 3);
}

// ---------- 2. Registro (usuario + Gmail + contraseña + referido opcional) ----------
let tokA, tokB, refCodeA;
{
  const { status, json } = await call('POST', '/auth/register', { username: `sma_${uniq}`, email: `sma_${uniq}@gmail.com`, password: 'Password123' });
  check('registro con Gmail', status === 200 && json.token && json.user.email === `sma_${uniq}@gmail.com`);
  tokA = json.token; refCodeA = json.user.refCode;

  const { json: j2 } = await call('POST', '/auth/register', { username: `smb_${uniq}`, email: `smb_${uniq}@gmail.com`, password: 'Password123', ref: refCodeA });
  check('registro con código de referido', j2.user.referredBy !== null);
  tokB = j2.token;

  await expectError('usuario duplicado rechazado', () => call('POST', '/auth/register', { username: `sma_${uniq}`, email: `x_${uniq}@gmail.com`, password: 'Password123' }));
  await expectError('correo inválido rechazado', () => call('POST', '/auth/register', { username: `smc_${uniq}`, email: 'no-es-correo', password: 'Password123' }));
  await expectError('contraseña corta rechazada', () => call('POST', '/auth/register', { username: `smd_${uniq}`, email: `smd_${uniq}@gmail.com`, password: 'corta' }));
  await expectError('código de referido inválido', () => call('POST', '/auth/register', { username: `sme_${uniq}`, email: `sme_${uniq}@gmail.com`, password: 'Password123', ref: 'NOEXISTE0' }));
}

// ---------- 3. Login y sesión ----------
{
  const { json } = await call('POST', '/auth/login', { identifier: `sma_${uniq}`, password: 'Password123' });
  check('login por usuario', !!json.token);
  const { json: j2 } = await call('POST', '/auth/login', { identifier: `sma_${uniq}@gmail.com`, password: 'Password123' });
  check('login por Gmail', !!j2.token);
  await expectError('login con contraseña incorrecta', () => call('POST', '/auth/login', { identifier: `sma_${uniq}`, password: 'Incorrecta1' }));
  const { json: me } = await call('GET', '/auth/me', undefined, tokB);
  check('auth/me con wallet y juego', me.wallet && me.game && typeof me.game.quota === 'number');
}

// ---------- 4. Google Sign-In (validación de token) ----------
{
  await expectError('ID token de Google inválido rechazado',
    () => call('POST', '/auth/google', { credential: 'token-falso' }), 'GOOGLE_INVALID');
}

// ---------- 5. Planes (pago por puzzle) ----------
{
  const { json: plans } = await call('GET', '/plans');
  check('15 planes sembrados', plans.length === 15, `got ${plans.length}`);
  const n3 = plans.find(p => p.level === 3);
  check('plan N3 con pago por puzzle', n3 && n3.rewardPerPuzzle === 0.10);
  await expectError('compra sin saldo rechazada', () => call('POST', `/plans/${n3.id}/purchase`, {}, tokB), 'INSUFFICIENT_FUNDS');
}

// ---------- 6. Depósitos: info, validaciones y aprobación administrativa ----------
let depId;
{
  const { json: info } = await call('GET', '/wallet/deposit-info', undefined, tokB);
  check('info de depósito con redes y métodos de pago',
    Array.isArray(info.networks) && info.networks.length >= 3 && Array.isArray(info.paymentMethods) && info.paymentMethods.length >= 1);
  await expectError('depósito bajo el mínimo', () => call('POST', '/wallet/deposits', { amount: 1, network: 'TRC20' }, tokB));
  await expectError('red inválida', () => call('POST', '/wallet/deposits', { amount: 20, network: 'SOL' }, tokB));
  const { json: dep } = await call('POST', '/wallet/deposits', { amount: 20, network: 'TRC20', txid: 'hash-demo-123' }, tokB);
  check('depósito registrado', dep.deposit.status === 'pending');
  depId = dep.deposit.id;

  const { json: ad } = await call('POST', '/admin/login', { username: 'admin', password: 'Worldpuz2026!' });
  const at = ad.token;
  const { json: pending } = await call('GET', '/admin/finance/deposits?status=pending', undefined, at);
  check('admin ve depósito pendiente', pending.some(d => d.id === depId));
  await call('POST', `/admin/finance/deposits/${depId}/approve`, {}, at);
  const { json: w } = await call('GET', '/wallet', undefined, tokB);
  check('saldo acreditado tras aprobar depósito', w.wallet.available === 20, `saldo=${w.wallet.available}`);
}

// ---------- 7. Compra de plan (N3) y referidos ----------
{
  const { json: bought } = await call('POST', '/plans/3/purchase', {}, tokB);
  check('plan N3 activo', bought.user.plan && bought.user.plan.level === 3);
  const { json: w } = await call('GET', '/wallet', undefined, tokB);
  check('saldo descontado por el plan', w.wallet.available === 5, `saldo=${w.wallet.available}`);
}

// ---------- 8. Juego: puzzle aleatorio 3×3, pago por plan, límites ----------
{
  const { json: cat } = await call('GET', '/game/puzzles', undefined, tokB);
  check('biblioteca activa', cat.puzzles.length >= 26, `got ${cat.puzzles.length}`);
  check('sin niveles: grid 3 y 3 piezas a arrastrar', cat.grid === 3 && cat.piecesToDrag === 3);
  check('pago por plan activo', cat.reward === 0.10 && cat.rewardSource === 'plan' && cat.plan && cat.plan.level === 3);

  const { json: s1 } = await call('POST', '/game/start', {}, tokB);
  const sess = s1.session;
  check('sesión con 6 pre-colocadas y 3 faltantes',
    sess.preSlots.length === 6 && sess.missingSlots.length === 3 && sess.trayOrder.length === 3);
  check('recompensa de la sesión = pago del plan', sess.reward === 0.10);

  // Colocación correcta primero (el antifraude rechaza y cierra la sesión).
  await sleep(4600);
  const { json: fin } = await call('POST', '/game/finish', { sessionId: sess.sessionId, token: sess.token, placements: sess.trayOrder }, tokB);
  check('puzzle completado con pago del plan', fin.result.total === 0.10, `total=${fin.result.total}`);

  await expectError('misma sesión no se puede cerrar dos veces', () =>
    call('POST', '/game/finish', { sessionId: sess.sessionId, token: sess.token, placements: sess.trayOrder }, tokB), 'SESSION_CLOSED');

  // Partida demasiado rápida (antifraude: la partida abre y cierra al instante).
  const { json: s2 } = await call('POST', '/game/start', {}, tokB);
  await expectError('token de partida inválido', () =>
    call('POST', '/game/finish', { sessionId: s2.session.sessionId, token: 'falso', placements: s2.session.trayOrder }, tokB), 'SESSION_TOKEN');
  await expectError('partida demasiado rápida (antifraude)', () =>
    call('POST', '/game/finish', { sessionId: s2.session.sessionId, token: s2.session.token, placements: s2.session.trayOrder }, tokB), 'TOO_FAST');

  // Colocación inválida (hueco equivocado)
  const { json: s3 } = await call('POST', '/game/start', {}, tokB);
  await sleep(4600);
  const wrong = s3.session.trayOrder.slice().reverse();
  if (wrong.join() === s3.session.trayOrder.join()) wrong.reverse();
  await expectError('colocaciones incorrectas rechazadas', () =>
    call('POST', '/game/finish', { sessionId: s3.session.sessionId, token: s3.session.token, placements: wrong }, tokB), 'INVALID_PLACEMENT');
}

// ---------- 9. Referidos ----------
{
  const { json: ref } = await call('GET', '/referrals', undefined, tokA);
  check('referido registrado', ref.stats.total >= 1);
  check('bono por registro pendiente o acreditado', ref.stats.bonusesCredited > 0 || ref.stats.bonusesPending > 0);
  check('enlace de invitación con código', ref.link.includes(`ref=${refCodeA}`));
}

// ---------- 10. Notificaciones ----------
{
  const { json: n } = await call('GET', '/notifications', undefined, tokB);
  check('notificaciones del juego y plan', n.notifications.length >= 2);
  await call('POST', '/notifications/read', {}, tokB);
  const { json: n2 } = await call('GET', '/notifications', undefined, tokB);
  check('marcar todas como leídas', n2.unread === 0);
}

// ---------- 11. Retiros con flujo administrativo ----------
let wdId;
{
  const { json: info } = await call('GET', '/wallet/withdraw-info', undefined, tokB);
  check('info de retiro con redes y comisión', info.networks.length >= 3 && typeof info.feePct === 'number');
  await expectError('retiro bajo el mínimo', () => call('POST', '/wallet/withdrawals', { amount: 5, network: 'TRC20', address: 'T' + 'A'.repeat(33) }, tokB));
  await expectError('dirección inválida para la red', () => call('POST', '/wallet/withdrawals', { amount: 12, network: 'TRC20', address: '0xnovalido' }, tokB));
  const { json: dep2 } = await call('POST', '/wallet/deposits', { amount: 12, network: 'TRC20' }, tokB);
  const { json: ad } = await call('POST', '/admin/login', { username: 'admin', password: 'Worldpuz2026!' });
  const at = ad.token;
  const { json: p2 } = await call('GET', '/admin/finance/deposits?status=pending', undefined, at);
  await call('POST', `/admin/finance/deposits/${dep2.deposit.id}/approve`, {}, at);

  const { json: wd } = await call('POST', '/wallet/withdrawals', { amount: 10, network: 'TRC20', address: 'T' + 'B'.repeat(33) }, tokB);
  check('retiro registrado con comisión', wd.withdrawal.status === 'pending' && wd.withdrawal.fee === 0.20 && wd.withdrawal.net === 9.80);
  wdId = wd.withdrawal.id;
  await call('POST', `/admin/finance/withdrawals/${wdId}/review`, {}, at);
  await call('POST', `/admin/finance/withdrawals/${wdId}/approve`, {}, at);
  await call('POST', `/admin/finance/withdrawals/${wdId}/complete`, {}, at);
  const { json: w2 } = await call('GET', '/wallet', undefined, tokB);
  check('retiro completado descontado del saldo', w2.wallet.totalWithdrawn === 10, `retirado=${w2.wallet.totalWithdrawn}`);
  await expectError('retiro ya completado no se vuelve a aprobar', () =>
    call('POST', `/admin/finance/withdrawals/${wdId}/approve`, {}, at));
}

// ---------- 12. Billeteras y métodos de pago configurables por el admin ----------
{
  const { json: ad } = await call('POST', '/admin/login', { username: 'admin', password: 'Worldpuz2026!' });
  const at = ad.token;
  const { json: st } = await call('GET', '/admin/settings', undefined, at);
  const nets = JSON.parse(st.deposit_networks);
  nets[0].address = 'TDireccionDelAdminActualizada000000000001';
  const methods = JSON.parse(st.payment_methods);
  methods.push({ key: 'efectivo', name: 'Pago en efectivo', details: 'Solo en oficina', active: 1 });
  const { json: saved } = await call('PUT', '/admin/settings', {
    deposit_networks: JSON.stringify(nets),
    payment_methods: JSON.stringify(methods)
  }, at);
  check('admin guarda billeteras y métodos', JSON.parse(saved.deposit_networks)[0].address.includes('DelAdmin'));
  const { json: info } = await call('GET', '/wallet/deposit-info', undefined, tokB);
  check('usuario ve la dirección actualizada', info.networks[0].address.includes('DelAdmin'));
  check('usuario ve el método añadido', info.paymentMethods.some(m => m.key === 'efectivo'));
}

// ---------- 13. Admin: planes, biblioteca, usuarios, stats, auditoría ----------
{
  const { json: ad } = await call('POST', '/admin/login', { username: 'admin', password: 'Worldpuz2026!' });
  const at = ad.token;
  const lvl = 90 + Math.floor(Math.random() * 9); // nivel único por ejecución (el toggle no borra)
  const { json: created } = await call('POST', '/admin/plans', { level: lvl, name: 'Plan Test', price: 100, dailyProfit: 1, rewardPerPuzzle: 0.5, puzzlesPerDay: 5, durationDays: 30 }, at);
  check('admin crea plan con pago por puzzle', created.ok);
  const { json: plist } = await call('GET', '/admin/plans', undefined, at);
  const test = plist.find(p => p.level === lvl);
  check('plan creado visible y editable', test && test.rewardPerPuzzle === 0.5);
  await call('POST', `/admin/plans/${test.id}/toggle`, {}, at);
  const { json: pub } = await call('GET', '/plans');
  check('plan desactivado sale del público', !pub.some(p => p.level === lvl));

  const { json: lib } = await call('GET', '/admin/library/puzzles', undefined, at);
  check('biblioteca administrable', lib.length >= 26 && typeof lib[0].plays === 'number');

  const { json: users } = await call('GET', `/admin/users?q=sma_${uniq}`, undefined, at);
  check('búsqueda de usuarios', users.length >= 1);
  const { json: udet } = await call('GET', `/admin/users/${users[0].id}`, undefined, at);
  check('detalle de usuario con transacciones', Array.isArray(udet.transactions));

  const { json: ov } = await call('GET', '/admin/stats/overview', undefined, at);
  check('estadísticas generales', ov.users >= 2 && ov.puzzlesCompleted >= 1);
  const { json: daily } = await call('GET', '/admin/stats/daily?days=3', undefined, at);
  check('serie diaria', daily.length === 3);
  const { json: audit } = await call('GET', '/admin/audit-logs?limit=10', undefined, at);
  check('auditoría registrada', audit.length >= 5);
}

// ---------- 14. Accesos no autorizados ----------
{
  const r1 = await fetch(BASE + '/api/auth/me');
  check('ruta de usuario sin token → 401', r1.status === 401, `got ${r1.status}`);
  const r2 = await fetch(BASE + '/api/admin/users', { headers: { Authorization: `Bearer ${tokA}` } });
  check('ruta admin con token de usuario → 403', r2.status === 403, `got ${r2.status}`);
}

console.log(`\nResultado: ${ok} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
