import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import AdClaim, { PendingList, usePending } from '../components/AdClaim';
import Countdown from '../components/Countdown';
import { Button, Coins, Empty, Loader, PageHead } from '../components/UI';
import Icon from '../components/Icons';
import { cpz } from '../format';

export const TASK_ICON = { visit: 'globe', telegram: 'send', social: 'users', ad: 'play' };
const OPEN = { visit: 'Abrir la página', telegram: 'Abrir Telegram', social: 'Abrir el perfil' };

// Racha diaria y tareas que publica la administración.
export default function Tasks() {
  const { coin, config, setWallet, toast } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [prize, setPrize] = useState(null);
  const [pending, reloadPending] = usePending('spin'); // premios de ruleta ganados antes de cerrarla

  const load = useCallback((quiet) => {
    setError(null);
    return get('/tasks').then(d => {
      const now = Date.now();
      setData({
        streak: { ...d.streak, resetsAt: now + d.streak.resetsInMs },
        tasks: d.tasks.map(t => ({ ...t, readyAt: t.readyInMs === null ? null : now + t.readyInMs }))
      });
    }).catch(e => { if (quiet !== true) setError(e.message); });
  }, []);
  useEffect(() => { load(); }, [load]);
  useChanges(['me', 'day', 'tasks', 'settings'], load);
  const closePrize = useCallback(() => { setPrize(null); reloadPending(); load(true); }, [reloadPending, load]);

  // Devuelve si salió bien. Con saldo nuevo, lo enseña al momento.
  const run = async (fn) => {
    try {
      const out = await fn();
      if (out.wallet) setWallet(out.wallet);
      if (out.review) toast('Enviada. Te avisaremos cuando la revisemos');
      else if (out.wallet) toast(`+${cpz(out.coins)} ${coin.symbol} añadidos a tu saldo`);
      return out;
    } catch (e) {
      toast(e.message, 'err');
      return null;
    } finally { await load(true); }
  };
  const watch = async (task) => {
    const out = await run(() => post(`/tasks/${task.id}/start`));
    if (out) setPrize({ kind: 'task', refId: out.claimId, coins: out.coins, needsAd: true });
  };

  // Con anuncio se abre la ventana del premio; sin él se cobra al tocar.
  const claimStreak = async () => {
    const { refId, needsAd, rewards, day } = data.streak;
    if (needsAd) setPrize({ kind: 'streak', refId, coins: rewards[day - 1], needsAd });
    else await run(() => post('/rewards/claim', { kind: 'streak', refId }));
  };

  if (error) return <Empty icon="info" title="No se pudieron cargar las tareas" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;

  return (
    <>
      <PageHead title="Tareas">Entra cada día para no perder tu racha y completa tareas para ganar {coin.symbol}.</PageHead>
      {data.streak.enabled && <Streak streak={data.streak} onEnd={load} onClaim={claimStreak} />}
      <PendingList items={pending} onClaim={setPrize} />
      <section className="card">
        <h2>Tareas con premio</h2>
        {data.tasks.length === 0 ? <Empty icon="tasks" title="Todavía no hay tareas" hint="Cuando publiquemos una, aparecerá aquí." /> : (
          <ul className="rows tasks">{data.tasks.map(t => <Task key={t.id} task={t} run={run} onWatch={() => watch(t)} />)}</ul>
        )}
      </section>
      {config?.rouletteEnabled && (
        <Link to="/roulette" className="card linkcard"><Icon name="wheel" size={22} /><span className="grow"><b>Ruleta</b></span><Icon name="chevron" size={18} /></Link>
      )}
      <AdClaim prize={prize} onClose={closePrize} onDone={closePrize} />
    </>
  );
}

function Streak({ streak, onClaim, onEnd }) {
  const [busy, setBusy] = useState(false);
  const { day, claimed, rewards } = streak;
  const next = rewards[claimed ? day % rewards.length : day - 1];
  const claim = async () => { setBusy(true); await onClaim(); setBusy(false); };
  return (
    <section className="card streak">
      <h2>Racha diaria</h2>
      <p className="muted small">Recibe tu premio cada día durante una semana. Si te saltas un día, vuelve a empezar en el día 1.</p>
      <ol className="streak-days">
        {rewards.map((coins, i) => {
          const n = i + 1;
          const done = n < day || (n === day && claimed);
          const now = n === day && !claimed;
          return (
            <li key={n} className={done ? 'done' : now ? 'now' : ''} aria-label={`Día ${n}: ${cpz(coins)} CPZ${done ? ', recibido' : now ? ', hoy' : ''}`}>
              <small>Día {n}</small>
              {done ? <Icon name="check" size={20} /> : <b>+{cpz(coins)}</b>}
            </li>
          );
        })}
      </ol>
      {claimed ? (
        <div className="streak-next"><p>Premio de hoy recibido. El siguiente, <Coins value={next} plus />, en</p><Countdown to={streak.resetsAt} onEnd={onEnd} /></div>
      ) : <Button className="btn-lg btn-block" disabled={busy} onClick={claim}>{busy ? 'Recibiendo…' : <>{streak.needsAd ? 'Ver anuncio y recibir' : 'Recibir'} <Coins value={next} plus size={20} /></>}</Button>}
    </section>
  );
}

function Task({ task, run, onWatch }) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const left = useSeconds(task.status === 'started' ? task.readyAt : null);
  const act = (fn) => async () => { setBusy(true); await fn(); setBusy(false); };
  const start = act(() => run(() => post(`/tasks/${task.id}/start`)));
  const finish = act(() => run(() => post(`/tasks/${task.id}/finish`, { answer })));
  const started = task.status === 'started';
  return (
    <li>
      <span className="tile-icon"><Icon name={TASK_ICON[task.kind]} size={20} /></span>
      <div className="grow">
        <b>{task.title}</b>
        {task.description && <small>{task.description}</small>}
        {task.daily && <small>{task.max > 1 ? `${task.used} de ${task.max} hoy` : 'Una vez al día'}</small>}
        {task.rejected && task.status === 'todo' && <small className="error-text">No aprobada: {task.rejected}. Puedes repetirla.</small>}
      </div>
      <Coins value={task.coins} plus />
      <div className="task-do">
        {task.status === 'done' && <span className="badge ok">{task.daily ? 'Hecha por hoy' : 'Hecha'}</span>}
        {task.status === 'review' && <span className="badge st-pending">En revisión</span>}
        {task.status === 'todo' && task.kind === 'ad' && <Button className="btn-sm" disabled={busy} onClick={act(onWatch)}><Icon name="play" size={15} /> Ver anuncio</Button>}
        {task.status === 'todo' && task.kind !== 'ad' && <a className="btn btn-primary btn-sm" href={task.url} target="_blank" rel="noopener noreferrer" onClick={start}>{OPEN[task.kind]}</a>}
        {started && (
          <>
            {task.review && <input className="input" maxLength={80} placeholder="Tu usuario en esa red" aria-label={`Tu usuario para ${task.title}`} value={answer} onChange={e => setAnswer(e.target.value)} />}
            <Button className="btn-sm" disabled={busy || left > 0 || (task.review && answer.trim().length < 2)} onClick={finish}>
              {left > 0 ? `Espera ${left} s` : task.review ? 'Enviar a revisión' : 'Ya la hice'}
            </Button>
            <a className="btn btn-soft btn-sm" href={task.url} target="_blank" rel="noopener noreferrer">Abrir otra vez</a>
          </>
        )}
      </div>
    </li>
  );
}

// Segundos que faltan hasta ese momento.
function useSeconds(to) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!to) return undefined;
    setNow(Date.now());
    const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= to) clearInterval(t); }, 250);
    return () => clearInterval(t);
  }, [to]);
  return to ? Math.max(0, Math.ceil((to - now) / 1000)) : 0;
}
