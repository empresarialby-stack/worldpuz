import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import TopBar from '../../components/TopBar';

const MENU = [
  { to: '/profile', icon: 'user', label: 'Mi cuenta', end: true },
  { to: '/profile/wallet', icon: 'wallet', label: 'Billetera' },
  { to: '/profile/deposits', icon: 'deposit', label: 'Depósitos' },
  { to: '/profile/withdrawals', icon: 'withdraw', label: 'Retiros' },
  { to: '/profile/history', icon: 'history', label: 'Historial de acciones' },
  { to: '/profile/support', icon: 'support', label: 'Soporte' },
  { to: '/profile/community', icon: 'community', label: 'Comunidad' }
];

// Centro de cuenta: navegación entre información personal, billetera,
// depósitos, retiros, historial, soporte y comunidad.
// SIN botón de cierre de sesión por diseño: la sesión queda fija en el
// dispositivo para evitar cuentas múltiples (requisito de producto).
export default function ProfileLayout() {
  return (
    <div className="app-shell">
      <TopBar />
      <div className="tabs-scroll">
        <div className="tabs">
          {MENU.map(m => (
            <NavLink key={m.to} to={m.to} end={m.end}
              className={({ isActive }) => `tab ${isActive ? 'tab-active' : ''}`}>
              {m.label}
            </NavLink>
          ))}
        </div>
      </div>
      <Outlet />
    </div>
  );
}
