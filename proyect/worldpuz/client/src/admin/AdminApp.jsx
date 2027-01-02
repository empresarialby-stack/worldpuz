import React, { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { adminApi, getAdminToken, setAdminToken } from './adminApi';
import { connectLive, useLive } from './live';
import { Button, Empty, Field, Loader, Toasts } from '../components/UI';
import Icon, { LogoMark } from '../components/Icons';
import { ThemeButton } from '../components/Theme';

import Dashboard from './Dashboard';
import Users from './Users';
import PlansAdmin from './PlansAdmin';
import Library from './Library';
import Finance from './Finance';
import Referrals from './Referrals';
import Stats from './Stats';
import Settings from './Settings';
import Tickets from './Tickets';
import Tasks from './Tasks';
import Roulette from './Roulette';
import Events from './Events';
import Rankings from './Rankings';
import Team from './Team';

// Panel de administración independiente y protegido (/admin).
const TABS = [
  { to: '/admin', icon: 'chart', label: 'Panel', end: true, needs: ['stats'], page: <Dashboard /> },
  { to: '/admin/users', icon: 'users', label: 'Usuarios', needs: ['users'], page: <Users /> },
  { to: '/admin/plans', icon: 'card', label: 'Planes', needs: ['plans'], page: <PlansAdmin /> },
  { to: '/admin/tasks', icon: 'tasks', label: 'Tareas', needs: ['tasks'], page: <Tasks /> },
  { to: '/admin/roulette', icon: 'wheel', label: 'Ruleta', needs: ['roulette'], page: <Roulette /> },
  { to: '/admin/events', icon: 'trophy', label: 'Eventos', needs: ['events'], page: <Events /> },
  { to: '/admin/rankings', icon: 'crown', label: 'Rankings', needs: ['events'], page: <Rankings /> },
  { to: '/admin/library', icon: 'image', label: 'Puzzles', needs: ['library'], page: <Library /> },
  { to: '/admin/finance', icon: 'cash', label: 'Finanzas', needs: ['finance', 'settings'], page: <Finance /> },
  { to: '/admin/referrals', icon: 'gift', label: 'Referidos', needs: ['referrals'], page: <Referrals /> },
  { to: '/admin/stats', icon: 'chart', label: 'Estadísticas', needs: ['stats'], page: <Stats /> },
  { to: '/admin/tickets', icon: 'support', label: 'Tickets', needs: ['tickets'], page: <Tickets /> },
  { to: '/admin/team', icon: 'shield', label: 'Equipo', team: true, page: <Team /> },
  { to: '/admin/settings', icon: 'settings', label: 'Ajustes', page: <Settings /> } // todos pueden cambiar su contraseña
];

// Adónde lleva cada aviso.
const linkFor = (topic, me) => ({
  deposits: '/admin/finance?tab=deposits', withdrawals: '/admin/finance?tab=withdrawals',
  tasks: '/admin/tasks', tickets: '/admin/tickets', events: '/admin/events', rankings: '/admin/rankings', referrals: '/admin/referrals',
  plans: me.permissions.includes('users') ? '/admin/users' : '/admin/finance?tab=txs'
}[topic]);

export default function AdminApp() {
  const [token, setTokenState] = useState(getAdminToken());
  const [me, setMe] = useState(null);
  const [failed, setFailed] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [pending, setPending] = useState({});
  const [live, setLive] = useState(true);
  const toast = (message, type = 'ok', to = null) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-3), { id, message, type, to }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), to ? 12000 : 4200);
  };

  useEffect(() => {
    const out = () => setTokenState(null); // la API rechazó la sesión
    window.addEventListener('admin-logout', out);
    return () => window.removeEventListener('admin-logout', out);
  }, []);

  // Los permisos se piden al entrar. El servidor los comprueba en cada petición.
  const loadMe = () => { setFailed(false); adminApi('/me').then(setMe).catch(e => { if (e.status !== 401) setFailed(true); }); };
  useEffect(() => { setMe(null); if (token) loadMe(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conexión en vivo: aviso con enlace, números del menú y pantallas al día.
  const myId = me?.id;
  useEffect(() => (myId && token ? connectLive(setLive) : undefined), [myId, token]);
  useLive(null, ({ title, body, topic }) => {
    adminApi('/pending').then(setPending).catch(() => {});
    if (title) toast(<><b>{title}</b><br />{body}</>, 'live', linkFor(topic, me));
  });
  useLive(['team'], () => { adminApi('/me').then(setMe).catch(() => {}); }); // permisos cambiados
  const waiting = (pending.deposits || 0) + (pending.withdrawals || 0) + (pending.tickets || 0) + (pending.tasks || 0);
  useEffect(() => {
    if (!token || !waiting) return undefined;
    const before = document.title;
    document.title = `(${waiting}) ${before}`;
    return () => { document.title = before; };
  }, [waiting, token]);

  const logout = () => { setAdminToken(null); setTokenState(null); };
  const loggedIn = () => { setTokenState(getAdminToken()); };

  if (!token) return <><AdminLogin onLogin={loggedIn} toast={toast} /><Toasts items={toasts} /></>;

  if (failed) return <Empty icon="info" title="No se pudo conectar con el servidor"><Button variant="soft" onClick={loadMe}>Reintentar</Button></Empty>;
  if (!me) return <><Loader /><Toasts items={toasts} /></>;
  const can = (...permissions) => permissions.some(p => me.permissions.includes(p));
  const tabs = TABS.filter(t => (t.team ? me.role !== 'moderator' : !t.needs || can(...t.needs)));

  const count = (t) => ({ Finanzas: (pending.deposits || 0) + (pending.withdrawals || 0), Tickets: pending.tickets || 0, Tareas: pending.tasks || 0 }[t.label] || 0);

  return (
    <div className="admin-shell">
      <div className="admin-topbar">
        <div className="brand">
          <LogoMark size={30} />
          <span>Administración</span>
          {!live && <small className="muted">Reconectando…</small>}
        </div>
        <div className="topbar-right"><ThemeButton /><button className="btn btn-soft btn-sm" onClick={logout}><Icon name="logout" size={14} /> Salir</button></div>
      </div>

      <div className="admin-tabs">
        {tabs.map(t => (
          <NavLink key={t.to} to={t.to} end={t.end}
            className="tab">
            <Icon name={t.icon} size={15} />&nbsp;{t.label}
            {count(t) > 0 && <span className="tab-count" aria-label={`${count(t)} por atender`}>{count(t)}</span>}
          </NavLink>
        ))}
      </div>

      <AdminCtx.Provider value={{ toast, me, can }}>
        <Routes>
          {tabs.map(t => (t.end ? <Route key={t.to} index element={t.page} /> : <Route key={t.to} path={t.to.slice('/admin/'.length)} element={t.page} />))}
          <Route path="*" element={<Navigate to={tabs[0].to} replace />} />
        </Routes>
      </AdminCtx.Provider>

      <Toasts items={toasts} />
    </div>
  );
}

export const AdminCtx = React.createContext({ toast: () => {}, can: () => false });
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
