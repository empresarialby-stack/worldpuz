import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { get } from '../api';
import { Button, Card, Empty, Field, Loader, Modal } from '../components/UI';
import Icon from '../components/Icons';
import { battleTime, cpz, dateTime, duration, usdt } from '../format';

const STATUS = { draft: 'Borrador', scheduled: 'Programado', active: 'En marcha', finished: 'Terminado', cancelled: 'Cancelado' };
const BADGE = { scheduled: 'st-pending', active: 'ok', cancelled: 'st-rejected' };
const PRIZES = [100, 75, 50, 40, 30, 25, 20, 15, 10, 5];
const DUEL_PRIZES = [100, 50, 25];
const KIND = { race: 'Competición', pool: 'Pool', duel: 'Batallas 1 vs 1' };
const NEW = { kind: 'race', poolSize: 500, name: '', description: '', hours: 24, minutes: 0, prizes: PRIZES, duelPrizes: DUEL_PRIZES, battleMinutes: 2 };
const BATTLE_MINUTES = [1, 2, 3, 5];
const POOL_REWARD = 1; // CPZ por puzzle, igual que en el servidor
const prizeKey = (f) => (f.kind === 'duel' ? 'duelPrizes' : 'prizes');
const puzzles = (n) => `${cpz(n)} ${Number(n) === 1 ? 'puzzle' : 'puzzles'}`;
const sum = (list) => list.reduce((a, b) => a + Number(b || 0), 0);
const toForm = (e) => ({ ...e, poolSize: e.poolSize || NEW.poolSize, prizes: e.kind === 'race' ? e.prizes : PRIZES, duelPrizes: e.kind === 'duel' ? e.prizes : DUEL_PRIZES, battleMinutes: e.battleSeconds ? e.battleSeconds / 60 : NEW.battleMinutes, hours: Math.floor(e.durationMinutes / 60), minutes: e.durationMinutes % 60 });
// Valor para <input type="datetime-local">, en la hora de quien usa el panel.
const localInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// Eventos de puzzles: premios de los 10 puestos, duración y cuándo empiezan y terminan.
export default function Events() {
  const { toast } = useAdmin();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);
  const [launch, setLaunch] = useState(null); // { event, when: 'now' | 'later', at }
  const [stop, setStop] = useState(null);
  const [board, setBoard] = useState(null);   // clasificación abierta
  const [value, setValue] = useState(0);      // USDT por CPZ
  const [busy, setBusy] = useState(false);

  const load = () => adminApi('/events').then(d => { setList(d); setError(null); }).catch(e => setError(e.message));
  const open = (id) => adminApi(`/events/${id}`).then(setBoard).catch(e => toast(e.message, 'err'));
  useEffect(() => { load(); get('/config').then(c => setValue(c.coin.value)).catch(() => {}); }, []);
  useLive(['settings'], () => get('/config').then(c => setValue(c.coin.value)).catch(() => {}));
  useLive(['events'], () => { load(); if (board) open(board.event.id); });

  const run = async (path, opts, message) => {
    setBusy(true);
    try { await adminApi(path, opts); toast(message); setForm(null); setLaunch(null); setStop(null); await load(); }
    catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  const post = (path, body, message) => run(path, { method: 'POST', body }, message);
  const save = (e) => {
    e.preventDefault();
    const body = { kind: form.kind, poolSize: Number(form.poolSize), name: form.name, description: form.description, durationMinutes: Number(form.hours) * 60 + Number(form.minutes), battleSeconds: Math.round(Number(form.battleMinutes) * 60), prizes: form[prizeKey(form)].map(Number) };
    run(form.id ? `/events/${form.id}` : '/events', { method: form.id ? 'PUT' : 'POST', body }, form.id ? 'Evento guardado' : 'Evento creado. Actívalo cuando quieras');
  };
  const activate = (e) => {
    e.preventDefault();
    const later = launch.when === 'later';
    post(`/events/${launch.event.id}/activate`, later ? { startsAt: new Date(launch.at).toISOString() } : {}, later ? 'Evento programado' : 'Evento en marcha');
  };

  if (error && !list) return <Empty icon="info" title="No se pudieron cargar los eventos" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!list) return <Loader />;
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const setPrize = (i) => (e) => setForm(f => ({ ...f, [prizeKey(f)]: f[prizeKey(f)].map((p, j) => (j === i ? e.target.value : p)) }));
  const coins = (n) => `${cpz(n)} CPZ${value ? ` (${usdt(n * value)} USDT)` : ''}`;
  const total = (prizes) => coins(sum(prizes));

  return (
    <>
      <div className="page-head">
        <h2>Eventos</h2>
        <p>Hay tres tipos. En una competición ganan CPZ los 10 que más puzzles resuelvan. En un pool pones una cantidad de puzzles para todos y cada uno resuelto paga {POOL_REWARD} CPZ al terminar. En las batallas 1 vs 1 el servidor empareja a dos personas conectadas, y cobran las 3 que más batallas ganen. Ahí eliges por separado cuánto dura el evento y cuánto dura cada batalla.</p>
      </div>
      <div className="filters"><Button onClick={() => setForm(NEW)}><Icon name="plus" size={16} /> Crear evento</Button><Button variant="soft" onClick={() => setForm({ ...NEW, kind: 'duel' })}><Icon name="users" size={16} /> Crear batallas 1 vs 1</Button></div>

      {list.length === 0 && <Card><Empty icon="trophy" title="Todavía no hay eventos" hint="Crea uno, elige los premios y actívalo ahora o a la hora que quieras." /></Card>}
      {list.map(e => (
        <Card key={e.id}>
          <div className="switch-row">
            <span className="grow">
              <h3>{e.name} <span className="badge">{KIND[e.kind]}</span> <span className={`badge ${BADGE[e.status] || ''}`}>{STATUS[e.status]}</span></h3>
              <p className="muted">
                {e.status === 'draft' && `${e.kind === 'duel' ? 'El evento dura' : 'Dura'} ${duration(e.durationMinutes)}`}
                {e.status === 'scheduled' && `Empieza el ${dateTime(e.startsAt)} y dura ${duration(e.durationMinutes)}`}
                {e.status === 'active' && `Termina el ${dateTime(e.endsAt)}`}
                {e.status === 'finished' && `Terminó el ${dateTime(e.endsAt)}`}
                {e.status === 'cancelled' && `Cancelado sin premios el ${dateTime(e.endsAt)}`}
              </p>
              <p className="muted">{e.kind === 'pool' ? `Pool de ${puzzles(e.poolSize)}: hasta ${coins(e.poolSize * POOL_REWARD)}` : `${e.kind === 'duel' ? `Cada batalla dura ${battleTime(e.battleSeconds)}. ` : ''}Premios: ${total(e.prizes)}`}{e.startsAt && e.status !== 'scheduled' ? `. ${e.kind === 'duel' ? `${e.battles} ${e.battles === 1 ? 'batalla' : 'batallas'}, ` : ''}${e.players} ${e.players === 1 ? 'jugador' : 'jugadores'}, ${e.solved} ${e.solved === 1 ? 'puzzle resuelto' : 'puzzles resueltos'}` : ''}</p>
            </span>
            <div className="actions-row">
              {['draft', 'scheduled'].includes(e.status) && <Button onClick={() => setLaunch({ event: e, when: e.startsAt ? 'later' : 'now', at: localInput(e.startsAt ? Date.parse(e.startsAt) : Date.now() + 3600000) })}><Icon name="play" size={14} /> {e.startsAt ? 'Cambiar inicio' : 'Activar'}</Button>}
              {e.status === 'active' && <Button variant="danger" onClick={() => setStop(e)}><Icon name="close" size={14} /> Desactivar</Button>}
              {e.status === 'scheduled' && <Button variant="danger" disabled={busy} onClick={() => post(`/events/${e.id}/deactivate`, {}, 'El evento vuelve a borrador')}>Desactivar</Button>}
              {!['draft', 'scheduled'].includes(e.status) && <Button variant="soft" onClick={() => open(e.id)}><Icon name="trophy" size={14} /> Clasificación</Button>}
              {['draft', 'scheduled', 'active'].includes(e.status)
                ? <Button variant="soft" onClick={() => setForm(toForm(e))}><Icon name="edit" size={14} /> Editar</Button>
                : <Button variant="soft" onClick={() => setForm({ ...toForm(e), id: undefined, status: undefined })}><Icon name="copy" size={14} /> Repetir</Button>}
              {e.status === 'draft' && <Button variant="danger" disabled={busy} onClick={() => window.confirm(`¿Borrar el evento "${e.name}"?`) && run(`/events/${e.id}`, { method: 'DELETE' }, 'Evento borrado')}><Icon name="trash" size={14} /> Borrar</Button>}
            </div>
          </div>
        </Card>
      ))}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Editar evento' : 'Nuevo evento'}>
        {form && (
          <form onSubmit={save}>
            <Field label="Tipo de evento" hint={form.kind === 'pool' ? `Cada puzzle resuelto paga ${POOL_REWARD} CPZ al terminar. Acaba cuando se resuelven todos o cuando se cumple el tiempo` : form.kind === 'duel' ? 'Dos personas conectadas se enfrentan. Premio para las 3 que más batallas ganen; en un empate, quien más puzzles resolvió' : 'Puzzles sin límite, con premio para los 10 primeros puestos'}>
              <select className="input" value={form.kind} onChange={set('kind')} disabled={form.status === 'active'}><option value="race">Competición</option><option value="pool">Pool de puzzles</option><option value="duel">Batallas 1 vs 1</option></select>
            </Field>
            {form.kind === 'duel' && (
              <div className="battle-time">
                <Field label="Cuánto dura cada batalla (minutos)" hint={`Es el tiempo que tienen los dos jugadores en cada batalla, no lo que dura el evento.${form.status === 'active' ? ' El cambio vale desde la próxima batalla.' : ''}`}><input className="input" type="number" min="0.5" max="60" step="0.5" value={form.battleMinutes} onChange={set('battleMinutes')} required /></Field>
                <div className="actions-row">
                  {BATTLE_MINUTES.map(m => <Button key={m} type="button" variant={Number(form.battleMinutes) === m ? 'primary' : 'soft'} aria-pressed={Number(form.battleMinutes) === m} onClick={() => setForm(f => ({ ...f, battleMinutes: m }))}>{battleTime(m * 60)}</Button>)}
                </div>
              </div>
            )}
            <Field label="Nombre"><input className="input" maxLength={60} value={form.name} onChange={set('name')} placeholder="Maratón de puzzles" required /></Field>
            <Field label="Descripción" hint="Opcional. Se ve en Inicio y en Jugar"><input className="input" maxLength={300} value={form.description} onChange={set('description')} /></Field>
            <div className="form-row">
              <Field label={form.kind === 'duel' ? 'Cuánto dura todo el evento (horas)' : 'Duración (horas)'}><input className="input" type="number" min="0" max="720" step="1" value={form.hours} onChange={set('hours')} required /></Field>
              <Field label={form.kind === 'duel' ? 'y minutos del evento' : 'Minutos'}><input className="input" type="number" min="0" max="59" step="1" value={form.minutes} onChange={set('minutes')} required /></Field>
            </div>
            {form.kind === 'pool' ? (
              <Field label="Cantidad de puzzles" hint={`La comparten todos los participantes. Como mucho pagas ${coins(Number(form.poolSize) * POOL_REWARD)}.${form.status === 'active' ? ' En marcha solo puede subir.' : ''}`}><input className="input" type="number" min="1" max="100000" step="1" value={form.poolSize} onChange={set('poolSize')} required /></Field>
            ) : <>
            <p className="field-label">Premio de cada puesto, en CPZ</p>
            <div className="prize-grid">
              {form[prizeKey(form)].map((p, i) => (
                <label key={i}><span className="pos">{i + 1}</span><input className="input" type="number" min="0" max="1000000" step="0.01" aria-label={`Premio del puesto ${i + 1}`} value={p} onChange={setPrize(i)} required /></label>
              ))}
            </div>
            <p className="muted small">En total repartes {total(form[prizeKey(form)])}.{form.status === 'active' ? ' Con el evento en marcha los premios solo pueden subir. La duración cuenta desde que empezó.' : ''}</p>
            </>}
            <Button className="btn-block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar evento'}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!launch} onClose={() => setLaunch(null)} title={`Activar ${launch?.event.name}`}>
        {launch && (
          <form onSubmit={activate}>
            <Field label="Cuándo empieza">
              <select className="input" value={launch.when} onChange={e => setLaunch(l => ({ ...l, when: e.target.value }))}>
                <option value="now">Ahora mismo</option><option value="later">A una fecha y hora</option>
              </select>
            </Field>
            {launch.when === 'later' && <Field label="Fecha y hora" hint="En tu hora local. Si a esa hora hay otro evento en marcha, empieza cuando termine"><input className="input" type="datetime-local" value={launch.at} onChange={e => setLaunch(l => ({ ...l, at: e.target.value }))} required /></Field>}
            <p className="muted small">{launch.event.kind === 'duel' && `Cada batalla dura ${battleTime(launch.event.battleSeconds)}. `}El evento dura {duration(launch.event.durationMinutes)} y termina solo{launch.event.kind === 'pool' ? ', o antes si se resuelven todos los puzzles' : ''}. Al empezar, todos los usuarios reciben un aviso.</p>
            <Button className="btn-block" disabled={busy}>{launch.when === 'later' ? 'Programar' : 'Activar ahora'}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!stop} onClose={() => setStop(null)} title={`Desactivar ${stop?.name}`}>
        {stop && (
          <>
            <p className="muted">El evento termina ahora mismo y no se puede reanudar.{stop.kind === 'duel' ? ' Las batallas a medias no cuentan.' : ''} Elige qué pasa con los premios.</p>
            <div className="stack">
              <Button className="btn-block" disabled={busy} onClick={() => post(`/events/${stop.id}/deactivate`, { pay: true }, 'Evento terminado y premios pagados')}>{stop.kind === 'pool' ? 'Terminar y pagar los puzzles resueltos' : stop.kind === 'duel' ? 'Terminar y pagar a los 3 primeros' : 'Terminar y pagar a los 10 primeros'}</Button>
              <Button className="btn-block" variant="danger" disabled={busy} onClick={() => post(`/events/${stop.id}/deactivate`, { pay: false }, 'Evento cancelado sin premios')}>{stop.kind === 'pool' ? 'Cancelar sin pagar a nadie' : 'Cancelar sin pagar premios'}</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!board} onClose={() => setBoard(null)} title={board?.event.name} wide>
        {board && (board.event.status === 'finished' ? <Winners rows={board.winners} duel={board.event.kind === 'duel'} /> : <Standings rows={board.ranking} duel={board.event.kind === 'duel'} prize={board.event.status !== 'active' ? null : board.event.kind === 'pool' ? r => r.solved * POOL_REWARD : r => (board.event.kind === 'duel' && !r.wins ? 0 : board.event.prizes[r.position - 1])} />)}
      </Modal>
    </>
  );
}

function Winners({ rows, duel }) {
  if (!rows.length) return <Empty icon="trophy" title={duel ? 'Nadie ganó batallas' : 'Nadie resolvió puzzles'} />;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Puesto</th><th>Usuario</th>{duel && <th>Ganadas</th>}<th>Puzzles</th><th>Premio</th><th>Estado</th></tr></thead>
      <tbody>{rows.map(w => <tr key={w.position}><td>{w.position}</td><td><b>{w.username}</b></td>{duel && <td>{w.wins}</td>}<td>{w.solved}</td><td>{cpz(w.coins)} CPZ</td><td><span className={`badge ${w.paid ? 'ok' : 'st-pending'}`}>{w.paid ? 'Pagado' : 'Pendiente'}</span></td></tr>)}</tbody>
    </table></div>
  );
}

// prize(fila): lo que cobraría si terminara ahora, o null si ya no hay premios.
function Standings({ rows, prize, duel }) {
  if (!rows.length) return <Empty icon="trophy" title={duel ? 'Todavía no ha terminado ninguna batalla' : 'Nadie ha resuelto puzzles todavía'} />;
  return (
    <>
      <div className="table-wrap"><table>
        <thead><tr><th>Puesto</th><th>Usuario</th>{duel && <><th>Ganadas</th><th>Batallas</th></>}<th>Puzzles</th>{!duel && <th>Media por puzzle</th>}<th>Premio</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.userId}><td>{r.position}</td><td><b>{r.username}</b></td>{duel && <><td>{r.wins}</td><td>{r.battles}</td></>}<td>{r.solved}</td>{!duel && <td>{cpz(r.avgSeconds)} s</td>}<td>{prize?.(r) ? `${cpz(prize(r))} CPZ` : ''}</td></tr>)}</tbody>
      </table></div>
      {prize && !duel && <p className="muted small">Una media de muy pocos segundos puede ser un programa. Si suspendes esa cuenta en Usuarios antes de que termine el evento, sale de la clasificación y no cobra.</p>}
    </>
  );
}
