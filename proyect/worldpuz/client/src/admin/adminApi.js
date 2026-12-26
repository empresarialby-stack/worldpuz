// Cliente de API para el panel administrativo (token independiente del usuario).
// En modo local (sitio estático sin backend) usa el motor local del navegador.
import { localApi } from '../local/engine.js';
import { whenModeReady, isLocalMode } from '../api.js';

const KEY = 'worldpuz_admin_token';
export const getAdminToken = () => localStorage.getItem(KEY);
export const setAdminToken = (t) => t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);

export async function adminApi(path, { method = 'GET', body, formData } = {}) {
  const mode = await whenModeReady();
  if (mode === 'local' || isLocalMode()) {
    try {
      // El motor local usa el mismo espacio de rutas que el servidor: /admin/...
      return await localApi(method, 'admin' + path, { body, formData, adminToken: getAdminToken() });
    } catch (err) {
      if (err.status === 401 && !path.startsWith('/login')) setAdminToken(null);
      throw err;
    }
  }
  const headers = {};
  const t = getAdminToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (formData) { /* multipart */ }
  else if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch('/api/admin' + path, {
    method,
    headers,
    body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined
  });
  let json = {};
  try { json = await res.json(); } catch { json = {}; }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login')) setAdminToken(null);
    const err = new Error(json.error || `Error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}
