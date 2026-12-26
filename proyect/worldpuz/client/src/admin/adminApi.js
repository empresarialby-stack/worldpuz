const KEY = 'worldpuz_admin_token';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const getAdminToken = () => localStorage.getItem(KEY);

export const setAdminToken = (t) =>
  t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);

export async function adminApi(path, { method = 'GET', body, formData } = {}) {
  if (!API_BASE) {
    throw new Error('VITE_API_URL no está configurada en Vercel');
  }

  const headers = { Accept: 'application/json' };
  const token = getAdminToken();

  if (token) headers.Authorization = `Bearer ${token}`;

  if (!formData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}/api/admin${path}`, {
    method,
    headers,
    body: formData || (body !== undefined ? JSON.stringify(body) : undefined)
  });

  let json = {};

  try {
    json = await res.json();
  } catch {}

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login')) {
      setAdminToken(null);
    }

    throw new Error(json.error || `Error ${res.status}`);
  }

  return json;
}
