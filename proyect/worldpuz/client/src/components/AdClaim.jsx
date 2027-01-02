import React, { useCallback, useEffect, useState } from 'react';
import { get, post } from '../api';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import { Button, Coins, Modal, Tabs } from './UI';
import Icon, { LogoMark } from './Icons';

// Muros que se ven dentro de la web. Los demás se abren en otra pestaña (la CSP solo admite este).
const EMBED = /^https:\/\/oiii\.si\//;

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
  const { toast, setWallet } = useApp();
  const [ad, setAd] = useState(null);
  const [left, setLeft] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [own, setOwn] = useState(false); // en el muro no había nada: anuncio de la web
  const [canOwn, setCanOwn] = useState(false);
  const [network, setNetwork] = useState(0);
  const [pick, setPick] = useState(0); // cuál de los anuncios directos

  useEffect(() => { setOwn(false); }, [prize]);

  useEffect(() => {
    if (!prize) return undefined;
    setAd(null); setLeft(null); setError(null); setBusy(false); setCanOwn(false); setPick(0);
    if (!prize.needsAd) { setLeft(0); return undefined; }
    let stop = false;
    let timer;
    post('/rewards/ad', { kind: prize.kind, refId: prize.refId, own }).then(a => {
      if (stop) return;
      if (a.provider === 'wall') {
        setAd(a);
        if (a.ready) setLeft(0);
        else if (a.ownInMs !== null) timer = setTimeout(() => setCanOwn(true), a.ownInMs);
        return;
      }
      const end = Date.now() + a.seconds * 1000;
      const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
      setAd(a);
      tick();
      timer = setInterval(tick, 250);
    }).catch(e => { if (!stop) setError(e.message); });
    return () => { stop = true; clearInterval(timer); };
  }, [prize, attempt, own]);

  // Al confirmarse la tarea, o al volver a esta pestaña, se mira si el premio ya está listo.
  const waiting = !!ad?.url && left !== 0;
  useChanges(['me'], () => {
    if (!waiting) return;
    post('/rewards/ad', { kind: prize.kind, refId: prize.refId, check: true }).then(a => { if (a.ready) setLeft(0); }).catch(() => {});
  });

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
      if (e.code === 'AD_REQUIRED') setAttempt(a => a + 1); // la tarea se gastó en otro premio
    }
  };

  const ready = left === 0;
  const wall = ad?.provider === 'wall';
  const walls = ad?.walls || [];
  // Con anuncio directo se abre ese; al pasar el último, la lista completa de la red.
  const ads = ad?.ads || [];
  const direct = ads[pick];
  const url = direct?.url || walls[network]?.url || ad?.url;
  const embed = wall && !ready && EMBED.test(url) && direct?.inside !== false;
  return (
    <Modal open title={!prize.needsAd ? 'Canjear premio' : wall ? direct || ready ? 'Mira el anuncio para canjear' : 'Completa un anuncio o una tarea' : 'Mira el anuncio para canjear'} wide={embed} onClose={onClose}>
      {prize.needsAd && wall && (
        <div className="ad-wall">
          {ready
            ? <p role="status"><b>Tarea confirmada.</b> Ya puedes canjear tu premio.</p>
            : (
              <>
                {!direct && walls.length > 1 && <Tabs tabs={walls.map((w, key) => ({ key, label: w.name }))} active={network} onChange={setNetwork} />}
                {embed ? (
                  <>
                    <p>{direct ? `Espera a que termine${direct.seconds ? ` (${direct.seconds} segundos)` : ''} y resuelve la comprobación.` : 'Completa un anuncio o una tarea aquí mismo para canjear tu premio.'}</p>
                    <iframe key={url} className="ad-frame" src={url} title="Anuncios y tareas" allow="autoplay; fullscreen" />
                    <a className="muted small center" href={url} target="_blank" rel="noopener">¿No carga? Ábrelo en otra pestaña</a>
                  </>
                ) : (
                  <>
                    <p>{direct ? 'Este anuncio se abre en otra pestaña. Míralo hasta el final y vuelve aquí.' : 'Se abre en otra pestaña. Completa un video o una tarea y vuelve aquí para canjear tu premio.'}</p>
                    <a className="btn btn-primary btn-block" href={url} target="_blank" rel="noopener"><Icon name="play" size={18} /> {direct ? 'Ver anuncio' : 'Ver anuncios y tareas'}</a>
                  </>
                )}
                {direct && <Button className="btn-block" variant="soft" onClick={() => setPick(i => i + 1)}>{pick < ads.length - 1 ? 'Ver otro anuncio' : 'Ver todos los anuncios'}</Button>}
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
        : (!wall || ready) && <Button className="btn-block" variant="primary" disabled={!ready || busy} onClick={claim}>{busy ? 'Canjeando…' : ready ? 'Canjear' : 'Espera a que termine'}</Button>}
      {prize.needsAd && <p className="muted center small">{prize.kind === 'task' ? 'Si cierras ahora, puedes empezar la tarea otra vez cuando quieras.' : prize.kind === 'streak' ? 'Si cierras ahora, puedes recibirlo más tarde, antes de que acabe el día.' : 'Si cierras ahora, el premio queda guardado y podrás canjearlo después.'}</p>}
    </Modal>
  );
}
