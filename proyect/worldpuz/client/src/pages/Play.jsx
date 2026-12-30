import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import { assetUrl } from '../asset';
import { useApp } from '../context/AppContext';
import AdClaim, { PendingList, usePending } from '../components/AdClaim';
import { Button, Coins, Empty, Loader, PageHead } from '../components/UI';
import Icon from '../components/Icons';

export default function Play() {
  const { user } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pending, reloadPending] = usePending('puzzle');
  const [prize, setPrize] = useState(null);

  const load = useCallback(() => { setError(null); get('/game/puzzles').then(setData).catch(e => setError(e.message)); }, []);
  useEffect(load, [load]);

  const closePrize = useCallback(() => { setPrize(null); reloadPending(); }, [reloadPending]);

  if (error) return <Empty icon="info" title="No se pudieron cargar los puzzles" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader label="Cargando puzzles…" />;
  const can = data.remaining > 0;

  return (
    <>
      <PageHead title="Puzzles">Elige una imagen y coloca las tres piezas que faltan.</PageHead>

      <section className="card play-head">
        <dl className="figures">
          <div><dt>Te quedan hoy</dt><dd>{data.remaining} <i>de {data.quota}</i></dd></div>
          <div><dt>Premio por puzzle</dt><dd><Coins value={data.reward + data.bonus} plus size={20} /></dd></div>
          <div><dt>Tiempo</dt><dd>{data.timeSeconds} <i>s</i></dd></div>
        </dl>
        {can ? <Link className="btn btn-primary btn-lg" to="/play/random"><Icon name="puzzle" size={18} /> Jugar uno al azar</Link>
          : <p className="muted">Ya completaste los de hoy. Vuelve mañana{user.plan ? '.' : ' o '}{!user.plan && <Link to="/plans">consigue más con un plan</Link>}{!user.plan && '.'}</p>}
        {!user.plan && can && <p className="muted small">Sin plan, verás un anuncio breve para canjear cada premio. <Link to="/plans">Con un plan no hay anuncios</Link>.</p>}
      </section>

      <PendingList items={pending} onClaim={setPrize} />

      <ul className="gallery">
        {data.puzzles.map(p => {
          const body = <><img src={assetUrl(p.image)} alt="" loading="lazy" width="400" height="400" /><b>{p.name}</b></>;
          return <li key={p.id}>{can ? <Link to={`/play/${p.id}`}>{body}</Link> : <div className="off">{body}</div>}</li>;
        })}
      </ul>

      <AdClaim prize={prize} onClose={() => setPrize(null)} onDone={closePrize} />
    </>
  );
}
