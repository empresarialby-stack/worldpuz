// Cliente de la API de Worldpuz.
// Para despliegues divididos (frontend estático + backend en otro dominio),
// define VITE_API_URL al compilar el cliente (p. ej. https://api.worldpuz.com).
// Si el backend no está disponible (sitio estático sin servidor), el cliente
// conmuta automáticamente al motor local (client/src/local) que replica la API
// en el navegador: los datos se guardan solo en ese navegador (modo demo).
import { localApi } from './local/engine.js';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'worldpuz_token';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); }

let modePromise = null;
let MODE = null; // 'server' | 'local'
export const isLocalMode = () => MODE === 'local';
// Promesa que se resuelve cuando se conoce el modo de operación.
export const whenModeReady = () => detectMode();

function detectMode() {
  if (!modePromise) {
    modePromise = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        const res = await fetch(`${API_BASE}/api/config`, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
        clearTimeout(timer);
        let json = null;
        try { json = await res.json(); } catch { json = null; }
        MODE = (res.ok && json && typeof json.minDeposit === 'number' && typeof json.siteUrl === 'string') ? 'server' : 'local';
      } catch {
        MODE = 'local';
      }
      return MODE;
    })();
  }
  return modePromise;
}

export async function api(path, { method = 'GET', body, formData } = {}) {
  const mode = await detectMode();
  if (mode === 'local') {
    return localApi(method, path, { body, formData, token: getToken() });
  }
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (formData) {
    // multipart: el navegador fija Content-Type
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined
  });
  let json = {};
  try { json = await res.json(); } catch { json = {}; }
  if (res.status === 401 && !path.startsWith('/auth')) {
    setToken(null);
  }
  if (!res.ok) {
    const err = new Error(json.error || `Error ${res.status}`);
    err.status = res.status;
    err.code = json.code;
    throw err;
  }
  return json;
}

export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: 'POST', body });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });
export const upload = (p, formData) => api(p, { method: 'POST', formData });
