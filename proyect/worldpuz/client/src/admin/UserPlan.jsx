import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { Button, Field, Loader, Modal } from '../components/UI';
import { cpz, dateShort, usdt } from '../format';

const DAY = 86400000;

// Poner un plan a quien no tiene: empieza ya y no se le cobra.
export function AssignPlan({ user, onClose, onDone }) {
  const { toast } = useAdmin();
  const [plans, setPlans] = useState(null);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const from = (p) => ({ planId: p.id, puzzlesPerDay: p.puzzlesPerDay, rewardCoins: p.rewardCoins, dailyCoins: p.dailyCoins, endDate: new Date(Date.now() + p.durationDays * DAY).toISOString().slice(0, 10) });
  useEffect(() => { adminApi('/plans').then(list => { setPlans(list); if (list[0]) setF({ ...from(list[0]), reason: '' }); }).catch(e => { toast(e.message, 'err'); onClose(); }); }, []);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { endDate, ...rest } = f;
      await adminApi(`/users/${user.id}/plan/assign`, { method: 'POST', body: { ...rest, puzzlesPerDay: Number(f.puzzlesPerDay), expiresAt: `${endDate}T23:59:59.000Z` } });
      toast(`${user.username} ya tiene su plan`);
      onDone();
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title={`Poner plan a ${user.username}`}>
      {!plans ? <Loader /> : !f ? <p className="muted">No hay ningún plan creado. Créalo en Planes.</p> : (
        <form onSubmit={send}>
          <p className="muted">No tiene ningún plan. El que elijas empieza ya, no se le cobra y le paga CPZ como uno comprado.</p>
          <Field label="Plan"><select className="input" value={f.planId} onChange={e => setF(x => ({ ...x, ...from(plans.find(p => p.id === Number(e.target.value))) }))}>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Terms f={f} set={set} />
          <Field label="Motivo" hint="Lo verá el usuario"><input className="input" maxLength={200} required value={f.reason} onChange={set('reason')} /></Field>
          <Button className="btn-block" disabled={busy}>{busy ? 'Guardando…' : 'Poner el plan'}</Button>
        </form>
      )}
    </Modal>
  );
}

const Terms = ({ f, set }) => (
  <div className="form-row">
    <Field label="Puzzles al día"><input className="input" type="number" min="0" max="1000" step="1" required value={f.puzzlesPerDay} onChange={set('puzzlesPerDay')} /></Field>
    <Field label="CPZ por puzzle"><input className="input" type="number" min="0" step="0.01" required value={f.rewardCoins} onChange={set('rewardCoins')} /></Field>
    <Field label="CPZ cada día"><input className="input" type="number" min="0" step="0.01" required value={f.dailyCoins} onChange={set('dailyCoins')} /></Field>
    <Field label="Termina el"><input className="input" type="date" required value={f.endDate} onChange={set('endDate')} /></Field>
  </div>
);

// Quitar o ajustar el plan de un usuario. Se le avisa y el cambio se aplica pasados los días elegidos.
export default function UserPlan({ user, onClose, onDone }) {
  const { toast, can } = useAdmin();
  const plan = user.currentPlan;
  const [plans, setPlans] = useState([]);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ action: 'adjust', noticeDays: 3, reason: '', planId: plan.planId, puzzlesPerDay: plan.puzzlesPerDay, rewardCoins: plan.rewardCoins, dailyCoins: plan.dailyCoins, endDate: plan.expiresAt.slice(0, 10), refund: null });
  useEffect(() => { adminApi('/plans').then(setPlans).catch(() => {}); }, []);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const pickPlan = (e) => {
    const id = Number(e.target.value);
    const p = id === plan.planId ? plan : plans.find(x => x.id === id);
    setF(x => ({ ...x, planId: id, puzzlesPerDay: p.puzzlesPerDay, rewardCoins: p.rewardCoins, dailyCoins: p.dailyCoins }));
  };

  // Parte del precio que corresponde a los días que perdería.
  const at = Date.now() + (Number(f.noticeDays) || 0) * DAY;
  const total = Date.parse(plan.expiresAt) - Date.parse(plan.startedAt);
  const unused = plan.assigned ? 0 : Math.floor(Math.max(0, Date.parse(plan.expiresAt) - at) / total * plan.price * 100) / 100;
  const refund = f.refund ?? unused;

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { endDate, ...rest } = f;
      const expiresAt = endDate === plan.expiresAt.slice(0, 10) ? plan.expiresAt : `${endDate}T23:59:59.000Z`;
      await adminApi(`/users/${user.id}/plan`, { method: 'POST', body: { ...rest, noticeDays: Number(f.noticeDays), puzzlesPerDay: Number(f.puzzlesPerDay), expiresAt, refund: f.action === 'remove' && can('balances') ? Number(refund) : 0 } });
      toast(`${user.username} ya está avisado. Se aplica el ${dateShort(new Date(at).toISOString())}`);
      onDone();
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  const others = plans.filter(p => p.id !== plan.planId);

  return (
    <Modal open onClose={onClose} title={`Plan de ${user.username}`}>
      <form onSubmit={send}>
        <p className="muted">Tiene {plan.name} hasta el {dateShort(plan.expiresAt)}: {plan.puzzlesPerDay} puzzles al día, {cpz(plan.rewardCoins)} CPZ por puzzle y {cpz(plan.dailyCoins)} CPZ diarios.</p>
        <Field label="Qué quieres hacer">
          <select className="input" value={f.action} onChange={set('action')}><option value="adjust">Ajustar su plan</option><option value="remove">Quitar su plan</option></select>
        </Field>
        {f.action === 'adjust' ? (
          <>
            <Field label="Plan"><select className="input" value={f.planId} onChange={pickPlan}><option value={plan.planId}>{plan.name} (el que tiene)</option>{others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Terms f={f} set={set} />
          </>
        ) : can('balances') ? (
          <Field label="Devolución en USDT" hint={plan.assigned ? 'No lo pagó: se lo puso la administración' : `Se abona al quitarlo. Por los días que perdería le corresponden unos ${usdt(unused)} USDT. Pon 0 para no devolver nada`}><input className="input" type="number" min="0" step="0.01" required value={refund} onChange={set('refund')} /></Field>
        ) : <p className="muted">Se quitará sin devolución: tu cuenta no tiene permiso para ajustar saldos.</p>}
        <Field label="Avisar con (días)" hint={`Hasta entonces su plan sigue igual. Se aplica solo el ${dateShort(new Date(at).toISOString())} y recibe otro aviso el día antes`}><input className="input" type="number" min="1" max="60" step="1" required value={f.noticeDays} onChange={set('noticeDays')} /></Field>
        <Field label="Motivo" hint="Lo verá el usuario"><input className="input" maxLength={200} required value={f.reason} onChange={set('reason')} /></Field>
        <Button className="btn-block" variant={f.action === 'remove' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Guardando…' : f.action === 'remove' ? 'Avisar y quitar el plan' : 'Avisar y cambiar el plan'}</Button>
      </form>
    </Modal>
  );
}
