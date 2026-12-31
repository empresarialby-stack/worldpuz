const cfg = require('../config');

// Correos por la API de Brevo. Va por HTTPS porque Render cierra los puertos de correo (SMTP) en su plan gratuito.
const mailReady = () => !!(cfg.brevoApiKey && cfg.mailFrom);

async function sendMail({ to, subject, text, html }) {
  let reason;
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'api-key': cfg.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Worldpuz', email: cfg.mailFrom }, to: [{ email: to }], subject, textContent: text, htmlContent: html })
    });
    if (res.ok) return;
    reason = `${res.status} ${(await res.text()).slice(0, 300)}`;
  } catch (e) { reason = e.message; }
  console.error('[worldpuz] correo no enviado. Brevo:', reason);
  throw Object.assign(new Error('No se pudo enviar el correo con el código. Inténtalo de nuevo en un momento.'), { status: 503, expose: true });
}

module.exports = { mailReady, sendMail };
