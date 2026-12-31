// Identificador de este navegador, para permitir una sola cuenta por teléfono (server/src/lib/devices.js).
// Se guarda en dos sitios: si se borra uno, se recupera del otro.
const KEY = 'worldpuz_device';
const VALID = /^[0-9a-f]{32}$/;

function read() {
  const cookie = new RegExp(`(?:^|; )${KEY}=([0-9a-f]+)`).exec(document.cookie)?.[1];
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* sin permiso */ }
  return [saved, cookie].find(v => VALID.test(v || ''));
}

function write(id) {
  try { localStorage.setItem(KEY, id); } catch { /* sin permiso */ }
  document.cookie = `${KEY}=${id}; path=/; max-age=31536000; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`;
}

function graphics() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

// Resumen de los rasgos del aparato: el mismo en incógnito o en otro navegador parecido.
function traits() {
  const { width, height } = window.screen;
  const n = navigator;
  const text = [Math.min(width, height), Math.max(width, height), window.devicePixelRatio, n.maxTouchPoints, n.hardwareConcurrency, n.platform,
    Intl.DateTimeFormat().resolvedOptions().timeZone, graphics()].join('|');
  let a = 5381, b = 52711;
  for (const c of text) { a = (a * 33) ^ c.charCodeAt(0); b = (b * 31) ^ c.charCodeAt(0); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

let header = null;
export function deviceHeader() {
  if (!header) {
    const id = read() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
    write(id);
    header = `${id}.${traits()}`;
  }
  return header;
}
