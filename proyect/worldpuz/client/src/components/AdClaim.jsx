import React, { useCallback, useEffect, useState } from 'react';
import { get, post } from '../api';
import { useChanges } from '../live';
import { inTelegram, showVideo } from '../telegram';
import { cpz } from '../format';
import { useApp } from '../context/AppContext';
import { Button, Coins, Modal, Tabs } from './UI';
import Icon, { LogoMark } from './Icons';

// Premios sin canjear del usuario.
export function usePending(kind) {
  const [pending, setPending] = useState([]);
  const reload = useCallback(() => get('/rewards/pending').then(list => setPending(list.filter(p => !kind || p.kind === kind))).catch(() => {}), [kind]);
  useEffect(() => { reload(); }, [reload]);
  useChanges(['me'], reload);
  return [pending, reload];
}

export function PendingList({ items, onClaim }) {
  if (!items.length) return null;
  return (
    <section className="card pending">
      <h2>Premios por canjear</h2>
      <ul className="rows">
        {items.map(p => (
          <li key={`${p.kind}${p.refId}`}>
            <Icon name={p.kind === 'spin' ? 'wheel' : 'puzzle'} size={18} />
            <span className="grow">{p.kind === 'spin' ? 'Ruleta' : `Puzzle de ${p.label}`}</span>
            <Coins value={p.coins} plus />
            <Button variant="primary" className="btn-sm" onClick={() => onClaim(p)}>{p.needsAd ? 'Ver anuncio' : 'Canjear'}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Canje de un premio: anuncio o tarea (si hace falta) y abono. Quien da por visto el anuncio es el
// servidor: por el tiempo en el de la web, o porque la red de anuncios confirma la tarea.
export default function AdClaim({ prize, onClose, onDone }) {
  const { toast, setWallet, config } = useApp();
  // En Telegram el video se abre al tocar, sin ventana, y el premio se suma solo al terminar.
  const direct = inTelegram && !!config?.telegram?.video && !!prize?.needsAd;
  const [reason, setReason] = useState(''); // por qué no hubo video
  const [ad, setAd] = useState(null);
  const [left, setLeft] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [own, setOwn] = useState(false); // en el muro no había nada: anuncio de la web
  const [canOwn, setCanOwn] = useState(false);
  const [network, setNetwork] = useState(0);

  useEffect(() => { setOwn(false); }, [prize]);

  useEffect(() => {
    if (!prize) return undefined;
    setAd(null); setLeft(null); setError(null); setBusy(false); setCanOwn(false); setReason('');
    if (!prize.needsAd) { setLeft(0); return undefined; }
    let stop = false;
    let timer;
    const countdown = (end) => {
      const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
      tick();
      timer = setInterval(tick, 250);
    };
    post('/rewards/ad', { kind: prize.kind, refId: prize.refId, own, telegram: inTelegram }).then(async a => {
      if (stop) return;
      if (a.provider === 'adsgram') {
        setAd(a);
        const end = Date.now() + a.seconds * 1000;
        const { seen, reason: why } = await showVideo(a.blockId);
        if (stop) return;
        if (seen === 'none') { setReason(why); setError('Ahora mismo no hay videos. Prueba otra vez dentro de un rato.'); }
        else if (seen === 'skipped') setError('Mira el video hasta el final para recibir el premio');
        else timer = setTimeout(() => claim(a), Math.max(0, end - Date.now())); // si es más corto que el tiempo que pide el servidor, se espera
        return;
      }
      if (a.provider === 'wall') {
        setAd(a);
        if (a.ready) setLeft(0);
        else if (a.ownInMs !== null) timer = setTimeout(() => setCanOwn(true), a.ownInMs);
        return;
      }
      setAd(a);
      countdown(Date.now() + a.seconds * 1000);
    }).catch(e => { if (!stop) setError(e.message); });
    return () => { stop = true; clearInterval(timer); };
  }, [prize, attempt, own]);

  // Al confirmarse la tarea, o al volver a esta pestaña, se mira si el premio ya está listo.
  const waiting = !!ad?.url && left !== 0;
  useChanges(['me'], () => {
    if (!waiting) return;
    post('/rewards/ad', { kind: prize.kind, refId: prize.refId }).then(a => { if (a.ready) setLeft(0); }).catch(() => {});
  });

  const claim = async (seen) => {
    setBusy(true);
    try {
      const out = await post('/rewards/claim', { kind: prize.kind, refId: prize.refId, adId: (seen || ad)?.adId, token: (seen || ad)?.token });
      setWallet(out.wallet);
      toast(`Premio añadido: +${cpz(prize.coins)} CPZ`);
      onDone();
    } catch (e) {
      setBusy(false);
      setError(e.message);
      if (e.code === 'NOT_PENDING') onDone();
      if (e.code === 'AD_REQUIRED') setAttempt(a => a + 1); // la tarea se gastó en otro premio
    }
  };

  if (!prize) return null;

  if (direct && !error) return <div className="video-wait" role="status"><span className="spinner" aria-hidden="true" />Un momento…</div>;
  if (direct) {
    return (
      <Modal open title={reason ? 'No hay video' : 'No se sumó el premio'} onClose={onClose}>
        <p role="alert">{error}</p>
        <p className="muted small">{prize.kind === 'streak' ? 'Puedes recibir el premio más tarde, antes de que acabe el día.' : prize.kind === 'task' ? 'Puedes empezar la tarea otra vez cuando quieras.' : 'Tu premio queda guardado y podrás canjearlo después.'}</p>
        {reason && <p className="muted small">Respuesta de AdsGram: {reason}</p>}
        <Button className="btn-block" style={{ marginTop: 14 }} onClick={() => setAttempt(a => a + 1)}>Volver a intentarlo</Button>
      </Modal>
    );
  }

  const ready = left === 0;
  const wall = ad?.provider === 'wall';
  const walls = ad?.walls || [];
  const url = walls[network]?.url || ad?.url;
  return (
    <Modal open title={!prize.needsAd ? 'Canjear premio' : wall ? 'Completa un anuncio o una tarea' : 'Mira el anuncio para canjear'} onClose={onClose}>
      {prize.needsAd && wall && (
        <div className="ad-wall">
          {ready
            ? <p role="status"><b>Tarea confirmada.</b> Ya puedes canjear tu premio.</p>
            : (
              <>
                {walls.length > 1 && <Tabs tabs={walls.map((w, key) => ({ key, label: w.name }))} active={network} onChange={setNetwork} />}
                <p>Se abre en otra pestaña. Completa un video o una tarea y vuelve aquí para canjear tu premio.</p>
                <a className="btn btn-primary btn-block" href={url} target="_blank" rel="noopener"><Icon name="play" size={18} /> Ver anuncios y tareas</a>
                <p className="muted small" role="status">Esperando la confirmación. Puede tardar unos minutos y te avisaremos en la campana.</p>
              </>
            )}
        </div>
      )}
      {prize.needsAd && !wall && (
        <div className="ad-slot">
          <small>Anuncio de prueba</small>
          <LogoMark size={64} />
          <b>Tu anuncio podría estar aquí</b>
          <span className="ad-count" role="timer">{error ? '' : left === null ? 'Cargando…' : ready ? 'Anuncio terminado' : `Quedan ${left} s`}</span>
          {ad && <span className="ad-bar" style={{ animationDuration: `${ad.seconds}s` }} />}
        </div>
      )}
      <p className="claim-line">Premio <Coins value={prize.coins} plus size={22} /></p>
      {error && <p className="error-text" role="alert">{error}</p>}
      {wall && !ready && canOwn && <Button className="btn-block" variant="soft" onClick={() => setOwn(true)}>No me salen anuncios</Button>}
      {error && !ready
        ? <Button className="btn-block" variant="primary" onClick={() => setAttempt(a => a + 1)}>Volver a intentarlo</Button>
        : (!wall || ready) && <Button className="btn-block" variant="primary" disabled={!ready || busy} onClick={() => claim()}>{busy ? 'Canjeando…' : ready ? 'Canjear' : 'Espera a que termine'}</Button>}
      {prize.needsAd && <p className="muted center small">{prize.kind === 'task' ? 'Si cierras ahora, puedes empezar la tarea otra vez cuando quieras.' : prize.kind === 'streak' ? 'Si cierras ahora, puedes recibirlo más tarde, antes de que acabe el día.' : 'Si cierras ahora, el premio queda guardado y podrás canjearlo después.'}</p>}
    </Modal>
  );
}
