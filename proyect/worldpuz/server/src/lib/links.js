const { badRequest } = require('./util');

// Enlaces que escribe la administración y abren los usuarios: solo páginas web, sin sorpresas.
const TELEGRAM = ['t.me', 'telegram.me'];
const WHATSAPP = ['chat.whatsapp.com', 'whatsapp.com', 'wa.me'];

// Deja el enlace listo para abrir («t.me/canal» vale). Con `hosts` solo admite esos sitios.
function readLink(raw, name, hosts = null) {
  let text = String(raw ?? '').trim();
  if (!text) return '';
  if (hosts === TELEGRAM && /^@\w+$/.test(text)) text = `https://t.me/${text.slice(1)}`;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url;
  try { url = new URL(text); } catch { throw badRequest(`El enlace de ${name} no es válido`, 'BAD_LINK'); }
  const host = url.hostname.replace(/^www\./, '');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || !host.includes('.') || url.href.length > 500) throw badRequest(`El enlace de ${name} no es válido`, 'BAD_LINK');
  if (hosts && !hosts.includes(host)) throw badRequest(`El enlace de ${name} debe empezar por https://${hosts[0]}/`, 'BAD_LINK');
  return url.href;
}

module.exports = { readLink, TELEGRAM, WHATSAPP };
