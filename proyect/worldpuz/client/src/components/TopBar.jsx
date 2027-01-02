import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { cpz, usdt } from '../format';
import { Avatar } from './UI';
import { BrandName, LogoMark, CoinMark } from './Icons';
import NotificationBell from './Notifications';
import { ThemeButton } from './Theme';
import { NAV } from './nav';

export default function TopBar() {
  const { user, wallet, coin } = useApp();
  return (
    <header className={`topbar${user ? ' signed' : ''}`}>
      <div className="topbar-in">
        <Link to="/" className="brand"><LogoMark size={30} /><BrandName /></Link>
        <nav className="top-nav" aria-label="Secciones">
          {NAV.slice(0, 5).map(t => <NavLink key={t.to} to={t.to} end={t.to === '/'}>{t.label}</NavLink>)}
        </nav>
        {user ? (
          <div className="topbar-right">
            <Link to="/profile/wallet" className="balance" aria-label="Tu billetera">
              <span><CoinMark size={16} /> {cpz(wallet?.coins)} <i>{coin.symbol}</i></span>
              <span>{usdt(wallet?.available)} <i>USDT</i></span>
            </Link>
            <ThemeButton />
            <NotificationBell />
            <Link to="/profile" className="avatar-link" aria-label="Tu perfil">
              <Avatar name={user.username} photo={user.photo} size={34} />
            </Link>
          </div>
        ) : (
          <div className="topbar-right">
            <ThemeButton />
            <Link to="/login" className="btn btn-ghost btn-sm">Entrar</Link>
            <Link to="/register" className="btn btn-primary btn-sm">Crear cuenta</Link>
          </div>
        )}
      </div>
    </header>
  );
}
