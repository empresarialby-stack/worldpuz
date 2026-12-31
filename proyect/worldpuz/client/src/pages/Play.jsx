import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import { assetUrl } from '../asset';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import AdClaim, { PendingList, usePending } from '../components/AdClaim';
import EventCard from '../components/EventCard';
import Countdown from '../components/Countdown';
import { Button, Coins, Empty, Loader, PageHead } from '../components/UI';
import Icon from '../components/Icons';

// Los puzzles salen al azar. Al terminar los del día se ven los hechos y la cuenta atrás.
export default function Play() {
  const { user, config } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pending, reloadPending] = usePending('puzzle');
  const [prize, setPrize] = useState(null);

  const load = useCallback((quiet) => {
    setError(null);
    get('/game/today').then(d => setData({ ...d, resetsAt: Date.now() + d.resetsInMs })).catch(e => { if (quiet !== true) setError(e.message); });
  }, []);
  useEffect(() => load(), [load]);
  useChanges(['me', 'day', 'puzzles', 'settings'], load);

  const closePrize = useCallback(() => { setPrize(null); reloadPending(); load(); }, [reloadPending, load]);

  if (error) return <Empty icon="info" title="No se pudieron cargar los puzzles" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader label="Cargando puzzles…" />;
  if (data.empty) return <Empty icon="puzzle" title="Todavía no hay puzzles" hint="Vuelve más tarde." />;
  const can = data.remaining > 0;

  return (
    <>
      <PageHead title="Puzzles">Cada día te tocan puzzles distintos al azar. Coloca las tres piezas que faltan.</PageHead>

      <EventCard full />

      {can ? (
        <section className="card play-head">
          <dl className="figures">
            <div><dt>Te quedan hoy</dt><dd>{data.remaining} <i>de {data.quota}</i></dd></div>
            <div><dt>Premio por puzzle</dt><dd><Coins value={data.reward + data.bonus} plus size={20} /></dd></div>
            <div><dt>Tiempo</dt><dd>{data.timeSeconds} <i>s</i></dd></div>
          </dl>
          <Link className="btn btn-primary btn-lg" to="/play/now"><Icon name="puzzle" size={18} /> {data.completedToday ? 'Siguiente puzzle' : 'Jugar'}</Link>
          {config?.ads?.puzzleForPlans
            ? <p className="muted small">Para canjear cada premio completas un anuncio o una tarea.</p>
            : !user.plan && <p className="muted small">Sin plan, completas un anuncio o una tarea para canjear cada premio. <Link to="/plans">Con un plan no hace falta</Link>.</p>}
        </section>
      ) : (
        <section className="card day-done">
          <span className="tile-icon"><Icon name="check" size={22} /></span>
          <h2>{data.completedToday === 1 ? 'Ya hiciste tu puzzle de hoy' : `Ya hiciste tus ${data.completedToday} puzzles de hoy`}</h2>
          <p className="muted">Podrás resolver los próximos en</p>
          <Countdown to={data.resetsAt} onEnd={load} />
          {!user.plan && <p className="muted small"><Link to="/plans">Mira lo que incluye cada plan</Link>.</p>}
        </section>
      )}

      <PendingList items={pending} onClaim={setPrize} />

      {data.done.length > 0 && (
        <section>
          <h2 className="section-title">Hechos hoy</h2>
          <ul className="gallery">
            {data.done.map(p => (
              <li key={p.id}>
                <div className="done">
                  <img src={assetUrl(p.image)} alt="" width="400" height="400" />
                  <b><span className="grow">{p.name}</span>{p.coins > 0 && <Coins value={p.coins} plus size={15} />}</b>
                  {!p.claimed && <small>Premio por canjear</small>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdClaim prize={prize} onClose={() => setPrize(null)} onDone={closePrize} />
    </>
  );
}
