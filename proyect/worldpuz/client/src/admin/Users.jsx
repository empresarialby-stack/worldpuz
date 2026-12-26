import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { usdt, dateShort, dateTime } from '../format';

// Gestión de usuarios: búsqueda, saldos, planes, suspensión, ajustes y referidos.
export default function Users() {
  const { toast } = useAdmin();
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [adjust, setAdjust] = useState(null); // {user, amount, reason}

  const load = () => {
    adminApi(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setList).catch(e => { setList([]); toast(e.message, 'err'); });
  };
  useEffect(load, []);

  const openDetail = async (id) => {
    try { setDetail(await adminApi(`/users/${id}`)); } catch (e) { toast(e.message, 'err'); }
  };

  const setStatus = async (id, action) => {
    try {
      await adminApi(`/users/${id}/${action}`, { method: 'POST' });
      toast(action === 'suspend' ? 'Cuenta suspendida' : 'Cuenta reactivada');
      setDetail(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  const doAdjust = async () => {
    try {
      const out = await adminApi(`/users/${adjust.id}/adjust`, {
        method: 'POST',
        body: { amount: Number(adjust.amount), reason: adjust.reason }
      });
      toast(`Nuevo saldo: ${usdt(out.balanceAfter)} USDT`);
      setAdjust(null);
      setDetail(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Usuarios</h2>
        <p>Consulta, suspende, reactiva y ajusta cuentas. Busca por nombre, correo o ID.</p>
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
              <thead><tr><th>ID</th><th>Usuario</th><th>Plan</th><th>Saldo</th><th>Ganado</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {list.map(u => (
                  <tr key={u.id}>
                    <td>#{u.id}</td>
                    <td><b>{u.username}</b><br /><small>{u.email}</small></td>
                    <td>{u.plan || '—'}</td>
                    <td style={{ color: 'var(--green)', fontWeight: 800 }}>{usdt(u.available)}</td>
                    <td>{usdt(u.totalEarned)}</td>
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
              <div className="kpi"><b className="neon">{usdt(detail.available)}</b><span>Saldo disponible</span></div>
              <div className="kpi"><b>{usdt(detail.totalEarned)}</b><span>Ganado</span></div>
              <div className="kpi"><b>{usdt(detail.totalDeposited)}</b><span>Depositado</span></div>
              <div className="kpi"><b>{usdt(detail.totalWithdrawn)}</b><span>Retirado</span></div>
              <div className="kpi"><b>{detail.puzzles}</b><span>Puzzles resueltos</span></div>
              <div className="kpi"><b>{detail.referrals}</b><span>Referidos</span></div>
            </div>
            <div className="plan-rows" style={{ marginTop: 12 }}>
              <div className="plan-row"><span>Correo</span><b>{detail.email}</b></div>
              <div className="plan-row"><span>Registro</span><b>{dateShort(detail.createdAt)}</b></div>
              <div className="plan-row"><span>Código</span><b>{detail.refCode}</b></div>
              <div className="plan-row"><span>Invitado por</span><b>{detail.referredBy || '—'}</b></div>
              <div className="plan-row"><span>Plan</span><b>{detail.plan || '—'}</b></div>
              <div className="plan-row"><span>IP de registro</span><b>{detail.registerIp || '—'}</b></div>
            </div>

            <h4 style={{ marginTop: 14, fontSize: 14 }}>Planes del usuario</h4>
            {detail.plans.length === 0 ? <small>Ningún plan adquirido.</small> : (
              <div className="table-wrap">
                <table className="mini-table">
                  <thead><tr><th>Plan</th><th>Estado</th><th>Inicio</th><th>Fin</th></tr></thead>
                  <tbody>{detail.plans.map((p, i) => (
                    <tr key={i}><td>{p.name} (N{p.level})</td><td><span className={`badge st-${p.status === 'active' ? 'active' : 'closed'}`}>{p.status}</span></td><td>{dateShort(p.started_at)}</td><td>{dateShort(p.expires_at)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}

            <h4 style={{ marginTop: 14, fontSize: 14 }}>Últimos movimientos</h4>
            <div style={{ maxHeight: 180, overflowY: 'auto' }}>
              {detail.transactions.length === 0 ? <small>Sin movimientos.</small> : detail.transactions.map((t, i) => (
                <div className="tx-row" key={i}>
                  <div className="tx-info"><b>{t.description || t.type}</b><span>{dateTime(t.createdAt)}</span></div>
                  <span className={`tx-amount ${t.amount >= 0 ? 'plus' : 'minus'}`}>{t.amount >= 0 ? '+' : ''}{usdt(t.amount)}</span>
                </div>
              ))}
            </div>

            <div className="actions-row" style={{ marginTop: 14 }}>
              {detail.status === 'active'
                ? <Button variant="danger" onClick={() => setStatus(detail.id, 'suspend')}><Icon name="lock" size={14} /> Suspender</Button>
                : <Button variant="success" onClick={() => setStatus(detail.id, 'reactivate')}><Icon name="check" size={14} /> Reactivar</Button>}
              <Button variant="orange" onClick={() => setAdjust({ id: detail.id, username: detail.username, amount: '', reason: '' })}>
                <Icon name="edit" size={14} /> Ajustar saldo
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!adjust} onClose={() => setAdjust(null)} title={adjust ? `Ajustar saldo de ${adjust.username}` : ''}>
        {adjust && (
          <>
            <Field label="CANTIDAD (USDT)" hint="Usa un número negativo para debitar.">
              <input className="input" type="number" step="0.01" value={adjust.amount}
                onChange={e => setAdjust(a => ({ ...a, amount: e.target.value }))} placeholder="0.00" />
            </Field>
            <Field label="MOTIVO (queda registrado en auditoría)">
              <input className="input" value={adjust.reason} onChange={e => setAdjust(a => ({ ...a, reason: e.target.value }))} placeholder="Ej: corrección de depósito" />
            </Field>
            <Button className="btn-block" variant="orange" onClick={doAdjust}>Aplicar ajuste</Button>
          </>
        )}
      </Modal>
    </>
  );
}
