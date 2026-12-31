import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, usdt } from '../format';

// Gestión de planes: crear, modificar precios/recompensas, límites diarios y activar/desactivar.
const EMPTY = { level: '', name: '', price: '', dailyCoins: '', rewardCoins: '', puzzlesPerDay: '', durationDays: 30 };

export default function PlansAdmin() {
  const { toast } = useAdmin();
  const [plans, setPlans] = useState(null);
  const [editing, setEditing] = useState(null); // {..., id?}
  const [busy, setBusy] = useState(false);

  const load = () => adminApi('/plans').then(setPlans).catch(e => { toast(e.message, 'err'); setPlans(d => d || []); });
  useEffect(() => { load(); }, []);
  useLive(['plans', 'roulette', 'settings'], () => adminApi('/plans').then(setPlans).catch(() => {}));

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        level: Number(editing.level), name: editing.name,
        price: Number(editing.price), dailyCoins: Number(editing.dailyCoins),
        rewardCoins: Number(editing.rewardCoins || 0),
        puzzlesPerDay: Number(editing.puzzlesPerDay), durationDays: Number(editing.durationDays || 30)
      };
      if (editing.id) await adminApi(`/plans/${editing.id}`, { method: 'PUT', body });
      else await adminApi('/plans', { method: 'POST', body });
      toast(editing.id ? 'Plan actualizado' : 'Plan creado');
      setEditing(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const toggle = async (p) => {
    try {
      await adminApi(`/plans/${p.id}/toggle`, { method: 'POST' });
      toast(p.active ? 'Plan oculto' : 'Plan a la venta');
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  const remove = async (p) => {
    if (!window.confirm(`¿Quitar el plan ${p.name}? Dejará de venderse.${p.activeUsers ? ` Las ${p.activeUsers} personas que lo tienen lo conservan hasta que venza.` : ''}`)) return;
    try { await adminApi(`/plans/${p.id}`, { method: 'DELETE' }); toast('Plan quitado'); load(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Planes de membresía</h2>
        <p>Crea, cambia o quita planes. Quien ya compró un plan conserva sus condiciones hasta que venza. «Devuelve» cuenta los pagos diarios, los puzzles y las tiradas extra de ruleta.</p>
      </div>
      {plans?.some(p => p.returns.pct > 100) && (
        <div className="warn" role="alert">
          <Icon name="info" size={20} />
          <p><b>Hay planes que devuelven más de lo que cuestan.</b> Si un usuario completa todos sus puzzles, sus monedas valen más que el precio pagado, y esa diferencia sale de tu bolsillo o de los depósitos de otros. Baja los premios o el valor de la moneda antes de aceptar dinero real.</p>
        </div>
      )}
      <div className="filters">
        <Button variant="primary" onClick={() => setEditing({ ...EMPTY })}><Icon name="plus" size={14} /> Nuevo plan</Button>
      </div>
      {!plans ? <Loader /> : plans.length === 0 ? <Empty icon="card" title="Sin planes" /> : (
        <Card>
          <div className="table-wrap">
            <table>
              <thead><tr><th>N</th><th>Nombre</th><th>Precio</th><th>CPZ al día</th><th>CPZ por puzzle</th><th>Puzzles/día</th><th>Duración</th><th>Devuelve</th><th>Usuarios</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {plans.map(p => (
                  <tr key={p.id}>
                    <td><b>N{p.level}</b></td>
                    <td>{p.name}</td>
                    <td>{usdt(p.price)}</td>
                    <td>{cpz(p.dailyCoins)}</td>
                    <td>{cpz(p.rewardCoins)}</td>
                    <td>{p.puzzlesPerDay}</td>
                    <td>{p.durationDays} días</td>
                    <td className={p.returns.pct > 100 ? 'over' : ''}>{Math.round(p.returns.pct)} %</td>
                    <td>{p.activeUsers}</td>
                    <td><span className={`badge ${p.active ? 'st-active' : 'st-closed'}`}>{p.active ? 'A la venta' : 'Oculto'}</span></td>
                    <td>
                      <div className="actions-row">
                        <Button variant="soft" onClick={() => setEditing({
                          id: p.id, level: p.level, name: p.name, price: p.price,
                          dailyCoins: p.dailyCoins, rewardCoins: p.rewardCoins,
                          puzzlesPerDay: p.puzzlesPerDay, durationDays: p.durationDays
                        })}><Icon name="edit" size={14} /> Editar</Button>
                        <Button variant={p.active ? 'soft' : 'success'} onClick={() => toggle(p)}>
                          {p.active ? 'Ocultar' : 'Publicar'}
                        </Button>
                        <Button variant="danger" onClick={() => remove(p)}><Icon name="trash" size={14} /> Quitar</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Editar plan N${editing.level}` : 'Nuevo plan'} wide>
        {editing && (
          <>
            <div className="form-row">
              <Field label="Nivel"><input className="input" type="number" min="1" value={editing.level} onChange={e => setEditing(s => ({ ...s, level: e.target.value }))} /></Field>
              <Field label="Nombre"><input className="input" value={editing.name} onChange={e => setEditing(s => ({ ...s, name: e.target.value }))} /></Field>
            </div>
            <div className="form-row">
              <Field label="Precio (USDT)"><input className="input" type="number" step="0.01" value={editing.price} onChange={e => setEditing(s => ({ ...s, price: e.target.value }))} /></Field>
              <Field label="CPZ al día"><input className="input" type="number" step="0.01" value={editing.dailyCoins} onChange={e => setEditing(s => ({ ...s, dailyCoins: e.target.value }))} /></Field>
            </div>
            <div className="form-row">
              <Field label="CPZ por puzzle"><input className="input" type="number" step="0.01" value={editing.rewardCoins} onChange={e => setEditing(s => ({ ...s, rewardCoins: e.target.value }))} /></Field>
              <Field label="Puzzles diarios"><input className="input" type="number" min="0" value={editing.puzzlesPerDay} onChange={e => setEditing(s => ({ ...s, puzzlesPerDay: e.target.value }))} /></Field>
            </div>
            <Field label="Duración (días)"><input className="input" type="number" min="1" value={editing.durationDays} onChange={e => setEditing(s => ({ ...s, durationDays: e.target.value }))} /></Field>
            <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar plan'}</Button>
          </>
        )}
      </Modal>
    </>
  );
}
