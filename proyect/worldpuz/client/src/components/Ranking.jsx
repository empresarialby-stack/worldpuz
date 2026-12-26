import React from 'react';
import { useApp } from '../context/AppContext';
import { usdt } from '../format';
import { Avatar, Empty } from './UI';
import Icon from './Icons';

// Ranking de los 10 primeros (se actualiza automáticamente por WebSocket/sondeo).
export default function Ranking({ compact = false }) {
  const { ranking, user } = useApp();

  if (!ranking.length) {
    return (
      <Empty icon="trophy" title="El ranking aún está en blanco" hint="Los primeros puestos aparecen cuando la comunidad acumule ganancias reales." />
    );
  }

  return (
    <div className="ranking-list">
      {ranking.map(r => (
        <div className={`ranking-row ${r.userId === user?.id ? 'ranking-me' : ''}`} key={r.userId}>
          <span className={`ranking-pos pos-${r.position <= 3 ? r.position : 'n'}`}>
            {r.position === 1 ? <Icon name="trophy" size={15} filled /> : r.position}
          </span>
          <Avatar name={r.username} color={r.avatarColor} size={compact ? 30 : 36} />
          <div className="ranking-info">
            <b>{r.username}{r.userId === user?.id ? ' (tú)' : ''}</b>
            <span>Nivel {r.level || '—'} · {r.puzzles} puzzles</span>
          </div>
          <span className="ranking-earned">{usdt(r.earned)}<i> USDT</i></span>
        </div>
      ))}
    </div>
  );
}
