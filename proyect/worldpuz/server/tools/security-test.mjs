// Comprobaciones de seguridad contra una API recién arrancada con una base DE PRUEBAS y los límites
// normales (sin RATE_LIMIT_SCALE). Agota los límites a propósito: reinicia la API para repetirla.
// Uso: ADMIN_PASSWORD=... npm run security -- http://localhost:4000
const BASE = process.argv[2] || 'http://localhost:4000';
const uniq = Date.now().toString(36).slice(-6);
let ok = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`); };
async function raw(method, path, body, token) {
  const form = body instanceof FormData;
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: { ...(path === '/auth/register' && { 'X-Device': `${crypto.randomUUID()}.prueba` }), ...(token && { Authorization: `Bearer ${token}` }), ...(body && !form && { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body)
  });
  return { status: res.status, headers: res.headers, json: await res.json().catch(() => ({})) };
}
const signup = (username, more) => raw('POST', '/auth/register', { username, email: `${username}@gmail.com`, password: 'Password123', ...more });
const login = (identifier, password) => raw('POST', '/auth/login', { identifier, password });
const upload = (path, field, bytes, name, token) => { const f = new FormData(); f.set(field, new Blob([bytes]), name); f.set('body', 'hola'); return raw('POST', path, f, token); };
// Saluda como la web (la sesión en el primer mensaje) y dice si el servidor la reconoció.
const hello = (token) => new Promise((done, no) => {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ token }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'hello') { ws.close(); done(m.payload.authed); } };
  ws.onerror = no;
});

// Administración
check('la contraseña pública no entra', (await raw('POST', '/admin/login', { username: 'admin', password: 'Worldpuz2026!' })).json.code === 'PUBLIC_PASSWORD');
const admin = (await raw('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).json.token;
check('el administrador entra con la suya', !!admin);
check('no se puede volver a la pública', (await raw('POST', '/admin/password', { current: process.env.ADMIN_PASSWORD, next: 'Worldpuz2026!' }, admin)).status === 400);

// Cuentas y sesiones
const name = `seg_${uniq}`;
const { token, user } = (await signup(name)).json;
check('registro', !!token && user.hasPassword === true);
check('un nombre del equipo está reservado', (await signup(`Soporte_${uniq}`)).status === 400);
check('un nombre que no es texto se rechaza', (await raw('POST', '/auth/register', { username: { a: 1 }, email: 'a@b.co', password: 'Password123' })).status === 400);
const [head, payload] = token.split('.');
const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${payload}.`;
const asAdmin = `${head}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), role: 'admin' })).toString('base64url')}.${token.split('.')[2]}`;
check('una sesión sin firma no vale', (await raw('GET', '/auth/me', undefined, none)).status === 401);
check('una sesión manipulada no entra al panel', (await raw('GET', '/admin/me', undefined, asAdmin)).status === 401);
check('tiempo real con la sesión en el primer mensaje', await hello(token) && await hello(admin));
check('tiempo real: una sesión falsa queda como visitante', !(await hello(none)) && !(await hello(asAdmin)));

check('cambiar la contraseña exige la actual', (await raw('POST', '/auth/password', { current: 'mala', next: 'NuevaClave1' }, token)).status === 400);
const changed = await raw('POST', '/auth/password', { current: 'Password123', next: 'NuevaClave1' }, token);
check('se cambia la contraseña y esta sesión sigue', (await raw('GET', '/auth/me', undefined, changed.json.token)).status === 200, changed);
check('las sesiones anteriores se cierran', (await raw('GET', '/auth/me', undefined, token)).status === 401);
check('la contraseña nueva entra', (await login(name, 'NuevaClave1')).status === 200);
const mine = changed.json.token;

// Archivos
const ticket = (await raw('POST', '/support/tickets', { subject: 'x', body: 'y' }, mine)).json.ticketId;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
check('una página disfrazada de foto se rechaza', (await upload(`/support/tickets/${ticket}/messages`, 'image', '<script>alert(1)</script>', 'foto.png', mine)).json.code === 'BAD_FILE');
check('una foto de verdad se acepta', (await upload(`/support/tickets/${ticket}/messages`, 'image', PNG, 'foto.jpg', mine)).status === 200);
const image = (await raw('GET', `/support/tickets/${ticket}`, undefined, mine)).json.messages.at(-1).image.replace('/api', '');
const other = (await signup(`otro_${uniq}`)).json.token;
check('su dueño ve la imagen y otra persona no', (await raw('GET', image, undefined, mine)).status === 200 && (await raw('GET', image, undefined, other)).status === 404);
check('el nombre no admite comodines', (await raw('GET', '/support/images/%25', undefined, mine)).status === 404);

// Retiros: revisar y aprobar a la vez no puede reabrir uno ya aprobado
await raw('POST', `/admin/users/${user.id}/adjust`, { amount: 500, currency: 'USDT', reason: 'prueba' }, admin);
check('un ajuste desmedido se rechaza', (await raw('POST', `/admin/users/${user.id}/adjust`, { amount: 1e12, currency: 'USDT', reason: 'x' }, admin)).status === 400);
const address = `0x${'a'.repeat(40)}`;
let reopened = 0;
for (let i = 0; i < 6; i++) {
  const w = (await raw('POST', '/wallet/withdrawals', { amount: 20, network: 'BEP20', address }, mine)).json.withdrawal;
  await Promise.all([raw('POST', `/admin/finance/withdrawals/${w.id}/approve`, {}, admin), raw('POST', `/admin/finance/withdrawals/${w.id}/review`, {}, admin)]);
  if ((await raw('POST', `/admin/finance/withdrawals/${w.id}/reject`, {}, admin)).status === 200) reopened++;
}
const { wallet } = (await raw('GET', '/auth/me', undefined, mine)).json;
check('un retiro aprobado no se reabre ni se devuelve', !reopened && wallet.available === 380 && wallet.pending === 0 && wallet.totalWithdrawn === 120, { reopened, wallet });
const many = await Promise.all(Array.from({ length: 10 }, () => raw('POST', '/wallet/withdrawals', { amount: 100, network: 'BEP20', address }, mine)));
check('muchos retiros a la vez no gastan más que el saldo', many.filter(r => r.status === 200).length === 3, many.map(r => r.status));

// Errores y cabeceras
const broken = await raw('GET', '/support/tickets/abc', undefined, mine);
check('un error interno no cuenta detalles', broken.status === 500 && !broken.json.code, broken);
check('cabeceras de protección', /frame-ancestors 'none'/.test(broken.headers.get('content-security-policy')) && broken.headers.get('x-content-type-options') === 'nosniff');

// Límites. Van al final porque dejan esta conexión sin intentos.
const wrong = await Promise.all(Array.from({ length: 14 }, () => login(`otro_${uniq}`, 'mala')));
check('contraseñas a lo bruto: 10 intentos por cuenta', wrong.filter(r => r.status === 400).length === 10 && wrong.filter(r => r.status === 429).length === 4, wrong.map(r => r.status));
check('ni con la buena entra hasta que pase el tiempo', (await login(`otro_${uniq}`, 'Password123')).status === 429);
check('otra cuenta sí entra', (await login(name, 'NuevaClave1')).status === 200);
let made = 2;
while (made < 40 && (await signup(`m${made}_${uniq}`)).status === 200) made++;
check('cuentas en masa: 15 por hora desde un mismo sitio', made === 15, made);
const bad = await Promise.all(Array.from({ length: 14 }, () => raw('POST', '/admin/login', { username: 'admin', password: 'mala' })));
check('el panel también frena los intentos', bad.filter(r => r.status === 400).length === 10, bad.map(r => r.status));
const log = (await raw('GET', '/admin/audit-logs', undefined, admin)).json;
check('los accesos fallidos quedan en auditoría', log.filter(l => l.action === 'login_failed').length === 10);

console.log(`\n${ok} correctas, ${fail} con error`);
process.exit(fail ? 1 : 0);
