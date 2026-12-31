import { deviceHeader } from './device';

// Cliente de la API. Si el frontend y la API están en dominios distintos
// (Vercel + Render), define VITE_API_URL al compilar.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'worldpuz_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

// Un servidor gratuito dormido puede tardar cerca de un minuto en despertar.
const TIMEOUT_MS = 75000;
const SLOW_MS = 3500;

// Avisa a la interfaz cuando hay peticiones que tardan más de lo normal.
let slowCount = 0;
const slowListeners = new Set();
export function onSlowChange(fn) { slowListeners.add(fn); return () => slowListeners.delete(fn); }
function addSlow(n) { slowCount += n; slowListeners.forEach(fn => fn(slowCount > 0)); }

export async function request(path, { method = 'GET', body, formData, token } = {}) {
  const ctrl = new AbortController();
  let slow = false;
  const kill = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const slowTimer = setTimeout(() => { slow = true; addSlow(1); }, SLOW_MS);
  try {
    const res = await fetch(`${API_BASE}/api${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        ...(path.startsWith('/auth/') && { 'X-Device': deviceHeader() }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(!formData && body !== undefined && { 'Content-Type': 'application/json' })
      },
      body: formData || (body !== undefined ? JSON.stringify(body) : undefined)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json === null) {
      throw Object.assign(new Error(json?.error || 'El servidor no respondió bien. Inténtalo de nuevo.'), { status: res.status, code: json?.code });
    }
    return json;
  } catch (e) {
    if (e.status) throw e;
    throw Object.assign(new Error('No hay conexión con el servidor. Inténtalo de nuevo.'), { network: true });
  } finally {
    clearTimeout(kill);
    clearTimeout(slowTimer);
    if (slow) addSlow(-1);
  }
}

const api = (path, opts) => request(path, { ...opts, token: getToken() });
export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const del = (p) => api(p, { method: 'DELETE' });
export const upload = (p, formData) => api(p, { method: 'POST', formData });
