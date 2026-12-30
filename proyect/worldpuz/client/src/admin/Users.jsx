import React, { useEffect, useRef, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateShort, dateTime, money, signed, usdt } from '../format';

// Gestión de usuarios: búsqueda, saldos, planes, suspensión, ajustes y referidos.
export default function Users() {
  const { toast, can } = useAdmin();
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [adjust, setAdjust] = useState(null); // {user, amount, reason}

  const searched = useRef('');
  const load = () => {
    searched.current = q;
    adminApi(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setList).catch(e => { setList([]); toast(e.message, 'err'); });
  };
  useEffect(() => { load(); }, []);
  useLive(['users', 'plans', 'deposits', 'withdrawals', 'swaps'], () => {
    const s = searched.current; // la última búsqueda hecha, no lo que se está escribiendo
    adminApi(`/users${s ? `?q=${encodeURIComponent(s)}` : ''}`).then(setList).catch(() => {});
    if (detail) adminApi(`/users/${detail.id}`).then(d => setDetail(c => (c?.id === d.id ? d : c))).catch(() => {});
  });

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
              <thead><tr><th>ID</th><th>Usuario</th><th>Plan</th><th>CPZ</th><th>USDT</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {list.map(u => (
                  <tr key={u.id}>
                    <td>#{u.id}</td>
                    <td><b>{u.username}</b><br /><small>{u.email}</small></td>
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
              <div className="plan-row"><span>IP de registro</span><b>{detail.registerIp || 'Ninguno'}</b></div>
            </div>

            <h4 style={{ marginTop: 14, fontSize: 14 }}>Planes del usuario</h4>
            {detail.plans.length === 0 ? <small>Ningún plan adquirido.</small> : (
              <div className="table-wrap">
                <table className="mini-table">
                  <thead><tr><th>Plan</th><th>Estado</th><th>Inicio</th><th>Fin</th></tr></thead>
                  <tbody>{detail.plans.map((p, i) => (
                    <tr key={i}><td>{p.name} (N{p.level})</td><td><span className={`badge ${p.status === 'active' ? 'ok' : ''}`}>{{ active: 'Activo', expired: 'Vencido', replaced: 'Sustituido' }[p.status] || p.status}</span></td><td>{dateShort(p.started_at)}</td><td>{dateShort(p.expires_at)}</td></tr>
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
            </div>
          </>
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
