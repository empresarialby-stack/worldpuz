// Prueba de humo de la API de Worldpuz — recorre el flujo completo de usuario.
// Uso: node tools/smoke-test.mjs [http://localhost:4000]
const BASE = process.argv[2] || 'http://localhost:4000';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

console.log(`Prueba de humo de Worldpuz contra ${BASE}\n`);

// 1. Salud y datos públicos
{
  const plans = await api('/api/plans');
  check('GET /api/plans → 15 planes', plans.json.length === 15, `(${plans.json.length})`);
  const rank = await api('/api/ranking');
  check('GET /api/ranking OK', rank.ok);
  const act = await api('/api/activity');
  check('GET /api/activity OK', act.ok);
  const ann = await api('/api/announcements');
  check('GET /api/announcements → contenido sembrado', ann.json.length >= 3);
}

// 2. Login admin + demo
const admin = (await api('/api/admin/login', { method: 'POST', body: { username: 'admin', password: 'Worldpuz2026!' } })).json;
check('Login admin OK', !!admin.token);
const demo = (await api('/api/auth/login', { method: 'POST', body: { identifier: 'demo', password: 'Demo1234!' } })).json;
check('Login demo OK', !!demo.token);

// 3. Ajuste administrativo de saldo + compra de plan
{
  const adj = await api(`/api/admin/users/${demo.user.id}/adjust`, { method: 'POST', token: admin.token, body: { amount: 100, reason: 'Saldo de prueba' } });
  check('Ajuste admin de saldo', adj.ok && Math.abs(adj.json.balanceAfter - 100) < 0.001, JSON.stringify(adj.json));
  const me = await api('/api/auth/me', { token: demo.token });
  check('Saldo demo = 100 USDT', Math.abs(me.json.wallet.available - 100) < 0.001);
  const buy = await api('/api/plans/1/purchase', { method: 'POST', token: demo.token });
  check('Compra plan nivel 1', buy.ok && buy.json.user.plan?.level === 1, JSON.stringify(buy.json));
  const me2 = await api('/api/auth/me', { token: demo.token });
  check('Saldo tras compra = 95 USDT', Math.abs(me2.json.wallet.available - 95) < 0.001);
}

// 4. Niveles + partida completa validada por servidor
{
  const lv = await api('/api/game/levels', { token: demo.token });
  const first = lv.json.levels.find(l => l.levelNumber === 1);
  check('Nivel 1 desbloqueado', first && first.state === 'available');
  check('Niveles bloqueados por requisito de plan', lv.json.levels.some(l => l.state === 'locked'));
  const start = await api('/api/game/start', { method: 'POST', token: demo.token, body: { levelId: first.id } });
  check('Inicio de sesión de juego', start.ok && start.json.session?.trayOrder?.length === 4, JSON.stringify(start.json));
  const s = start.json.session;
  await sleep(5200); // respeta el tiempo mínimo antifraude
  const fin = await api('/api/game/finish', {
    method: 'POST', token: demo.token,
    body: { sessionId: s.sessionId, token: s.token, placements: [0, 1, 2, 3] }
  });
  check('Partida completada con recompensa', fin.ok && fin.json.result?.total > 0, JSON.stringify(fin.json));
  check('Recompensa = 0.05 + bono 0.02', Math.abs(fin.json.result?.total - 0.07) < 0.0001);
  const st = await api('/api/game/status', { token: demo.token });
  check('Contador diario actualizado (1/2)', st.json.completedToday === 1 && st.json.remaining === 1);

  // Rechazo de partida demasiado rápida (antifraude)
  const start2 = await api('/api/game/start', { method: 'POST', token: demo.token, body: { levelId: first.id } });
  const fin2 = await api('/api/game/finish', {
    method: 'POST', token: demo.token,
    body: { sessionId: start2.json.session?.sessionId, token: start2.json.session?.token, placements: [0, 1, 2, 3] }
  });
  check('Rechazo antifraude de partida instantánea', !fin2.ok, JSON.stringify(fin2.json));

  // Rechazo con colocaciones incorrectas
  const start3 = await api('/api/game/start', { method: 'POST', token: demo.token, body: { levelId: first.id } });
  const fin3 = await api('/api/game/finish', {
    method: 'POST', token: demo.token,
    body: { sessionId: start3.json.session?.sessionId, token: start3.json.session?.token, placements: [1, 0, 2, 3] }
  });
  check('Rechazo de colocación incorrecta', !fin3.ok);
  await sleep(5200);
  const fin4 = await api('/api/game/finish', {
    method: 'POST', token: demo.token,
    body: { sessionId: start3.json.session?.sessionId, token: start3.json.session?.token, placements: [0, 1, 2, 3] }
  });
  check('La sesión rechazada no se puede cerrar después', !fin4.ok || fin4.json.timedOut);
}

// 5. Referidos: registro con código demo
const REF = demo.user.refCode;
const u2reg = await api('/api/auth/register', { method: 'POST', body: { username: 'invitado1', email: 'invitado1@test.worldpuz', password: 'Invitado123!', ref: REF } });
check('Registro con referido', u2reg.ok, JSON.stringify(u2reg.json));
const u2 = u2reg.json;
{
  const ref = await api('/api/referrals', { token: demo.token });
  check('Referido registrado en panel', ref.json.stats.total === 1, JSON.stringify(ref.json.stats));
  check('Bono de registro pendiente (se libera con el primer plan)', Math.abs(ref.json.stats.bonusesPending - 0.5) < 0.001);
}

// 6. Depósito de invitado1 + aprobación admin
{
  const dep = await api('/api/wallet/deposits', { method: 'POST', token: u2.token, body: { amount: 50, network: 'TRC20', txid: '0xtest-hash-123' } });
  check('Solicitud de depósito', dep.ok && dep.json.deposit.status === 'pending', JSON.stringify(dep.json));
  const list = await api('/api/admin/finance/deposits?status=pending', { token: admin.token });
  const target = list.json.find(d => d.id === dep.json.deposit.id);
  check('Depósito visible para admin', !!target);
  const ap = await api(`/api/admin/finance/deposits/${dep.json.deposit.id}/approve`, { method: 'POST', token: admin.token });
  check('Aprobación admin acredita saldo', ap.ok);
  const me = await api('/api/auth/me', { token: u2.token });
  check('Saldo invitado1 = 50 USDT', Math.abs(me.json.wallet.available - 50) < 0.001);
  check('Total depositado registrado', Math.abs(me.json.wallet.totalDeposited - 50) < 0.001);
}

// 7. invitado1 compra primer plan → bonos liberados para demo
{
  const buy = await api('/api/plans/2/purchase', { method: 'POST', token: u2.token });
  check('invitado1 compra plan 2', buy.ok && buy.json.user.plan?.level === 2, JSON.stringify(buy.json));
  const ref = await api('/api/referrals', { token: demo.token });
  check('Bono registro liberado + bono primer plan (5% de 10 = 0.5)', Math.abs(ref.json.stats.bonusesCredited - 1.0) < 0.001, JSON.stringify(ref.json.stats));
  check('invitado1 contado como "con plan"', ref.json.stats.withPlan === 1);
}

// 8. Retiro de demo: solicitud → revisión → aprobación → completado
{
  const me0 = await api('/api/auth/me', { token: demo.token });
  const saldo0 = me0.json.wallet.available;
  const w = await api('/api/wallet/withdrawals', {
    method: 'POST', token: demo.token,
    body: { amount: 10, network: 'TRC20', address: 'TVhK2mN8qR4xB7zW3pJ6fD9sG5cLwYtEab' }
  });
  check('Solicitud de retiro (comisión 2%)', w.ok && Math.abs(w.json.withdrawal.fee - 0.2) < 0.001 && Math.abs(w.json.withdrawal.net - 9.8) < 0.001, JSON.stringify(w.json));
  await api(`/api/admin/finance/withdrawals/${w.json.withdrawal.id}/review`, { method: 'POST', token: admin.token });
  const ap = await api(`/api/admin/finance/withdrawals/${w.json.withdrawal.id}/approve`, { method: 'POST', token: admin.token });
  check('Aprobación debita saldo', ap.ok);
  const me1 = await api('/api/auth/me', { token: demo.token });
  check('Saldo reducido exactamente 10 USDT', Math.abs(me1.json.wallet.available - (saldo0 - 10)) < 0.001);
  const co = await api(`/api/admin/finance/withdrawals/${w.json.withdrawal.id}/complete`, { method: 'POST', token: admin.token });
  check('Retiro completado', co.ok);
  const hist = await api('/api/wallet/withdrawals', { token: demo.token });
  check('Historial muestra estado completed', hist.json[0]?.status === 'completed');
}

// 9. Soporte
{
  const t = await api('/api/support/tickets', { method: 'POST', token: u2.token, body: { subject: 'Duda sobre retiros', body: '¿Cuánto tarda un retiro?' } });
  check('Ticket creado', t.ok, JSON.stringify(t.json));
  const rep = await api(`/api/admin/tickets/${t.json.ticketId}/reply`, { method: 'POST', token: admin.token, body: { body: 'Los retiros se procesan en menos de 24 horas.' } });
  check('Admin responde', rep.ok);
  const conv = await api(`/api/support/tickets/${t.json.ticketId}`, { token: u2.token });
  check('Usuario ve respuesta', conv.json.messages.some(m => m.sender === 'admin'));
}

// 10. Auditoría e historial
{
  const audit = await api('/api/admin/audit-logs', { token: admin.token });
  check('Registro de auditoría con acciones admin', audit.json.length > 5 && audit.json.some(a => a.action === 'approve_deposit'));
  const tx = await api('/api/wallet/transactions', { token: demo.token });
  const tipos = new Set(tx.json.transactions.map(t => t.type));
  check('Historial con tipos correctos', tipos.has('puzzle_reward') && tipos.has('plan_purchase') && tipos.has('withdrawal'), [...tipos].join(','));
  const daily = await api('/api/admin/stats/daily?days=7', { token: admin.token });
  check('Estadísticas diarias', daily.ok && daily.json.length === 7 && daily.json.some(d => d.puzzles > 0));
}

console.log(`\nResultado: ${passed} correctas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);
