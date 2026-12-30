import React, { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { adminApi, getAdminToken, setAdminToken } from './adminApi';
import { Button, Field, Toasts } from '../components/UI';
import Icon, { LogoMark } from '../components/Icons';

import Dashboard from './Dashboard';
import Users from './Users';
import PlansAdmin from './PlansAdmin';
import Library from './Library';
import Finance from './Finance';
import Referrals from './Referrals';
import Stats from './Stats';
import Settings from './Settings';
import Tickets from './Tickets';
import Roulette from './Roulette';

// Panel de administración independiente y protegido (/admin).
const TABS = [
  { to: '/admin', icon: 'chart', label: 'Panel', end: true },
  { to: '/admin/users', icon: 'users', label: 'Usuarios' },
  { to: '/admin/plans', icon: 'card', label: 'Planes' },
  { to: '/admin/roulette', icon: 'wheel', label: 'Ruleta' },
  { to: '/admin/library', icon: 'image', label: 'Puzzles' },
  { to: '/admin/finance', icon: 'cash', label: 'Finanzas' },
  { to: '/admin/referrals', icon: 'gift', label: 'Referidos' },
  { to: '/admin/stats', icon: 'trophy', label: 'Estadísticas' },
  { to: '/admin/tickets', icon: 'support', label: 'Tickets' },
  { to: '/admin/settings', icon: 'settings', label: 'Ajustes' }
];

export default function AdminApp() {
  const [token, setTokenState] = useState(getAdminToken());
  const [toasts, setToasts] = useState([]);
  const toast = (message, type = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4200);
  };

  useEffect(() => {
    const out = () => setTokenState(null); // la API rechazó la sesión
    window.addEventListener('admin-logout', out);
    return () => window.removeEventListener('admin-logout', out);
  }, []);

  const logout = () => { setAdminToken(null); setTokenState(null); };
  const loggedIn = () => { setTokenState(getAdminToken()); };

  if (!token) return <><AdminLogin onLogin={loggedIn} toast={toast} /><Toasts items={toasts} /></>;

  return (
    <div className="admin-shell">
      <div className="admin-topbar">
        <div className="brand">
          <LogoMark size={30} />
          <span>Administración</span>
        </div>
        <button className="btn btn-soft btn-sm" onClick={logout}><Icon name="logout" size={14} /> Salir</button>
      </div>

      <div className="admin-tabs">
        {TABS.map(t => (
          <NavLink key={t.to} to={t.to} end={t.end}
            className="tab">
            <Icon name={t.icon} size={15} />&nbsp;{t.label}
          </NavLink>
        ))}
      </div>

      <AdminCtx.Provider value={{ toast }}>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="users" element={<Users />} />
          <Route path="plans" element={<PlansAdmin />} />
          <Route path="roulette" element={<Roulette />} />
          <Route path="library" element={<Library />} />
          <Route path="finance" element={<Finance />} />
          <Route path="referrals" element={<Referrals />} />
          <Route path="stats" element={<Stats />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </AdminCtx.Provider>

      <Toasts items={toasts} />
    </div>
  );
}

export const AdminCtx = React.createContext({ toast: () => {} });
export const useAdmin = () => React.useContext(AdminCtx);

function AdminLogin({ onLogin, toast }) {
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (getAdminToken()) nav('/admin', { replace: true });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await adminApi('/login', { method: 'POST', body: { username, password } });
      setAdminToken(out.token);
      sessionStorage.setItem('worldpuz_default_password', out.defaultPassword ? '1' : '');
      onLogin();
      toast(`Sesión administrativa iniciada (${out.admin.username})`);
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-intro">
          <LogoMark size={52} />
          <h1>Administración</h1>
        </div>
        <form onSubmit={submit}>
          <Field label="Usuario administrador">
            <input className="input" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required />
          </Field>
          <Field label="Contraseña">
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Button className="btn-lg btn-block" disabled={busy}>{busy ? 'Verificando…' : 'Acceder al panel'}</Button>
        </form>
      </div>
    </div>
  );
}
