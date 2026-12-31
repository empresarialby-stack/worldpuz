import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import { useApp } from '../context/AppContext';
import { battleTime, cpz, duration } from '../format';
import Countdown from './Countdown';
import { Coins, Progress } from './UI';
import Icon from './Icons';

const puzzles = (n) => `${cpz(n)} ${n === 1 ? 'puzzle' : 'puzzles'}`;
const TAG = { active: 'Evento en marcha', scheduled: 'Próximo evento', finished: 'Evento terminado' };

// Evento de puzzles: cuenta atrás, premios y quién va en cada puesto. En Inicio sale
// resumido (tres puestos); con `full`, en Jugar, los diez y el puesto propio.
export default function EventCard({ full = false }) {
  const { event, user, loadEvent } = useApp();
  const [me, setMe] = useState(null);
  const active = event?.status === 'active';
  const id = event?.id;

  // `event` cambia cada vez que alguien suma, así que el puesto propio va al día.
  useEffect(() => {
    if (!full || !user || !active) { setMe(null); return undefined; }
    let alive = true;
    get('/events/play').then(d => alive && setMe(d.me)).catch(() => {});
    return () => { alive = false; };
  }, [full, user, active, id, event]);

  if (!event) return null;
  const { status, prizes, ranking, pool } = event;
  const duel = event.kind === 'duel';
  const top3 = (n) => (n === 1 ? 'Gana CPZ el primero' : `Ganan CPZ los ${n} primeros`);
  const done = status === 'finished';
  if (done && !ranking.length) return null;
  const paid = prizes.filter(p => p > 0).length;
  // En un pool cada puesto gana lo que ha resuelto; en una competición, el premio del puesto.
  const places = pool ? ranking.map(who => ({ position: who.position, coins: who.solved * pool.reward, who })).slice(0, full ? 10 : 3) : [...prizes, ...(duel ? Array(7).fill(0) : [])].map((coins, i) => ({ position: i + 1, coins, who: ranking[i] }))
    .filter(p => (p.coins > 0 || p.who) && (!done || p.who)).slice(0, full ? 10 : 3);

  return (
    <section className={`card event ${status}`} aria-label={TAG[status]}>
      <div className="event-main">
        <span className="event-tag"><Icon name="trophy" size={16} /> {TAG[status]}</span>
        <h2>{event.name}</h2>
        {event.description && <p className="muted">{event.description}</p>}
        {!done && (
          <>
            <p className="event-when">{active ? 'Termina en' : 'Empieza en'}</p>
            <Countdown to={active ? event.endsAt : event.startsAt} onEnd={loadEvent} />
          </>
        )}
        {pool && !done && (
          <div className="pool">
            <span>{active ? <>Quedan <b>{cpz(pool.left)}</b> de {puzzles(pool.size)}</> : <>{puzzles(pool.size)} para todos</>}</span>
            {active && <Progress value={pool.left} max={pool.size} />}
          </div>
        )}
        <p className="muted small">
          {pool ? (done ? 'Los CPZ ya están en el saldo de quienes participaron.'
            : `Cada puzzle que resuelvas vale ${cpz(pool.reward)} CPZ. Los recibes todos juntos cuando termine el evento${active ? ', al acabarse los puzzles o el tiempo' : `, que dura ${duration(event.durationMinutes)} como máximo`}.`)
            : duel && !done ? `${active ? '' : `Dura ${duration(event.durationMinutes)}. `}Te enfrentas a otra persona conectada durante ${battleTime(event.battleSeconds)}. Gana la batalla quien resuelva más puzzles. ${top3(paid)} en batallas ganadas, y en un empate va delante quien resolvió más puzzles.`
            : done ? 'Los premios ya están en el saldo de los ganadores.'
            : `${active ? 'Resuelve' : `Dura ${duration(event.durationMinutes)}. Resuelve`} todos los puzzles que puedas. ${top3(paid)}, y en un empate va delante quien llegó antes.`}
        </p>
        {full && me && duel && <p className="event-me">{me.battles ? <>Ganaste <b>{me.wins}</b> de {me.battles} {me.battles === 1 ? 'batalla' : 'batallas'}. Vas en el puesto <b>{me.position}</b>.</> : 'Todavía no has jugado ninguna batalla.'}</p>}
        {full && me && !duel && <p className="event-me">{me.solved ? <>Llevas <b>{me.solved}</b> {me.solved === 1 ? 'puzzle' : 'puzzles'}. {pool ? <>Vas a recibir <b>{cpz(me.solved * pool.reward)} CPZ</b>.</> : <>Vas en el puesto <b>{me.position}</b>.</>}</> : 'Todavía no has resuelto ninguno.'}</p>}
        {active && (full
          ? <Link className="btn btn-primary btn-lg" to={duel ? '/play/duel' : '/play/event'}><Icon name={duel ? 'users' : 'puzzle'} size={18} /> {duel ? 'Buscar rival' : me?.solved ? 'Seguir jugando' : 'Jugar el evento'}</Link>
          : <Link className="btn btn-primary btn-lg" to={user ? '/play' : '/register'}>{user ? 'Ir al evento' : 'Crear cuenta y participar'}</Link>)}
      </div>
      {pool && !places.length ? <p className="muted event-empty">{active ? 'Nadie ha resuelto puzzles todavía. Empieza tú.' : 'Aquí verás quién resuelve más puzzles.'}</p> : <ol className="ranking" aria-label={pool ? 'Quién ha resuelto más' : done ? 'Ganadores' : 'Premios por puesto'}>
        {places.map(({ position, coins, who }) => (
          <li key={position} className={`${position <= 3 ? `top top-${position}` : ''} ${who && who.userId === user?.id ? 'me' : ''}`}>
            <span className="pos">{position}</span>
            <div className="grow">
              {who ? <><b>{who.username}{who.userId === user?.id ? ' (tú)' : ''}</b><small>{duel ? `${who.wins || 0} ${who.wins === 1 ? 'batalla ganada' : 'batallas ganadas'}, ` : ''}{who.solved} {who.solved === 1 ? 'puzzle' : 'puzzles'}</small></>
                : <small>{active ? 'Puesto libre' : `Puesto ${position}`}</small>}
            </div>
            {(coins > 0 || !duel) && <Coins value={coins} plus={done} />}
          </li>
        ))}
      </ol>}
    </section>
  );
}
