import React, { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

const MENU = [
  ['/profile', 'Mi cuenta'], ['/profile/wallet', 'Billetera'], ['/profile/swap', 'Cambiar monedas'],
  ['/profile/deposits', 'Depósitos'], ['/profile/withdrawals', 'Retiros'], ['/profile/history', 'Historial'],
  ['/profile/support', 'Soporte'], ['/profile/community', 'Comunidad']
];

// No hay botón de cerrar sesión: es una decisión del producto para evitar cuentas múltiples.
export default function ProfileLayout() {
  const { pathname } = useLocation();
  const nav = useRef(null);
  useEffect(() => { // en el móvil, la pestaña activa siempre a la vista
    const tab = nav.current.querySelector('.active');
    if (tab) nav.current.scrollLeft = tab.offsetLeft - (nav.current.clientWidth - tab.offsetWidth) / 2;
  }, [pathname]);
  return (
    <>
      <nav ref={nav} className="tabs-scroll" aria-label="Tu perfil">
        <div className="tabs">{MENU.map(([to, label]) => <NavLink key={to} to={to} end={to === '/profile'} className="tab">{label}</NavLink>)}</div>
      </nav>
      <Outlet />
    </>
  );
}
