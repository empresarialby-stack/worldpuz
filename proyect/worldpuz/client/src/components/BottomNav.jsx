import React from 'react';
import { NavLink } from 'react-router-dom';
import Icon from './Icons';

const TABS = [
  { to: '/', icon: 'home', label: 'Inicio' },
  { to: '/plans', icon: 'card', label: 'Planes' },
  { to: '/play', icon: 'puzzle', label: 'Jugar' },
  { to: '/invite', icon: 'gift', label: 'Invitar' },
  { to: '/profile', icon: 'user', label: 'Perfil' }
];

export default function BottomNav() {
  return (
    <nav className="bottom-nav">
      {TABS.map(t => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'}
          className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}>
          <span className="nav-icon"><Icon name={t.icon} size={21} filled={t.icon === 'puzzle'} /></span>
          <span className="nav-label">{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
