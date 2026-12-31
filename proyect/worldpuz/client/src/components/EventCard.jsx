import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import { useApp } from '../context/AppContext';
import { duration } from '../format';
import Countdown from './Countdown';
import { Coins } from './UI';
import Icon from './Icons';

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
  const { status, prizes, ranking } = event;
  const done = status === 'finished';
  if (done && !ranking.length) return null;
  const paid = prizes.filter(p => p > 0).length;
  const places = prizes.map((coins, i) => ({ position: i + 1, coins, who: ranking[i] }))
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
        <p className="muted small">
          {done ? 'Los premios ya están en el saldo de los ganadores.'
            : `${active ? 'Resuelve' : `Dura ${duration(event.durationMinutes)}. Resuelve`} todos los puzzles que puedas. ${paid === 1 ? 'Gana CPZ el primero' : `Ganan CPZ los ${paid} primeros`}, y en un empate va delante quien llegó antes.`}
        </p>
        {full && me && <p className="event-me">{me.solved ? <>Llevas <b>{me.solved}</b> {me.solved === 1 ? 'puzzle' : 'puzzles'}. Vas en el puesto <b>{me.position}</b>.</> : 'Todavía no has resuelto ninguno.'}</p>}
        {active && (full
          ? <Link className="btn btn-primary btn-lg" to="/play/event"><Icon name="puzzle" size={18} /> {me?.solved ? 'Seguir jugando' : 'Jugar el evento'}</Link>
          : <Link className="btn btn-primary btn-lg" to={user ? '/play' : '/register'}>{user ? 'Ir al evento' : 'Crear cuenta y participar'}</Link>)}
      </div>
      <ol className="ranking" aria-label={done ? 'Ganadores' : 'Premios por puesto'}>
        {places.map(({ position, coins, who }) => (
          <li key={position} className={`${position <= 3 ? `top top-${position}` : ''} ${who && who.userId === user?.id ? 'me' : ''}`}>
            <span className="pos">{position}</span>
            <div className="grow">
              {who ? <><b>{who.username}{who.userId === user?.id ? ' (tú)' : ''}</b><small>{who.solved} {who.solved === 1 ? 'puzzle' : 'puzzles'}</small></>
                : <small>{active ? 'Puesto libre' : `Puesto ${position}`}</small>}
            </div>
            <Coins value={coins} plus={done} />
          </li>
        ))}
      </ol>
    </section>
  );
}
