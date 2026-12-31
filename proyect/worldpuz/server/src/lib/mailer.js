const cfg = require('../config');

// Los códigos salen del Gmail del dueño, por su script de Google (tools/gmail-codigos.gs). Va por HTTPS
// porque Render cierra los puertos de correo (SMTP) en su plan gratuito. El texto del correo está en el
// script, que solo acepta un correo y seis números: con su dirección no se puede mandar otra cosa.
const mailReady = () => /^https:\/\/script\.google\.com\/\S+\/exec$/.test(cfg.mailScriptUrl);

async function sendCode(to, code) {
  let reason;
  try {
    const res = await fetch(cfg.mailScriptUrl, {
      method: 'POST', signal: AbortSignal.timeout(25000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, code })
    });
    const text = await res.text();
    let out = null;
    try { out = JSON.parse(text); } catch { /* Google responde con una página cuando el script falla o pide permiso */ }
    if (res.ok && out?.ok === true) return;
    reason = `${res.status} ${out?.error || text.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)}`;
  } catch (e) { reason = e.message; }
  console.error('[worldpuz] código no enviado. Script de Gmail:', reason);
  throw Object.assign(new Error('No se pudo enviar el correo con el código. Inténtalo de nuevo en un momento.'), { status: 503, expose: true });
}

module.exports = { mailReady, sendCode };
