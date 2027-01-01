import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz } from '../format';

const pct = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(n);

// Premios de la ruleta. La probabilidad de cada uno es su peso entre la suma de pesos activos.
export default function Roulette() {
  const { toast } = useAdmin();
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => adminApi('/roulette').then(setData).catch(e => { toast(e.message, 'err'); setData({ enabled: false, prizes: [], spins: 0, paid: 0 }); });
  useEffect(() => { load(); }, []);
  useLive(['roulette', 'play', 'settings'], () => adminApi('/roulette').then(setData).catch(() => {}));

  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast(ok); setEdit(null); await load(); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  const save = (e) => {
    e.preventDefault();
    const body = { label: edit.label, coins: Number(edit.coins), weight: Number(edit.weight), active: edit.active };
    run(() => adminApi(edit.id ? `/roulette/${edit.id}` : '/roulette', { method: edit.id ? 'PUT' : 'POST', body }), 'Premio guardado');
  };

  if (!data) return <Loader />;
  const active = data.prizes.filter(p => p.active && p.weight > 0);
  const total = active.reduce((s, p) => s + p.weight, 0);
  const average = active.reduce((s, p) => s + p.coins * p.weight, 0) / (total || 1);
  const set = (k) => (e) => setEdit(p => ({ ...p, [k]: e.target.value }));

  return (
    <>
      <div className="page-head">
        <h2>Ruleta</h2>
        <p>Premios, monedas y probabilidad. Las tiradas por día y el anuncio se cambian en Ajustes.</p>
      </div>
      <div className="kpi-grid">
        <div className="kpi"><b>{data.spins}</b><span>Tiradas en total</span></div>
        <div className="kpi"><b>{cpz(data.paid)}</b><span>CPZ pagados</span></div>
        <div className="kpi"><b className="hot">{cpz(average)}</b><span>CPZ de media por tirada</span></div>
      </div>
      <Card>
        <h3>{data.enabled ? 'La ruleta está abierta' : 'La ruleta está apagada'}</h3>
        <p className="muted">{data.enabled ? 'Sale en la sección Tareas y en Inicio.' : 'No sale en la web. Se conservan sus premios y los giros gratis que ya ganaron los usuarios.'}</p>
        <Button style={{ marginTop: 14 }} variant={data.enabled ? 'soft' : 'primary'} disabled={busy} onClick={() => run(() => adminApi('/roulette/enabled', { method: 'PUT', body: { enabled: !data.enabled } }), data.enabled ? 'Ruleta apagada' : 'Ruleta abierta')}>{data.enabled ? 'Apagar la ruleta' : 'Abrir la ruleta'}</Button>
      </Card>
      {data.enabled && active.length < 2 && <p className="note">La ruleta está cerrada para los usuarios: necesita al menos dos premios activos con peso mayor que 0.</p>}
      <div className="filters"><Button onClick={() => setEdit({ label: '', coins: '', weight: 10, active: true })}><Icon name="plus" size={16} /> Añadir premio</Button></div>
      <Card>
        {data.prizes.length === 0 ? <Empty icon="wheel" title="Sin premios" /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Texto</th><th>CPZ</th><th>Peso</th><th>Probabilidad</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {data.prizes.map(p => (
                  <tr key={p.id}>
                    <td><b>{p.label}</b></td><td>{cpz(p.coins)}</td><td>{p.weight}</td>
                    <td>{p.active && p.weight > 0 ? `${pct(p.weight / total * 100)} %` : 'No sale'}</td>
                    <td><span className={`badge ${p.active ? 'ok' : ''}`}>{p.active ? 'Activo' : 'Inactivo'}</span></td>
                    <td><div className="actions-row">
                      <Button variant="soft" onClick={() => setEdit(p)}><Icon name="edit" size={14} /> Editar</Button>
                      <Button variant="danger" disabled={busy} onClick={() => window.confirm(`¿Quitar el premio "${p.label}"?`) && run(() => adminApi(`/roulette/${p.id}`, { method: 'DELETE' }), 'Premio quitado')}><Icon name="trash" size={14} /> Quitar</Button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar premio' : 'Nuevo premio'}>
        {edit && (
          <form onSubmit={save}>
            <Field label="Texto en la ruleta"><input className="input" maxLength={24} value={edit.label} onChange={set('label')} required /></Field>
            <div className="form-row">
              <Field label="CPZ que paga" hint="0 si no hay premio"><input className="input" type="number" min="0" step="0.0001" value={edit.coins} onChange={set('coins')} required /></Field>
              <Field label="Peso" hint="Cuanto mayor, más sale"><input className="input" type="number" min="0" step="1" value={edit.weight} onChange={set('weight')} required /></Field>
            </div>
            <Field label="Estado"><select className="input" value={edit.active ? '1' : '0'} onChange={e => setEdit(p => ({ ...p, active: e.target.value === '1' }))}><option value="1">Activo</option><option value="0">Inactivo</option></select></Field>
            <Button className="btn-block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar premio'}</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
