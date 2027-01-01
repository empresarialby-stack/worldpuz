import React, { useEffect, useRef, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Button, Card, Empty, Field, Loader, Modal } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateTime } from '../format';

const KIND = { visit: 'Entrar a una página', telegram: 'Seguir un canal de Telegram', social: 'Seguir un perfil de una red social', ad: 'Ver un anuncio' };
const URL_HINT = { visit: 'https://tupagina.com', telegram: 'https://t.me/tucanal o @tucanal', social: 'https://instagram.com/tuperfil' };
const NEW = { kind: 'visit', title: '', description: '', url: '', coins: '', seconds: 15, review: false, dailyLimit: 0, active: true };
const often = (n) => (n === 0 ? 'Una sola vez' : n === 1 ? '1 vez al día' : `${n} veces al día`);

// Tareas: crearlas, ponerles valor, revisar las enviadas y ajustar la racha diaria.
export default function Tasks() {
  const { toast } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [edit, setEdit] = useState(null);
  const [reject, setReject] = useState(null);
  const [streak, setStreak] = useState(null);
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false); // no se pisa lo que se está escribiendo

  const load = () => adminApi('/tasks').then(d => { setData(d); setError(null); if (!dirty.current) setStreak(d.streak); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useLive(['tasks', 'play', 'settings', 'users'], load);

  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast(ok); setEdit(null); setReject(null); } catch (e) { toast(e.message, 'err'); }
    await load();
    setBusy(false);
  };
  const body = (t) => ({ ...t, coins: t.coins === '' ? '' : Number(t.coins), seconds: Number(t.seconds), dailyLimit: Number(t.dailyLimit) });
  const save = (e) => {
    e.preventDefault();
    run(() => adminApi(edit.id ? `/tasks/${edit.id}` : '/tasks', { method: edit.id ? 'PUT' : 'POST', body: body(edit) }), 'Tarea guardada');
  };
  const review = (r, approve, note = '') => run(() => adminApi(`/tasks/reviews/${r.id}`, { method: 'POST', body: { approve, note } }), approve ? 'Aprobada y pagada' : 'Rechazada');
  const saveStreak = (e) => {
    e.preventDefault();
    run(async () => { await adminApi('/tasks/streak', { method: 'PUT', body: { enabled: streak.enabled, step: streak.step === '' ? '' : Number(streak.step) } }); dirty.current = false; }, 'Racha guardada');
  };

  if (error && !data) return <Empty icon="info" title="No se pudieron cargar las tareas" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;
  const set = (k) => (e) => setEdit(t => ({ ...t, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const changeStreak = (patch) => { dirty.current = true; setStreak(s => ({ ...s, ...patch })); };
  const step = Number(streak.step) || 0;

  return (
    <>
      <div className="page-head">
        <h2>Tareas</h2>
        <p>Pon tareas y el premio de cada una. Los cambios se ven en la web al momento.</p>
      </div>
      <div className="kpi-grid">
        <div className="kpi"><b>{data.done}</b><span>Tareas completadas</span></div>
        <div className="kpi"><b>{cpz(data.paid)}</b><span>CPZ pagados en tareas</span></div>
        <div className="kpi"><b>{data.streak.today}</b><span>Recibieron la racha hoy</span></div>
        <div className="kpi"><b>{cpz(data.streak.paid)}</b><span>CPZ pagados en rachas</span></div>
      </div>

      {data.reviews.length > 0 && (
        <Card>
          <h3>Por revisar ({data.reviews.length})</h3>
          <p className="muted small">Abre el perfil y busca ese usuario entre los seguidores. Al aprobar se le paga.</p>
          <div className="table-wrap"><table>
            <thead><tr><th>Usuario</th><th>Su usuario en la red</th><th>Tarea</th><th>CPZ</th><th>Fecha</th><th>Acciones</th></tr></thead>
            <tbody>{data.reviews.map(r => (
              <tr key={r.id}>
                <td><b>{r.username}</b></td><td className="break">{r.answer}</td><td><a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a></td><td>{cpz(r.coins)}</td><td>{dateTime(r.at)}</td>
                <td><div className="actions-row">
                  <Button className="btn-sm" disabled={busy} onClick={() => review(r, true)}><Icon name="check" size={14} /> Aprobar</Button>
                  <Button className="btn-sm" variant="danger" disabled={busy} onClick={() => setReject({ ...r, note: '' })}>Rechazar</Button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      <div className="filters"><Button onClick={() => setEdit(NEW)}><Icon name="plus" size={16} /> Añadir tarea</Button></div>
      <Card>
        {data.tasks.length === 0 ? <Empty icon="tasks" title="Sin tareas" hint="En la web sale un aviso de que todavía no hay. Añade la primera cuando quieras." /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Tarea</th><th>CPZ</th><th>Cuántas veces</th><th>Comprobación</th><th>Hechas</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>{data.tasks.map(t => (
              <tr key={t.id}>
                <td><b>{t.title}</b><br /><small>{KIND[t.kind]}</small></td><td>{cpz(t.coins)}</td><td>{often(t.dailyLimit)}</td>
                <td>{t.kind === 'ad' ? 'Anuncio' : t.review ? 'La revisas tú' : `Espera de ${t.seconds} s`}</td><td>{t.done} ({cpz(t.paid)} CPZ)</td>
                <td><span className={`badge ${t.active ? 'ok' : ''}`}>{t.active ? 'Visible' : 'Oculta'}</span></td>
                <td><div className="actions-row">
                  <Button variant="soft" disabled={busy} onClick={() => setEdit(t)}><Icon name="edit" size={14} /> Editar</Button>
                  <Button variant="soft" disabled={busy} onClick={() => run(() => adminApi(`/tasks/${t.id}`, { method: 'PUT', body: body({ ...t, active: !t.active }) }), t.active ? 'Tarea oculta' : 'Tarea visible')}>{t.active ? 'Ocultar' : 'Mostrar'}</Button>
                  <Button variant="danger" disabled={busy} onClick={() => window.confirm(`¿Quitar la tarea "${t.title}"?`) && run(() => adminApi(`/tasks/${t.id}`, { method: 'DELETE' }), 'Tarea quitada')}><Icon name="trash" size={14} /> Quitar</Button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      <Card>
        <form onSubmit={saveStreak}>
          <h3 style={{ marginBottom: 14 }}>Racha diaria</h3>
          <div className="form-row">
            <Field label="Racha en la web"><select className="input" value={streak.enabled ? '1' : '0'} onChange={e => changeStreak({ enabled: e.target.value === '1' })}><option value="1">Activada</option><option value="0">Desactivada</option></select></Field>
            <Field label="CPZ del día 1" hint="Cada día suma esta misma cantidad"><input className="input" type="number" min="0.01" step="0.01" required value={streak.step} onChange={e => changeStreak({ step: e.target.value })} /></Field>
          </div>
          <p className="muted small">Los 7 días pagan {Array.from({ length: 7 }, (_, i) => cpz(step * (i + 1))).join(', ')} CPZ: {cpz(step * 28)} por semana y usuario.</p>
          <Button disabled={busy} style={{ marginTop: 14 }}>{busy ? 'Guardando…' : 'Guardar racha'}</Button>
        </form>
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar tarea' : 'Nueva tarea'}>
        {edit && (
          <form onSubmit={save}>
            <Field label="Tipo"><select className="input" value={edit.kind} onChange={e => setEdit(t => ({ ...t, kind: e.target.value, dailyLimit: e.target.value === 'ad' && !t.id ? 1 : t.dailyLimit }))}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Título"><input className="input" maxLength={80} value={edit.title} onChange={set('title')} required /></Field>
            {edit.kind !== 'ad' && <Field label="Enlace"><input className="input" maxLength={500} placeholder={URL_HINT[edit.kind]} value={edit.url} onChange={set('url')} required /></Field>}
            <Field label="Explicación" hint="Opcional. Sale debajo del título"><input className="input" maxLength={300} value={edit.description} onChange={set('description')} /></Field>
            <div className="form-row">
              <Field label="CPZ que paga"><input className="input" type="number" min="0.01" step="0.01" value={edit.coins} onChange={set('coins')} required /></Field>
              <Field label="Se puede hacer"><select className="input" value={Number(edit.dailyLimit) === 0 ? '0' : '1'} onChange={e => setEdit(t => ({ ...t, dailyLimit: Number(e.target.value) }))}><option value="0">Una sola vez</option><option value="1">Cada día</option></select></Field>
            </div>
            {Number(edit.dailyLimit) !== 0 && <Field label="Veces al día"><input className="input" type="number" min="1" max="100" step="1" value={edit.dailyLimit} onChange={e => setEdit(t => ({ ...t, dailyLimit: e.target.value }))} required /></Field>}
            {edit.kind !== 'ad' && (
              <>
                <Field label="Segundos de espera" hint="Desde que abre el enlace hasta que puede cobrar"><input className="input" type="number" min="0" max="600" step="1" value={edit.seconds} onChange={set('seconds')} required /></Field>
                <label className="check-row"><input type="checkbox" checked={edit.review} onChange={set('review')} /><span>Revisarla yo antes de pagar<small style={{ display: 'block' }}>El usuario escribe su nombre en esa red y tú compruebas que te sigue. Sin esto, solo se comprueba que abrió el enlace y esperó.</small></span></label>
              </>
            )}
            <label className="check-row"><input type="checkbox" checked={edit.active} onChange={set('active')} /><span>Visible en la web</span></label>
            <Button className="btn-block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar tarea'}</Button>
          </form>
        )}
      </Modal>
      <Modal open={!!reject} onClose={() => setReject(null)} title="Rechazar la tarea">
        {reject && (
          <form onSubmit={e => { e.preventDefault(); review(reject, false, reject.note); }}>
            <Field label="Motivo" hint="Opcional. Lo verá el usuario, que podrá repetirla"><input className="input" maxLength={200} value={reject.note} onChange={e => setReject(r => ({ ...r, note: e.target.value }))} placeholder="No te encontramos entre los seguidores" /></Field>
            <Button className="btn-block" variant="danger" disabled={busy}>Rechazar sin pagar</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
