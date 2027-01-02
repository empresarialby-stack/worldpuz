const db = require('../db');
const { isOn, getSetting } = require('./settings');
const { badRequest, maskUsername } = require('./util');

// Una cuenta por teléfono. El navegador guarda un identificador al azar y lo manda al entrar.
// El teléfono es de la primera cuenta que entra en él, y las demás no pueden usarlo, salvo:
//  · las cuentas de antes de esta regla, que siguen entrando donde entraban, y
//  · las que administración marca con `device_free`, para quienes comparten teléfono.
// Una web no puede leer el IMEI: quien borra los datos del navegador parece un teléfono nuevo.
// Por eso también se guardan sus rasgos (pantalla, gráfica, zona horaria…), que solo sirven para
// avisar al panel: dos teléfonos del mismo modelo los tienen iguales, así que no bloquean.

// Cabecera X-Device: «identificador.rasgos». null si falta o está mal escrita.
function readDevice(req) {
  const m = /^([0-9a-f-]{32,36})\.([0-9a-z]{1,20})$/.exec(String(req.headers['x-device'] || ''));
  return m && { id: m[1], traits: m[2] };
}

async function isLegacy(user) {
  const since = await getSetting('device_rule_since');
  return !!since && user.created_at < since;
}

// Usar dentro de db.tx(): el bloqueo impide que dos altas a la vez pasen con el mismo teléfono.
// `userId` es null al crear una cuenta.
async function claimDevice(req, userId) {
  const device = readDevice(req);
  const on = await isOn('one_account_per_device');
  if (!device) {
    if (on && !userId) throw badRequest('No se pudo reconocer tu teléfono. Actualiza la página e inténtalo otra vez.', 'DEVICE_REQUIRED');
    return;
  }
  await db.query('SELECT pg_advisory_xact_lock(742027, hashtext(?))', [device.id]);
  if (!on) return;
  const owner = await db.get(`SELECT u.id, u.username FROM user_devices d JOIN users u ON u.id = d.user_id
    WHERE d.device_id = ? AND u.status <> 'deleted' AND NOT u.device_free ORDER BY d.first_at, d.user_id LIMIT 1`, [device.id]);
  if (!owner || owner.id === userId) return;
  if (userId) {
    const me = await db.get('SELECT created_at, device_free FROM users WHERE id = ?', [userId]);
    if (me.device_free || await isLegacy(me)) return;
  }
  throw badRequest(`Este teléfono ya tiene una cuenta (${maskUsername(owner.username)}). Entra con ella. Solo se permite una cuenta por teléfono.`, 'DEVICE_TAKEN');
}

async function rememberDevice(req, userId) {
  const device = readDevice(req);
  if (!device) return;
  const now = new Date().toISOString();
  await db.run(`INSERT INTO user_devices (user_id, device_id, traits, ip, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, device_id) DO UPDATE SET traits = excluded.traits, ip = excluded.ip, last_at = excluded.last_at
    WHERE user_devices.last_at < ? OR user_devices.ip <> excluded.ip OR user_devices.traits <> excluded.traits`,
    [userId, device.id, device.traits, req.ip || '', now, now, new Date(Date.now() - 3600000).toISOString()]);
}

// Mira si se puede, sin apuntar nada: antes de mandar un código.
const checkDevice = (req, userId) => db.tx(() => claimDevice(req, userId));

// ¿Es el teléfono donde se creó la cuenta? Hay que mirarlo antes de enterDevice, que apunta el de ahora.
async function isFirstDevice(req, userId) {
  const device = readDevice(req);
  const first = device && await db.get('SELECT device_id FROM user_devices WHERE user_id = ? ORDER BY first_at LIMIT 1', [userId]);
  return !!first && first.device_id === device.id;
}

// Entrar en una cuenta que ya existe.
const enterDevice = (req, userId) => db.tx(async () => {
  await claimDevice(req, userId);
  await rememberDevice(req, userId);
});

// Otras cuentas del mismo teléfono (seguro) o de uno igual en la misma conexión (posible).
async function sharedWith(userId) {
  const rows = await db.all(`SELECT u.id, u.username, u.status, BOOL_OR(o.device_id = d.device_id) AS same
    FROM user_devices d JOIN user_devices o ON o.user_id <> d.user_id AND (o.device_id = d.device_id OR (o.traits = d.traits AND o.ip = d.ip AND d.ip <> ''))
    JOIN users u ON u.id = o.user_id AND u.status <> 'deleted'
    WHERE d.user_id = ? GROUP BY u.id ORDER BY same DESC, u.id LIMIT 20`, [userId]);
  return rows.map(r => ({ id: r.id, username: r.username, status: r.status, same: r.same }));
}

module.exports = { claimDevice, checkDevice, rememberDevice, enterDevice, isFirstDevice, sharedWith };
