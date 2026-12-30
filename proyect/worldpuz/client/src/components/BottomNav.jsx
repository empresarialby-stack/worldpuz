import React from 'react';
import { NavLink } from 'react-router-dom';
import Icon from './Icons';
import { NAV } from './nav';

export default function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Secciones">
      {NAV.map(t => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} className="nav-item">
          <Icon name={t.icon} size={21} />
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
