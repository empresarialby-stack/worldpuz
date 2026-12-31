import React, { useCallback, useEffect, useState } from 'react';
import { get, post } from '../api';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import { Button, Coins, Modal } from './UI';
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

// Canje de un premio: anuncio (si hace falta) y abono. El tiempo lo controla el servidor.
export default function AdClaim({ prize, onClose, onDone }) {
  const { toast, setWallet } = useApp();
  const [ad, setAd] = useState(null);
  const [left, setLeft] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!prize) return undefined;
    setAd(null); setLeft(null); setError(null); setBusy(false);
    if (!prize.needsAd) { setLeft(0); return undefined; }
    let stop = false;
    let timer;
    post('/rewards/ad', { kind: prize.kind, refId: prize.refId }).then(a => {
      if (stop) return;
      const end = Date.now() + a.seconds * 1000;
      const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
      setAd(a);
      tick();
      timer = setInterval(tick, 250);
    }).catch(e => { if (!stop) setError(e.message); });
    return () => { stop = true; clearInterval(timer); };
  }, [prize, attempt]);

  if (!prize) return null;

  const claim = async () => {
    setBusy(true);
    try {
      const out = await post('/rewards/claim', { kind: prize.kind, refId: prize.refId, adId: ad?.adId, token: ad?.token });
      setWallet(out.wallet);
      toast('Premio añadido a tu saldo');
      onDone();
    } catch (e) {
      setBusy(false);
      setError(e.message);
      if (e.code === 'NOT_PENDING') onDone();
    }
  };

  const ready = left === 0;
  return (
    <Modal open title={prize.needsAd ? 'Mira el anuncio para canjear' : 'Canjear premio'} onClose={onClose}>
      {prize.needsAd && (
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
      {error && !ready
        ? <Button className="btn-block" variant="primary" onClick={() => setAttempt(a => a + 1)}>Volver a intentarlo</Button>
        : <Button className="btn-block" variant="primary" disabled={!ready || busy} onClick={claim}>{busy ? 'Canjeando…' : ready ? 'Canjear' : 'Espera a que termine'}</Button>}
      {prize.needsAd && <p className="muted center small">Si cierras ahora, el premio queda guardado y podrás canjearlo después.</p>}
    </Modal>
  );
}
