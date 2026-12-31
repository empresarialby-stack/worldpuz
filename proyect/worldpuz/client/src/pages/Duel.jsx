import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { get, post } from '../api';
import { assetUrl } from '../asset';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import { Avatar, Button, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { battleTime } from '../format';
import { loadImage } from '../game/puzzle';
import { Board } from './Game';

const wait = (ms) => new Promise(r => setTimeout(r, ms));
const puzzles = (n) => `${n} ${n === 1 ? 'puzzle' : 'puzzles'}`;

// Batalla 1 contra 1: buscar rival, cuenta de salida, puzzles seguidos hasta que acaba el tiempo y resultado.
export default function Duel() {
  const { event, toast } = useApp();
  const [view, setView] = useState(null);      // { state, duel } del servidor
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const duelId = useRef(null);
  const stage = useRef(null);
  const playing = useRef(false);

  const apply = useCallback((v) => {
    if (v.duel) {
      duelId.current = v.duel.id;
      v = { ...v, duel: { ...v.duel, startsAt: Date.now() + v.duel.startsInMs, endsAt: Date.now() + v.duel.endsInMs } };
    }
    stage.current = v.state;
    if (v.state !== 'battle') { setSession(null); playing.current = false; }
    setView(v);
  }, []);
  const load = useCallback(() => get(`/events/duel${duelId.current ? `?id=${duelId.current}` : ''}`).then(apply)
    .catch(e => { if (!stage.current) { toast(e.message, 'err'); apply({ state: 'idle' }); } }), [apply, toast]);
  useEffect(() => { load(); }, [load]);
  useChanges(['duel'], load);

  const state = view?.state;
  // Buscando, estas preguntas son también la señal de que sigo en la página.
  useEffect(() => {
    if (!['searching', 'battle'].includes(state)) return undefined;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [state, load]);
  useEffect(() => () => { if (stage.current === 'searching') post('/events/duel/cancel').catch(() => {}); }, []);
  useEffect(() => {
    if (state !== 'battle') return undefined;
    const t = setInterval(() => tick(n => n + 1), 250);
    return () => clearInterval(t);
  }, [state]);

  const duel = view?.duel;
  const open = useCallback(async (s) => {
    await loadImage(assetUrl(s.image)).catch(() => {});
    if (stage.current === 'battle') setSession({ ...s, endsAt: duel.endsAt, timeSeconds: duel.seconds });
  }, [duel]);

  // Al llegar la cuenta a cero (o al recargar a mitad) se pide el puzzle que toca.
  const startPlaying = useCallback(async () => {
    if (playing.current) return;
    playing.current = true;
    for (let i = 0; i < 6 && stage.current === 'battle'; i++) {
      try { const out = await post('/events/duel/play'); await open(out.session); return; }
      catch (e) { if (e.code === 'DUEL_OVER') return load(); await wait(e.code === 'DUEL_WAIT' ? 300 : 1200); }
    }
    playing.current = false;
  }, [open, load]);
  const started = duel && state === 'battle' && Date.now() >= duel.startsAt;
  useEffect(() => { if (started) startPlaying(); }, [started, startPlaying]);

  const finish = async (placements) => {
    if (!placements) { load(); return; } // se acabó el tiempo
    for (let i = 0; i < 4; i++) {
      try {
        const out = await post('/events/duel/finish', { sessionId: session.sessionId, token: session.token, placements });
        setView(v => (v.duel ? { ...v, duel: { ...v.duel, me: { ...v.duel.me, solved: out.solved } } } : v));
        if (out.session) await open(out.session); else setSession(null);
        return;
      } catch (e) {
        if (e.network) { await wait(1000); continue; }
        setSession(null);
        playing.current = false;
        if (!['DUEL_OVER', 'SESSION_CLOSED'].includes(e.code)) toast(e.message, 'err');
        if (e.code !== 'DUEL_OVER') await startPlaying();
        load();
        return;
      }
    }
    playing.current = false;
    startPlaying();
  };

  const search = async () => {
    setBusy(true);
    duelId.current = null;
    try { apply(await post('/events/duel/search')); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  const cancel = () => { apply({ state: 'idle' }); post('/events/duel/cancel').catch(() => {}); };

  if (!view) return <Loader label="Abriendo las batallas…" />;
  const active = event?.kind === 'duel' && event.status === 'active';
  if (state === 'idle' && event && !active) return <Navigate to="/play" replace />;

  if (state === 'searching') {
    return (
      <section className="card duel-card" role="status">
        <span className="radar"><Icon name="users" size={34} /></span>
        <h1>Buscando rival…</h1>
        <p className="muted">Buscamos a otra persona que esté ahora mismo en el evento. No salgas de esta página.</p>
        <Button variant="ghost" className="btn-block" onClick={cancel}>Cancelar</Button>
      </section>
    );
  }

  if (state === 'battle') {
    const left = Math.ceil((duel.startsAt - Date.now()) / 1000);
    return (
      <>
        <Versus duel={duel} />
        {left > 0 ? (
          <section className="card duel-card"><p className="muted">La batalla empieza en</p><strong className="duel-count" role="timer">{left}</strong><p>Los dos tendrán los mismos puzzles durante {battleTime(duel.seconds)}. Resuelve más que tu rival.</p></section>
        ) : session ? <Board key={session.sessionId} session={session} done={false} onFinish={finish} /> : <Loader label={Date.now() < duel.endsAt ? 'Preparando el puzzle…' : 'Contando los puzzles…'} />}
      </>
    );
  }

  if (state === 'result') {
    const { me, rival, winner } = duel;
    const cancelled = duel.status === 'cancelled';
    return (
      <>
        <Versus duel={duel} />
        <section className="card duel-card result" role="status">
          <h1>{cancelled ? 'Batalla cancelada' : winner === 'me' ? '¡Ganaste la batalla!' : winner ? `Ganó ${rival.username}` : 'Nadie ganó'}</h1>
          <p className="muted">{cancelled ? 'El evento terminó antes que la batalla, así que no cuenta.'
            : !winner ? 'Ninguno de los dos resolvió puzzles.'
            : me.solved === rival.solved ? `Empataron a ${puzzles(me.solved)}. Gana quien llegó antes.` : `Resolviste ${puzzles(me.solved)} y tu rival ${rival.solved}.`}</p>
          {active && <Button className="btn-block" disabled={busy} onClick={search}>Buscar otra batalla</Button>}
          <Link className="btn btn-ghost btn-block" to="/play">Ver la clasificación</Link>
        </section>
      </>
    );
  }

  return (
    <section className="card duel-card">
      <span className="tile-icon"><Icon name="users" size={22} /></span>
      <h1>{state === 'none' ? 'No se encontró ningún jugador' : 'Batalla 1 contra 1'}</h1>
      <p className="muted">{state === 'none' ? 'Ahora mismo no hay nadie más buscando batalla. Vuelve a intentarlo en un momento.'
        : `Te buscamos un rival que esté ahora en la página. Durante ${battleTime(event?.battleSeconds || 60)}, gana quien resuelva más puzzles.`}</p>
      <Button className="btn-lg btn-block" disabled={busy} onClick={search}>{busy ? 'Buscando…' : state === 'none' ? 'Buscar otra vez' : 'Buscar rival'}</Button>
      <Link className="btn btn-ghost btn-block" to="/play">Volver</Link>
    </section>
  );
}

function Versus({ duel }) {
  const side = (p, label) => (
    <div className="versus-side">
      <Avatar name={p.username} photo={p.photo} size={48} />
      <div><b>{p.username}</b><small>{label}</small></div>
      <strong aria-label={puzzles(p.solved)}>{p.solved}</strong>
    </div>
  );
  return <section className="card versus" aria-label="Marcador">{side(duel.me, 'Tú')}<span className="vs">VS</span>{side(duel.rival, 'Rival')}</section>;
}
