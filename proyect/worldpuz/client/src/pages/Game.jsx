import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { get, post } from '../api';
import { assetUrl } from '../asset';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import AdClaim from '../components/AdClaim';
import PoolLeft from '../components/PoolLeft';
import { Button, Coins, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { clock, cpz } from '../format';
import { CELL, GRID, PAD, loadImage, nearestSlot, piecePath, slotCol, slotName, slotRow } from '../game/puzzle';

const SIZE = GRID * CELL;
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// Partida del día o, con `event`, del evento en marcha: ahí los puzzles no se acaban y suman puestos.
export default function Game({ event = false }) {
  const base = event ? '/events' : '/game';
  const nav = useNavigate();
  const { toast, refreshMe, loadEvent, event: current } = useApp();
  const pool = event ? current?.pool : null;
  const [data, setData] = useState(null);
  const [puzzle, setPuzzle] = useState(null);
  const [error, setError] = useState(null);
  const [session, setSession] = useState(null);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState(null);
  const [prize, setPrize] = useState(null);

  const load = useCallback((quiet) => {
    setError(null);
    return get(event ? '/events/play' : '/game/today').then(d => { setData(d); setPuzzle(d.puzzle); return d; }).catch(e => {
      if (e.code === 'EVENT_OVER') { toast(e.message, 'err'); loadEvent(); nav('/play', { replace: true }); return; }
      if (quiet !== true) setError(e.message);
    });
  }, [event, loadEvent, nav, toast]);
  useEffect(() => { load(); }, [load]);
  // Solo en la portada: una partida empezada no se toca.
  useChanges(['me', 'day', 'puzzles', 'settings'], () => { if (!session && !starting) load(true); });

  const start = async (p) => {
    setStarting(true);
    try {
      await loadImage(assetUrl(p.image)); // el tiempo no corre mientras carga la imagen
      const { session: s } = await post(`${base}/start`);
      setResult(null);
      setSession({ ...s, endsAt: Date.now() + s.timeSeconds * 1000 });
    } catch (e) {
      toast(e.message, 'err');
      load();
    }
    setStarting(false);
  };

  const finish = useCallback(async (placements) => {
    const body = { sessionId: session.sessionId, token: session.token, timedOut: !placements, placements };
    for (let i = 0; ; i++) {
      try {
        const out = await post(`${base}/finish`, body);
        setResult(out.timedOut ? { lost: true } : out.result);
        if (!out.timedOut && !event) setData(d => ({ ...d, remaining: out.result.remaining }));
        if (!event) refreshMe();
        return;
      } catch (e) {
        if (e.network && i < 3) { await wait(1500); continue; }
        // Si se perdió la respuesta, el servidor ya la registró y el premio está en la lista.
        if (e.code === 'SESSION_CLOSED' && i > 0) { toast(event ? 'Puzzle registrado en el evento.' : 'Partida registrada. Revisa tus premios.'); nav('/play'); return; }
        setResult({ lost: true, message: e.message, over: e.code === 'EVENT_OVER' });
        return;
      }
    }
  }, [session, refreshMe, toast, nav, base, event]);

  const again = async () => {
    setStarting(true);
    const next = await load();
    if (event) { // en el evento se encadenan sin pasar por la portada
      if (next?.puzzle) return start(next.puzzle);
    } else { setSession(null); setResult(null); }
    setStarting(false);
  };

  if (error) return <Empty icon="info" title="No se pudo abrir el puzzle" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader label="Preparando el puzzle…" />;
  if (!puzzle && !session) return <Navigate to="/play" replace />; // sin puzzles por hoy

  if (!session) {
    return (
      <div className="card prestart">
        <img src={assetUrl(puzzle.image)} alt={`Imagen completa de ${puzzle.name}`} width="400" height="400" />
        <h1>{puzzle.name}</h1>
        {pool && <PoolLeft pool={pool} />}
        <p className="muted">Fíjate bien en la imagen. Tendrás {data.timeSeconds} segundos para colocar las {data.piecesToDrag} piezas que faltan.</p>
        {event
          ? <p>{pool ? `Este puzzle vale ${cpz(pool.reward)} CPZ, que recibes al terminar el evento. No gasta los de hoy.` : 'Cada puzzle suma para tu puesto. Los del evento no pagan CPZ por separado ni gastan los de hoy.'}</p>
          : <p className="claim-line">Premio <Coins value={data.reward + data.bonus} plus size={22} /></p>}
        <Button className="btn-lg btn-block" disabled={starting} onClick={() => start(puzzle)}>{starting ? 'Preparando…' : 'Empezar'}</Button>
        <Link className="btn btn-ghost btn-block" to="/play">Volver</Link>
      </div>
    );
  }

  return (
    <>
      {pool && current.status === 'active' && <PoolLeft pool={pool} />}
      <Board key={session.sessionId} session={session} done={!!result} onFinish={finish} />
      {result && (
        <div className="card result" role="status">
          {result.lost ? (
            <>
              <h2>{result.message ? 'La partida no se registró' : 'Se acabó el tiempo'}</h2>
              <p className="muted">{result.message || (event ? 'Este puzzle no suma. Puedes volver a intentarlo.' : 'Esta partida no gasta tus puzzles de hoy. Puedes volver a intentarlo.')}</p>
              {!result.over && <Button className="btn-block" disabled={starting} onClick={() => start(puzzle)}>Intentar de nuevo</Button>}
            </>
          ) : event ? (
            <>
              <h2>Puzzle completado</h2>
              <p className="claim-line">{result.solved} {result.solved === 1 ? 'puzzle' : 'puzzles'}{pool ? <>, <Coins value={result.solved * pool.reward} size={24} /></> : result.position ? `, puesto ${result.position}` : ''}</p>
              {result.poolLeft === 0 && <p className="muted">Era el último del pool. Tus CPZ ya están en tu saldo.</p>}
              {result.poolLeft !== 0 && <Button className="btn-block" disabled={starting} onClick={again}>{starting ? 'Preparando…' : 'Siguiente puzzle'}</Button>}
            </>
          ) : (
            <>
              <h2>Puzzle completado</h2>
              <p className="claim-line">{result.claimed || !result.needsAd ? 'Añadido a tu saldo' : 'Tu premio'} <Coins value={result.total} plus size={24} /></p>
              {result.needsAd && !result.claimed && (
                <Button className="btn-block" onClick={() => setPrize({ kind: 'puzzle', refId: result.resultId, coins: result.total, needsAd: true })}>
                  <Icon name="play" size={18} /> Ver anuncio y canjear
                </Button>
              )}
              {data.remaining > 0 && <Button className="btn-block" disabled={starting} variant={result.needsAd && !result.claimed ? 'soft' : 'primary'} onClick={again}>Otro puzzle ({data.remaining} hoy)</Button>}
            </>
          )}
          <Link className="btn btn-ghost btn-block" to="/play">{event ? 'Ver la clasificación' : data.remaining > 0 ? 'Volver a los puzzles' : 'Ver los puzzles de hoy'}</Link>
        </div>
      )}
      <AdClaim prize={prize} onClose={() => setPrize(null)} onDone={() => { setPrize(null); setResult(r => ({ ...r, claimed: true })); }} />
    </>
  );
}

function Piece({ slot, image, id }) {
  const x = slotCol(slot) * CELL, y = slotRow(slot) * CELL;
  const d = piecePath(slot);
  return (
    <svg className="piece-art" viewBox={`${x - PAD} ${y - PAD} ${CELL + PAD * 2} ${CELL + PAD * 2}`} aria-hidden="true">
      <defs><clipPath id={id}><path d={d} /></clipPath></defs>
      <image href={image} width={SIZE} height={SIZE} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
      <path d={d} fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.600" />
    </svg>
  );
}

// Tablero y bandeja. Una pieza se coloca arrastrándola o tocándola y tocando
// después su hueco (también con el teclado).
export function Board({ session, done, onFinish }) {
  const image = assetUrl(session.image);
  const { preSlots, trayOrder } = session;
  const [placed, setPlaced] = useState([]);
  const [picked, setPicked] = useState(null);
  const [drag, setDrag] = useState(null);     // { slot, x, y, w, hot }
  const [wrong, setWrong] = useState(null);
  const [left, setLeft] = useState(() => Math.max(0, Math.min(session.timeSeconds, Math.ceil((session.endsAt - Date.now()) / 1000))));
  const boardRef = useRef(null);
  const grab = useRef(null);
  const justDragged = useRef(false);
  const sent = useRef(false);

  const send = useCallback((placements) => {
    if (sent.current) return;
    sent.current = true;
    onFinish(placements);
  }, [onFinish]);

  useEffect(() => {
    if (done) return undefined;
    const t = setInterval(() => {
      if (sent.current) return;
      const s = Math.max(0, Math.ceil((session.endsAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { setDrag(null); grab.current = null; send(null); }
    }, 250);
    return () => clearInterval(t);
  }, [session, done, send]);

  const drop = (piece, target) => {
    if (target === null || placed.includes(target) || preSlots.includes(target)) return;
    if (piece !== target) {
      setWrong(piece);
      setTimeout(() => setWrong(null), 450);
      return;
    }
    const next = [...placed, piece];
    setPlaced(next);
    setPicked(null);
    navigator.vibrate?.(15);
    if (next.length === trayOrder.length) setTimeout(() => send(trayOrder), 500);
  };

  const active = !done && left > 0 && placed.length < trayOrder.length;

  const down = (e, slot) => {
    if (!active || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    grab.current = { slot, sx: e.clientX, sy: e.clientY, fx: (e.clientX - r.left) / r.width - .5, fy: (e.clientY - r.top) / r.height - .5, moved: false };
    justDragged.current = false;
  };
  const move = (e) => {
    const g = grab.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 7) return;
    g.moved = true;
    const rect = boardRef.current.getBoundingClientRect();
    const w = rect.width / GRID * (1 + PAD * 2 / CELL); // tamaño real dentro del tablero
    // Con el dedo, la pieza sube un poco para que no quede tapada.
    const lift = e.pointerType === 'touch' ? w * .28 : 0;
    const x = e.clientX - g.fx * w, y = e.clientY - g.fy * w - lift;
    g.over = nearestSlot(rect, x, y);
    setPicked(null);
    setDrag({ slot: g.slot, x, y, w, hot: g.over });
  };
  const up = () => {
    const g = grab.current;
    grab.current = null;
    if (!g?.moved) return;
    justDragged.current = true;
    setDrag(null);
    drop(g.slot, g.over);
  };
  const cancel = () => { grab.current = null; setDrag(null); };
  const tap = (slot) => {
    if (justDragged.current) { justDragged.current = false; return; }
    if (active) setPicked(p => (p === slot ? null : slot));
  };

  const shown = [...preSlots, ...placed];
  const shownPath = shown.map(s => piecePath(s)).join('');
  const holes = trayOrder.filter(s => !placed.includes(s));
  const clip = `b${session.sessionId}`;

  return (
    <div className="game">
      <div className={`timer ${left <= 10 && !done ? 'danger' : ''}`}>
        <span role="timer"><Icon name="timer" size={18} /> {clock(left)}</span>
        <div className="timer-bar"><i style={{ transform: `scaleX(${left / session.timeSeconds})` }} /></div>
        <span>{placed.length} de {trayOrder.length}</span>
      </div>

      <div className={`board ${placed.length === trayOrder.length ? 'complete' : ''}`} ref={boardRef}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <defs><clipPath id={clip}><path d={shownPath} /></clipPath></defs>
          <image className="ghost" href={image} width={SIZE} height={SIZE} preserveAspectRatio="xMidYMid slice" />
          <image href={image} width={SIZE} height={SIZE} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
          <path className="cuts" d={shownPath} />
          {holes.map(s => <path key={s} d={piecePath(s)} className={`hole ${drag?.hot === s ? 'hot' : ''} ${picked !== null ? 'open' : ''}`} />)}
          {placed.map(s => <path key={s} d={piecePath(s)} className="fresh" />)}
        </svg>
        {holes.map(s => (
          <button type="button" key={s} className="slot" tabIndex={picked === null ? -1 : 0} aria-label={`Colocar en ${slotName(s)}`}
            style={{ left: `${slotCol(s) * 100 / GRID}%`, top: `${slotRow(s) * 100 / GRID}%` }}
            onClick={() => picked !== null && drop(picked, s)} />
        ))}
      </div>

      {!done && (
        <>
          <div className="tray" aria-label="Piezas por colocar">
            {trayOrder.map((s, i) => (
              <button type="button" key={s} disabled={placed.includes(s)} aria-label={`Pieza ${i + 1}`} aria-pressed={picked === s}
                className={`tray-piece ${placed.includes(s) || drag?.slot === s ? 'gone' : ''} ${picked === s ? 'picked' : ''} ${wrong === s ? 'shake' : ''}`}
                onPointerDown={e => down(e, s)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onClick={() => tap(s)}>
                <Piece slot={s} image={image} id={`${clip}t${s}`} />
              </button>
            ))}
          </div>
          <p className="muted center small" aria-live="polite">
            {wrong !== null ? 'Esa pieza no va ahí. Prueba en otro hueco.' : picked !== null ? 'Ahora toca el hueco donde encaja.' : 'Arrastra cada pieza a su hueco, o tócala y después toca el hueco.'}
          </p>
        </>
      )}

      {drag && (
        <div className="drag" style={{ width: drag.w, transform: `translate(${drag.x - drag.w / 2}px, ${drag.y - drag.w / 2}px)` }}>
          <Piece slot={drag.slot} image={image} id={`${clip}d`} />
        </div>
      )}
    </div>
  );
}
