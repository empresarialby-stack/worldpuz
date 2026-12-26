import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { usdt } from '../format';
import { Avatar } from './UI';
import Icon from './Icons';
import { LogoMark } from './Icons';

// Cabecera global: logotipo, saldo USDT, botón Retirar, avatar y estado de conexión.
export default function TopBar() {
  const { user, wallet, connected } = useApp();
  const nav = useNavigate();
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <LogoMark size={32} />
        <span className="topbar-title">Worldpuz</span>
      </div>
      <div className="topbar-right">
        <span className={`conn-dot conn-${connected}`} title={connected === 'ws' ? 'Conexión en tiempo real' : connected === 'poll' ? 'Conexión por sondeo' : connected === 'local' ? 'Modo demo local: los datos se guardan en este navegador' : 'Sin conexión'} />
        <span className="balance-pill" onClick={() => nav('/profile/wallet')}>
          <Icon name="coin" size={15} />
          <b>{wallet ? usdt(wallet.available) : '0.00'}</b>&nbsp;USDT
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => nav('/profile/withdrawals')}>Retirar</button>
        <span className="topbar-avatar" onClick={() => nav('/profile')} role="button">
          <Avatar name={user?.username || '?'} color={user?.avatarColor} size={33} showDot />
        </span>
      </div>
    </header>
  );
}
