import { request } from '../api';

const KEY = 'worldpuz_admin_token';
export const getAdminToken = () => localStorage.getItem(KEY);
export const setAdminToken = (t) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export async function adminApi(path, opts) {
  try {
    return await request(`/admin${path}`, { ...opts, token: getAdminToken() });
  } catch (e) {
    if (e.status === 401 && getAdminToken()) {
      setAdminToken(null);
      window.dispatchEvent(new Event('admin-logout'));
    }
    throw e;
  }
}
