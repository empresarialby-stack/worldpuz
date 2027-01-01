import React, { useEffect, useRef, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Button, Card, Empty, Field, Loader } from '../components/UI';
import { cpz, dateShort, dateTime } from '../format';

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const TITLE = { puzzles: 'Más puzzles resueltos', invites: 'Más usuarios invitados' };
const UNIT = { puzzles: 'Puzzles', invites: 'Invitados' };

// Rankings semanales: premios de los 3 primeros, cuándo cierran, cómo van y quién ganó antes.
export default function Rankings() {
  const { toast } = useAdmin();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false); // no se pisa lo que se está escribiendo

  const load = () => adminApi('/ranking').then(d => { setData(d); setError(null); if (!dirty.current) setForm(d.config); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useLive(['rankings', 'events', 'users'], load);

  if (error && !data) return <Empty icon="info" title="No se pudieron cargar los rankings" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;

  const change = (patch) => { dirty.current = true; setForm(f => ({ ...f, ...patch })); };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi('/ranking', { method: 'PUT', body: form });
      dirty.current = false;
      toast('Rankings guardados');
      await load();
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  const unpaid = ['puzzles', 'invites'].filter(b => !(data.config[b][0] > 0));

  return (
    <>
      <div className="page-head">
        <h2>Rankings</h2>
        <p>Esta ronda empezó el {dateTime(data.round.startsAt)} y termina el {dateTime(data.round.endsAt)}, en tu hora. Al terminar se acreditan los premios solos y empieza otra de cero.</p>
      </div>

      <Card>
        <form onSubmit={save}>
          <h3>Premios de los 3 primeros, en CPZ</h3>
          {unpaid.length > 0 && <p className="muted">{unpaid.length === 2 ? 'Todavía no hay premios puestos' : `Falta el premio de «${TITLE[unpaid[0]]}»`}. Si la ronda termina así, los ganadores no cobran.</p>}
          <div className="form-row ranking-prizes">
            {['puzzles', 'invites'].map(b => (
              <div key={b}>
                <p className="field-label">{TITLE[b]}</p>
                {form[b].map((p, i) => (
                  <label key={i}><span className="pos">{i + 1}</span><input className="input" type="number" min="0" max="1000000" step="0.01" required aria-label={`${TITLE[b]}, premio del puesto ${i + 1}`}
                    value={p} onChange={e => change({ [b]: form[b].map((x, j) => (j === i ? e.target.value : x)) })} /></label>
                ))}
              </div>
            ))}
          </div>
          <div className="form-row">
            <Field label="Termina cada" hint="Los premios se acreditan en ese momento"><select className="input" value={form.day} onChange={e => change({ day: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>
            <Field label="A las" hint="Hora de La Habana"><input className="input" type="time" required value={form.time} onChange={e => change({ time: e.target.value })} /></Field>
          </div>
          <Button disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</Button>
        </form>
      </Card>

      <div className="two-cols">
        {['puzzles', 'invites'].map(b => (
          <Card key={b}>
            <h3>{TITLE[b]}</h3>
            <p className="muted small">{b === 'puzzles' ? 'Cuentan solo los puzzles del día, no los de eventos ni batallas.' : 'Cuentan los invitados que pasaron a ser válidos en esta ronda: cuenta verificada con Google y todos sus puzzles de un día.'} Una cuenta suspendida no sale.</p>
            {data[b].length === 0 ? <Empty icon="trophy" title="Nadie suma todavía" /> : (
              <div className="table-wrap"><table className="mini-table">
                <thead><tr><th>Puesto</th><th>Usuario</th><th>{UNIT[b]}</th><th>Premio</th></tr></thead>
                <tbody>{data[b].map(r => (
                  <tr key={r.userId}><td>{r.position}</td><td><b>{r.username}</b></td>
                    <td>{r.score}{r.sameIp > 0 && <small> ({r.sameIp} con su misma IP)</small>}</td>
                    <td>{data.config[b][r.position - 1] > 0 ? `${cpz(data.config[b][r.position - 1])} CPZ` : ''}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>
        ))}
      </div>

      <Card>
        <h3>Ganadores anteriores</h3>
        {data.history.every(r => !r.winners.length) ? <p className="muted">Aparecerán al terminar la primera ronda.</p> : (
          <div className="table-wrap"><table className="mini-table">
            <thead><tr><th>Semana</th><th>Ranking</th><th>Puesto</th><th>Usuario</th><th>Total</th><th>Premio</th></tr></thead>
            <tbody>{data.history.flatMap(r => r.winners.map(w => (
              <tr key={`${r.id}${w.board}${w.position}`}><td>{dateShort(r.endsAt)}</td><td>{TITLE[w.board]}</td><td>{w.position}</td><td><b>{w.username}</b></td><td>{w.score}</td>
                <td>{w.coins > 0 ? `${cpz(w.coins)} CPZ${w.paid ? '' : ', pendiente'}` : 'Sin premio'}</td></tr>
            )))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
