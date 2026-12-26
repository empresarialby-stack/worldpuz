import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { usdt } from '../format';

// Gestión de planes: crear, modificar precios/recompensas, límites diarios y activar/desactivar.
const EMPTY = { level: '', name: '', price: '', dailyProfit: '', rewardPerPuzzle: '', puzzlesPerDay: '', durationDays: 30 };

export default function PlansAdmin() {
  const { toast } = useAdmin();
  const [plans, setPlans] = useState(null);
  const [editing, setEditing] = useState(null); // {..., id?}
  const [busy, setBusy] = useState(false);

  const load = () => adminApi('/plans').then(setPlans).catch(e => { toast(e.message, 'err'); setPlans([]); });
  useEffect(load, []);

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        level: Number(editing.level), name: editing.name,
        price: Number(editing.price), dailyProfit: Number(editing.dailyProfit),
        rewardPerPuzzle: Number(editing.rewardPerPuzzle || 0),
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
      toast(p.active ? 'Plan desactivado' : 'Plan activado');
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Planes de membresía</h2>
        <p>Los 15 niveles configurables: precios, ganancia diaria, puzzles diarios y vigencia.</p>
      </div>
      <div className="filters">
        <Button variant="primary" onClick={() => setEditing({ ...EMPTY })}><Icon name="plus" size={14} /> Nuevo plan</Button>
      </div>
      {!plans ? <Loader /> : plans.length === 0 ? <Empty icon="card" title="Sin planes" /> : (
        <Card>
          <div className="table-wrap">
            <table>
              <thead><tr><th>N</th><th>Nombre</th><th>Precio</th><th>Gan. diaria</th><th>Rec./puzzle</th><th>Puzzles/día</th><th>Duración</th><th>Activos</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {plans.map(p => (
                  <tr key={p.id}>
                    <td><b>N{p.level}</b></td>
                    <td>{p.name}</td>
                    <td>{usdt(p.price)}</td>
                    <td style={{ color: 'var(--green)', fontWeight: 800 }}>{usdt(p.dailyProfit)}</td>
                    <td>{usdt(p.rewardPerPuzzle)}</td>
                    <td>{p.puzzlesPerDay}</td>
                    <td>{p.durationDays}d</td>
                    <td>{p.activeUsers}</td>
                    <td><span className={`badge ${p.active ? 'st-active' : 'st-closed'}`}>{p.active ? 'Activo' : 'Inactivo'}</span></td>
                    <td>
                      <div className="actions-row">
                        <Button variant="soft" onClick={() => setEditing({
                          id: p.id, level: p.level, name: p.name, price: p.price,
                          dailyProfit: p.dailyProfit, rewardPerPuzzle: p.rewardPerPuzzle,
                          puzzlesPerDay: p.puzzlesPerDay, durationDays: p.durationDays
                        })}><Icon name="edit" size={13} /></Button>
                        <Button variant={p.active ? 'danger' : 'success'} onClick={() => toggle(p)}>
                          {p.active ? 'Desactivar' : 'Activar'}
                        </Button>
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
              <Field label="NIVEL"><input className="input" type="number" min="1" value={editing.level} onChange={e => setEditing(s => ({ ...s, level: e.target.value }))} /></Field>
              <Field label="NOMBRE"><input className="input" value={editing.name} onChange={e => setEditing(s => ({ ...s, name: e.target.value }))} /></Field>
            </div>
            <div className="form-row">
              <Field label="PRECIO (USDT)"><input className="input" type="number" step="0.01" value={editing.price} onChange={e => setEditing(s => ({ ...s, price: e.target.value }))} /></Field>
              <Field label="GANANCIA DIARIA (USDT)"><input className="input" type="number" step="0.01" value={editing.dailyProfit} onChange={e => setEditing(s => ({ ...s, dailyProfit: e.target.value }))} /></Field>
            </div>
            <div className="form-row">
              <Field label="RECOMPENSA POR PUZZLE (USDT)"><input className="input" type="number" step="0.01" value={editing.rewardPerPuzzle} onChange={e => setEditing(s => ({ ...s, rewardPerPuzzle: e.target.value }))} /></Field>
              <Field label="PUZZLES DIARIOS"><input className="input" type="number" min="0" value={editing.puzzlesPerDay} onChange={e => setEditing(s => ({ ...s, puzzlesPerDay: e.target.value }))} /></Field>
            </div>
            <Field label="DURACIÓN (DÍAS)"><input className="input" type="number" min="1" value={editing.durationDays} onChange={e => setEditing(s => ({ ...s, durationDays: e.target.value }))} /></Field>
            <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar plan'}</Button>
          </>
        )}
      </Modal>
    </>
  );
}
