import React from 'react';
import { useApp } from '../context/AppContext';
import { timeAgo } from '../format';
import { Coins } from './UI';
import Icon from './Icons';

const ICON = { register: 'user', puzzle: 'puzzle', roulette: 'wheel', task: 'tasks', event: 'trophy' };

// Banner de la comunidad: quién se une, quién completa puzzles con plan o tareas
// y qué sale en la ruleta. Con pocos movimientos no se desplaza, para no repetirlos.
export default function LiveBanner() {
  const { activity, live } = useApp();
  const items = (activity || []).slice(0, 16);
  const moving = items.length >= 5;
  const row = (hidden) => (
    <ul className="live-row" aria-hidden={hidden || undefined}>
      {items.map(a => (
        <li key={a.id}>
          <Icon name={ICON[a.kind]} size={16} />
          <span><b>{a.username}</b> {a.message}</span>
          {a.amount != null && <Coins value={a.amount} plus size={14} />}
          <small>{timeAgo(a.createdAt)}</small>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="live" aria-label="Actividad de la comunidad">
      <span className={`live-tag ${live ? 'on' : ''}`}>{live ? 'En vivo' : 'Comunidad'}</span>
      <div className="live-window">
        {items.length === 0
          ? <p className="live-empty">Aquí aparecerán los nuevos usuarios, los puzzles completados y las tareas hechas.</p>
          : <div className={`live-track ${moving ? 'moving' : ''}`} style={{ '--dur': `${items.length * 5}s` }}>{row(false)}{moving && row(true)}</div>}
      </div>
    </section>
  );
}
