import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { get, post } from '../api';
import { useApp } from '../context/AppContext';
import { cpz, dateTime, timeAgo } from '../format';
import { Button, Empty, Loader } from './UI';
import Icon from './Icons';

// Cada tipo de aviso lleva a su página.
const KINDS = {
  deposit: ['deposit', '/profile/deposits'], withdrawal: ['withdraw', '/profile/withdrawals'],
  payment: ['clock', '/plans'], news: ['globe', '/profile/community'], support: ['support', '/profile/support'],
  task: ['tasks', '/tasks'], spin: ['wheel', '/roulette'], event: ['trophy', '/play'], prize: ['gift', '/profile/history'], account: ['user', '/profile/history'], general: ['bell', '/profile']
};

function NotificationList({ items, onPick }) {
  return (
    <ul className="notices">
      {items.map(n => {
        const [icon, to] = KINDS[n.kind] || KINDS.general;
        return (
          <li key={n.id}>
            <Link to={to} onClick={onPick} className={n.read ? '' : 'new'}>
              <span className="tile-icon"><Icon name={icon} size={18} /></span>
              <span className="grow"><b>{n.title}</b><small>{n.body}</small><small title={dateTime(n.createdAt)}>{timeAgo(n.createdAt)}</small></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Campana de la barra superior. Abrirla marca los avisos como leídos.
export default function NotificationBell() {
  const { unread, setUnread } = useApp();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const { pathname } = useLocation();

  const load = useCallback(async () => {
    setError(false);
    try {
      const d = await get('/notifications');
      setData(d);
      if (d.unread) await post('/notifications/read');
      setUnread(0);
    } catch { setError(true); }
  }, [setUnread]);

  useEffect(() => setOpen(false), [pathname]); // también si se sale por el menú
  // Al abrir, y si llega un aviso nuevo con el panel abierto.
  useEffect(() => { if (open && (!data || unread > 0)) load(); }, [open, unread]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); button.current.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);

  const toggle = () => { if (!open) setData(null); setOpen(!open); };
  const next = data?.nextPayment;

  return (
    <div className="bell" ref={box}>
      <button ref={button} type="button" className="bell-btn" onClick={toggle} aria-expanded={open} aria-label={unread ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <section className="bell-panel" aria-label="Notificaciones">
          <h2>Notificaciones</h2>
          {next && <p className="next-pay"><Icon name="clock" size={18} /><span>Próximo pago de tu plan {next.plan}: <b>+{cpz(next.coins)} CPZ</b>, {dateTime(next.at)}</span></p>}
          {error ? <Empty icon="info" title="No se pudieron cargar"><Button variant="soft" onClick={load}>Reintentar</Button></Empty>
            : !data ? <Loader />
              : data.notifications.length === 0 ? <Empty icon="bell" title="No tienes notificaciones" hint="Aquí verás tus depósitos, retiros, pagos y las novedades de la web." />
                : <NotificationList items={data.notifications} onPick={() => setOpen(false)} />}
        </section>
      )}
    </div>
  );
}
