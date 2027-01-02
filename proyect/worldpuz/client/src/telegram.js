// La web dentro de Telegram. Telegram añade a la dirección, al abrirla, quién es (tgWebAppData, firmado).
// Se guarda en la pestaña por si se recarga. Fuera de Telegram no se carga nada.
const KEY = 'wp_telegram';
function read() {
  const fresh = new URLSearchParams(window.location.hash.slice(1)).get('tgWebAppData');
  try {
    if (fresh) sessionStorage.setItem(KEY, fresh);
    return fresh || sessionStorage.getItem(KEY) || '';
  } catch { return fresh || ''; }
}
export const initData = read();
export const inTelegram = initData !== '';
// Número de la cuenta de Telegram abierta. Solo para elegir pantalla: quien lo comprueba es el servidor.
export const telegramId = (() => { try { return String(JSON.parse(new URLSearchParams(initData).get('user')).id); } catch { return ''; } })();
export const startParam = new URLSearchParams(initData).get('start_param') || '';

// Telegram solo permite repartir y mover criptomonedas de la red TON en las mini apps.
// https://core.telegram.org/bots/blockchain-guidelines
export const onlyAllowed = (networks) => (inTelegram ? networks.filter(n => n.key === 'TON') : networks);

const scripts = {};
const loadScript = (src) => (scripts[src] ||= new Promise((resolve, reject) => {
  const s = Object.assign(document.createElement('script'), { src, async: true, onload: resolve });
  s.onerror = () => { delete scripts[src]; s.remove(); reject(new Error('No se pudo cargar')); };
  document.head.appendChild(s);
}));

// Antes de dibujar: su código lee la dirección, que después cambia al navegar. Si tarda, se sigue sin él.
export async function startTelegram() {
  if (!inTelegram) return;
  await Promise.race([loadScript('https://telegram.org/js/telegram-web-app.js').catch(() => {}), new Promise(r => setTimeout(r, 6000))]);
  const app = window.Telegram?.WebApp;
  try { app?.ready(); app?.expand(); app?.disableVerticalSwipes?.(); } catch { /* versión antigua */ }
}

// Abre una página en el navegador del teléfono.
export const openOutside = (url) => (window.Telegram?.WebApp?.openLink ? window.Telegram.WebApp.openLink(url) : window.open(url, '_blank'));

// Video de AdsGram. `seen` es 'done' (visto entero), 'skipped' (lo cerró) o 'none' (no había o falló, con el motivo).
export async function showVideo(blockId) {
  try {
    await loadScript('https://sad.adsgram.ai/js/sad.min.js');
    const out = await window.Adsgram.init({ blockId }).show();
    return { seen: out?.done ? 'done' : 'skipped' };
  } catch (e) {
    return e && !e.error && e.state && e.state !== 'load' ? { seen: 'skipped' } : { seen: 'none', reason: String(e?.description || e?.message || '').slice(0, 160) };
  }
}
