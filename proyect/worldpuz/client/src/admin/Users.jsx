import React, { useEffect, useRef, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Avatar, Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import UserPlan, { AssignPlan } from './UserPlan';
import PlanChange from '../components/PlanChange';
import Icon from '../components/Icons';
import { cpz, dateShort, dateTime, money, signed, usdt } from '../format';

const names = (u, same) => u.sharedWith.filter(o => o.same === same).map(o => o.username).join(', ') || 'Ninguna';

// Gestión de usuarios: búsqueda, saldos, planes, suspensión, ajustes y referidos.
export default function Users() {
  const { toast, can } = useAdmin();
  const canAssign = can('plans') && can('balances');
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [adjust, setAdjust] = useState(null); // {user, amount, reason}

  const [reset, setReset] = useState(null);   // {id, username, password}
  const [remove, setRemove] = useState(null); // {id, username, coins, available, confirm}
  const [planOf, setPlanOf] = useState(null); // usuario al que se le ajusta el plan
  const [busy, setBusy] = useState(false);

  const searched = useRef('');
  const load = () => {
    searched.current = q;
    adminApi(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setList).catch(e => { setList([]); toast(e.message, 'err'); });
  };
  useEffect(() => { load(); }, []);
  useLive(['users', 'play', 'referrals', 'plans', 'deposits', 'withdrawals', 'swaps'], () => {
    const s = searched.current; // la última búsqueda hecha, no lo que se está escribiendo
    adminApi(`/users${s ? `?q=${encodeURIComponent(s)}` : ''}`).then(setList).catch(() => {});
    if (detail) adminApi(`/users/${detail.id}`).then(d => setDetail(c => (c?.id === d.id ? d : c))).catch(() => {});
  });

  const openDetail = async (id) => {
    try { setDetail(await adminApi(`/users/${id}`)); } catch (e) { toast(e.message, 'err'); }
  };

  // Desde la lista: abre el ajuste del plan. Si ya hay un cambio avisado, enseña antes la ficha con el aviso.
  const openPlan = async (id) => {
    try {
      const d = await adminApi(`/users/${id}`);
      if (d.currentPlan?.change) setDetail(d); else setPlanOf(d);
    } catch (e) { toast(e.message, 'err'); }
  };

  const setStatus = async (id, action) => {
    try {
      await adminApi(`/users/${id}/${action}`, { method: 'POST' });
      toast(action === 'suspend' ? 'Cuenta suspendida' : 'Cuenta reactivada');
      setDetail(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  const run = async (path, opts, message) => {
    setBusy(true);
    try {
      await adminApi(path, opts);
      toast(message);
      setReset(null); setRemove(null); setDetail(null); setPlanOf(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };

  const doAdjust = async () => {
    try {
      const out = await adminApi(`/users/${adjust.id}/adjust`, {
        method: 'POST',
        body: { amount: Number(adjust.amount), currency: adjust.currency, reason: adjust.reason }
      });
      toast(`Nuevo saldo: ${money(out.balanceAfter, adjust.currency)}`);
      setAdjust(null);
      setDetail(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Usuarios</h2>
        <p>{can('plans') && 'Debajo de cada nombre está el botón Ajustar plan, para cambiarlo o quitarlo, o Poner plan si no tiene ninguno. '}Pulsa Ver para suspender una cuenta, ajustar su saldo, cambiar su contraseña o eliminarla. Busca por nombre, correo o ID.</p>
      </div>
      <div className="filters">
        <input className="input" placeholder="Buscar usuario, correo o ID…" value={q}
          onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && load()} />
        <Button variant="soft" onClick={load}><Icon name="search" size={14} /> Buscar</Button>
      </div>
      {!list ? <Loader /> : list.length === 0 ? (
        <Empty icon="users" title="Sin resultados" hint="Prueba con otro término de búsqueda." />
      ) : (
        <Card>
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Usuario</th><th>Plan</th><th>CPZ</th><th>USDT</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {list.map(u => (
                  <tr key={u.id}>
                    <td>#{u.id}</td>
                    <td>{u.photo && <Avatar name={u.username} photo={u.photo} size={30} />} <b>{u.username}</b><br /><small>{u.email}</small>
                      {u.sharedWith.some(o => o.same) && !u.deviceFree && <><br /><span className="badge repeated">Teléfono repetido</span></>}
                      {(u.plan ? can('plans') : canAssign) && <div style={{ marginTop: 6, whiteSpace: 'nowrap' }}><Button variant="soft" onClick={() => openPlan(u.id)}><Icon name="crown" size={14} /> {u.plan ? 'Ajustar plan' : 'Poner plan'}</Button></div>}
                    </td>
                    <td>{u.plan || 'Ninguno'}</td>
                    <td>{cpz(u.coins)}</td>
                    <td><b>{usdt(u.available)}</b></td>
                    <td><span className={`badge st-${u.status}`}>{u.status === 'active' ? 'Activo' : 'Suspendido'}</span></td>
                    <td>
                      <div className="actions-row">
                        <Button variant="soft" onClick={() => openDetail(u.id)}>Ver</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Usuario #${detail.id} · ${detail.username}` : ''} wide>
        {detail && (
          <>
            <div className="kpi-grid">
              <div className="kpi"><b className="hot">{cpz(detail.coins)}</b><span>CPZ</span></div>
              <div className="kpi"><b className="hot">{usdt(detail.available)}</b><span>USDT disponibles</span></div>
              <div className="kpi"><b>{cpz(detail.totalEarned)}</b><span>CPZ ganados</span></div>
              <div className="kpi"><b>{usdt(detail.totalDeposited)}</b><span>USDT depositados</span></div>
              <div className="kpi"><b>{usdt(detail.totalWithdrawn)}</b><span>USDT retirados</span></div>
              <div className="kpi"><b>{detail.puzzles}</b><span>Puzzles resueltos</span></div>
              <div className="kpi"><b>{detail.referrals}</b><span>Referidos</span></div>
            </div>
            <div className="plan-rows" style={{ marginTop: 12 }}>
              <div className="plan-row"><span>Correo</span><b>{detail.email}</b></div>
              <div className="plan-row"><span>Registro</span><b>{dateShort(detail.createdAt)}</b></div>
              <div className="plan-row"><span>Código</span><b>{detail.refCode}</b></div>
              <div className="plan-row"><span>Invitado por</span><b>{detail.referredBy || 'Ninguno'}</b></div>
              <div className="plan-row"><span>Plan</span><b>{detail.plan || 'Ninguno'}</b></div>
              <div className="plan-row"><span>Google</span><b>{detail.googleLinked ? 'Comprobado' : 'Sin vincular'}</b></div>
              <div className="plan-row"><span>Telegram</span><b>{detail.telegramLinked ? 'Unido' : 'No'}</b></div>
              <div className="plan-row"><span>En el mismo teléfono</span><b>{names(detail, true)}</b></div>
              <div className="plan-row"><span>Posible mismo teléfono</span><b>{names(detail, false)}</b></div>
              <div className="plan-row"><span>IP de registro</span><b>{detail.registerIp || 'Ninguno'}</b></div>
            </div>

            <p className="muted" style={{ marginTop: 10 }}>«Posible» son cuentas con la misma conexión y un aparato igual. Pueden ser dos teléfonos del mismo modelo, así que compruébalo antes de suspender a nadie.</p>

            {detail.currentPlan?.change && <div style={{ marginTop: 14 }}><p className="muted">Aviso que ve el usuario:</p><PlanChange plan={detail.currentPlan} /></div>}

            <h4 style={{ marginTop: 14, fontSize: 14 }}>Planes del usuario</h4>
            {canAssign && !detail.currentPlan && <div className="actions-row" style={{ margin: '8px 0' }}><Button variant="soft" onClick={() => setPlanOf(detail)}><Icon name="crown" size={14} /> Poner plan</Button></div>}
            {can('plans') && detail.currentPlan && (
              <div className="actions-row" style={{ margin: '8px 0' }}>
                <Button variant="soft" onClick={() => setPlanOf(detail)}><Icon name="crown" size={14} /> {detail.currentPlan.change ? 'Cambiar el aviso del plan' : 'Ajustar o quitar plan'}</Button>
                {detail.currentPlan.change && <Button variant="soft" disabled={busy} onClick={() => run(`/users/${detail.id}/plan`, { method: 'DELETE' }, 'Cambio cancelado. El usuario ya lo sabe')}>Cancelar el cambio</Button>}
              </div>
            )}
            {detail.plans.length === 0 ? <small>Ningún plan adquirido.</small> : (
              <div className="table-wrap">
                <table className="mini-table">
                  <thead><tr><th>Plan</th><th>Estado</th><th>Inicio</th><th>Fin</th></tr></thead>
                  <tbody>{detail.plans.map((p, i) => (
                    <tr key={i}><td>{p.name} (N{p.level})</td><td><span className={`badge ${p.status === 'active' ? 'ok' : ''}`}>{{ active: 'Activo', expired: 'Vencido', replaced: 'Sustituido', removed: 'Retirado' }[p.status] || p.status}</span></td><td>{dateShort(p.started_at)}</td><td>{dateShort(p.expires_at)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}

            <h4 style={{ marginTop: 14, fontSize: 14 }}>Últimos movimientos</h4>
            <ul className="rows" style={{ maxHeight: 220, overflowY: 'auto' }}>
              {detail.transactions.length === 0 ? <small>Sin movimientos.</small> : detail.transactions.map((t, i) => (
                <li key={i}>
                  <span className="grow"><b>{t.description || t.type}</b><small>{dateTime(t.createdAt)}</small></span>
                  <span className={`right ${t.amount >= 0 ? 'plus' : ''}`}>{signed(t.amount, t.currency)}</span>
                </li>
              ))}
            </ul>

            <div className="actions-row" style={{ marginTop: 14 }}>
              {detail.status === 'active'
                ? <Button variant="danger" onClick={() => setStatus(detail.id, 'suspend')}><Icon name="lock" size={14} /> Suspender</Button>
                : <Button variant="success" onClick={() => setStatus(detail.id, 'reactivate')}><Icon name="check" size={14} /> Reactivar</Button>}
              {can('balances') && <Button variant="orange" onClick={() => setAdjust({ id: detail.id, username: detail.username, currency: 'CPZ', amount: '', reason: '' })}>
                <Icon name="edit" size={14} /> Ajustar saldo
              </Button>}
              <Button variant="soft" disabled={busy} onClick={() => run(`/users/${detail.id}/device`, { method: 'POST', body: { free: !detail.deviceFree } }, detail.deviceFree ? 'Vuelve a la regla de una cuenta por teléfono' : `${detail.username} ya puede compartir teléfono`)}><Icon name="users" size={14} /> {detail.deviceFree ? 'No dejar compartir teléfono' : 'Dejar compartir teléfono'}</Button>
              {detail.photo && <Button variant="soft" disabled={busy} onClick={() => window.confirm(`¿Quitar la foto de ${detail.username}?`) && run(`/users/${detail.id}/photo`, { method: 'DELETE' }, 'Foto quitada')}><Icon name="image" size={14} /> Quitar foto</Button>}
              {can('accounts') && <Button variant="soft" onClick={() => setReset({ id: detail.id, username: detail.username, password: '' })}><Icon name="lock" size={14} /> Contraseña nueva</Button>}
              {can('accounts') && <Button variant="danger" onClick={() => setRemove({ id: detail.id, username: detail.username, coins: detail.coins, available: detail.available, confirm: '' })}><Icon name="trash" size={14} /> Eliminar</Button>}
            </div>
          </>
        )}
      </Modal>

      {planOf && React.createElement(planOf.currentPlan ? UserPlan : AssignPlan, { user: planOf, onClose: () => setPlanOf(null), onDone: () => { setPlanOf(null); setDetail(null); load(); } })}

      <Modal open={!!reset} onClose={() => setReset(null)} title={`Contraseña nueva para ${reset?.username || ''}`}>
        {reset && (
          <form onSubmit={e => { e.preventDefault(); run(`/users/${reset.id}/password`, { method: 'POST', body: { password: reset.password } }, `Contraseña de ${reset.username} cambiada`); }}>
            <p className="muted">Se cerrarán las sesiones que tenga abiertas y recibirá un aviso. Pásale la contraseña en privado.</p>
            <Field label="Contraseña nueva" hint="Mínimo 8 caracteres"><input className="input" type="text" minLength={8} autoComplete="off" autoCapitalize="off" spellCheck={false} required value={reset.password} onChange={e => setReset(r => ({ ...r, password: e.target.value }))} /></Field>
            <Button className="btn-block" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!remove} onClose={() => setRemove(null)} title={`Eliminar a ${remove?.username || ''}`}>
        {remove && (
          <form onSubmit={e => { e.preventDefault(); run(`/users/${remove.id}`, { method: 'DELETE', body: { confirm: remove.confirm } }, `${remove.username} eliminado`); }}>
            <p>No se puede deshacer. Pierde el acceso, su plan y su saldo de {cpz(remove.coins)} CPZ y {usdt(remove.available)} USDT.</p>
            <p className="muted">Se borran su nombre, correo, tickets y avisos. Sus depósitos y retiros ya resueltos siguen en Finanzas sin su nombre, para que las cuentas cuadren. Si solo quieres que no entre, suspéndelo.</p>
            <Field label={`Escribe ${remove.username} para confirmar`}><input className="input" autoComplete="off" autoCapitalize="off" spellCheck={false} required value={remove.confirm} onChange={e => setRemove(r => ({ ...r, confirm: e.target.value }))} /></Field>
            <Button className="btn-block" variant="danger" disabled={busy || remove.confirm.trim().toLowerCase() !== remove.username.toLowerCase()}>{busy ? 'Eliminando…' : 'Eliminar usuario'}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!adjust} onClose={() => setAdjust(null)} title={adjust ? `Ajustar saldo de ${adjust.username}` : ''}>
        {adjust && (
          <>
            <Field label="Saldo">
              <select className="input" value={adjust.currency} onChange={e => setAdjust(a => ({ ...a, currency: e.target.value }))}><option value="CPZ">CoinsPuzz (CPZ)</option><option value="USDT">USDT</option></select>
            </Field>
            <Field label="Cantidad" hint="Usa un número negativo para debitar.">
              <input className="input" type="number" step="0.01" value={adjust.amount}
                onChange={e => setAdjust(a => ({ ...a, amount: e.target.value }))} placeholder="0.00" />
            </Field>
            <Field label="Motivo (queda registrado en auditoría)">
              <input className="input" value={adjust.reason} onChange={e => setAdjust(a => ({ ...a, reason: e.target.value }))} placeholder="Ej: corrección de depósito" />
            </Field>
            <Button className="btn-block" variant="orange" onClick={doAdjust}>Aplicar ajuste</Button>
          </>
        )}
      </Modal>
    </>
  );
}
