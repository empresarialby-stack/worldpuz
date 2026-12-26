import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { usdt, timeAgo } from '../format';
import { Empty } from './UI';
import Icon from './Icons';

// Banner de actividad de la comunidad en tiempo real (solo registros reales de la plataforma).
const KIND_META = {
  register: { icon: 'user', cls: 'act-register' },
  deposit: { icon: 'deposit', cls: 'act-deposit' },
  withdrawal: { icon: 'withdraw', cls: 'act-withdraw' },
  puzzle: { icon: 'puzzle', cls: 'act-puzzle' },
  plan: { icon: 'crown', cls: 'act-plan' }
};

export default function ActivityFeed() {
  const { activity, connected } = useApp();
  const [idx, setIdx] = useState(0);
  const visible = activity.slice(0, 8);

  useEffect(() => {
    if (visible.length <= 2) return;
    const t = setInterval(() => setIdx(i => i + 1), 3200);
    return () => clearInterval(t);
  }, [visible.length]);

  if (!visible.length) {
    return (
      <div className="card activity-card">
        <div className="activity-head">
          <span className="live-chip live-off"><span className="live-dot" /> Actividad de la comunidad</span>
        </div>
        <Empty icon="globe" title="Aún no hay movimientos registrados" hint="La actividad muestra únicamente movimientos reales de la plataforma." />
      </div>
    );
  }

  // Carrusel suave: muestra 2 items por página.
  const perPage = 2;
  const pages = Math.ceil(visible.length / perPage);
  const page = idx % pages;
  const items = visible.slice(page * perPage, page * perPage + perPage);

  return (
    <div className="card activity-card">
      <div className="activity-head">
        <span className={`live-chip ${connected === 'ws' ? 'live-on' : 'live-off'}`}>
          <span className="live-dot" /> Actividad de la comunidad {connected === 'ws' ? '· en vivo' : ''}
        </span>
      </div>
      <div className="activity-list" key={page}>
        {items.map(a => {
          const meta = KIND_META[a.kind] || KIND_META.puzzle;
          return (
            <div className="activity-item" key={a.id}>
              <span className={`activity-icon ${meta.cls}`}><Icon name={meta.icon} size={14} filled={meta.icon === 'puzzle'} /></span>
              <span className="activity-text">
                <b>{a.username}</b> {a.message}
                {a.amount != null && <span className="activity-amount"> +{usdt(a.amount)} USDT</span>}
              </span>
              <span className="activity-time">{timeAgo(a.createdAt)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
