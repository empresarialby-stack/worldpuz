import React from 'react';
import { useApp } from '../context/AppContext';
import { Avatar, Coins, Empty, Loader } from './UI';

// Los diez que más monedas han ganado.
export default function Ranking() {
  const { ranking, user } = useApp();
  if (!ranking) return <Loader />;
  if (!ranking.length) return <Empty icon="trophy" title="El ranking empieza vacío" hint="El primero que gane monedas ocupará el puesto 1." />;
  return (
    <ol className="ranking">
      {ranking.map(r => (
        <li key={r.userId} className={`${r.position <= 3 ? `top top-${r.position}` : ''} ${r.userId === user?.id ? 'me' : ''}`}>
          <span className="pos">{r.position}</span>
          <Avatar name={r.username} size={34} />
          <div className="grow">
            <b>{r.username}{r.userId === user?.id ? ' (tú)' : ''}</b>
            <small>{r.level ? `Nivel ${r.level}` : 'Sin plan'}, {r.puzzles} {r.puzzles === 1 ? 'puzzle' : 'puzzles'}</small>
          </div>
          <Coins value={r.earned} />
        </li>
      ))}
    </ol>
  );
}
