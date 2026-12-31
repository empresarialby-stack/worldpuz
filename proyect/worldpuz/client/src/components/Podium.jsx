import React from 'react';
import { useApp } from '../context/AppContext';
import { Avatar, Coins } from './UI';
import { Crown } from './Icons';

const METAL = { 1: 'oro', 2: 'plata', 3: 'cobre' };

// Los tres primeros, cada uno en su círculo flotante con corona de oro, plata o cobre.
// `places`: [{ position, coins, who }]; sin `who` el puesto está libre.
export default function Podium({ places, detail }) {
  const { user } = useApp();
  return (
    <ol className="podium">
      {places.map(({ position, coins, who }) => {
        const me = who && who.userId === user?.id;
        return (
          <li key={position} className={`place-${position} ${me ? 'me' : ''} ${who ? '' : 'free'}`} aria-label={`Puesto ${position}, corona de ${METAL[position]}`}>
            <div className="podium-float">
              <Crown place={position} size={position === 1 ? 46 : 36} />
              <span className="podium-ring">{who ? <Avatar name={who.username} photo={who.photo} size={position === 1 ? 92 : 70} /> : <span className="podium-empty">?</span>}</span>
              <span className="podium-pos">{position}</span>
            </div>
            <b>{who ? who.username : 'Puesto libre'}</b>
            {who && <small>{me ? 'Tú, ' : ''}{detail(who)}</small>}
            {coins > 0 && <Coins value={coins} />}
          </li>
        );
      })}
    </ol>
  );
}
