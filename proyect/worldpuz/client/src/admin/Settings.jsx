import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { Card, Button, Field, Empty, Modal, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { dateTime } from '../format';

// Ajustes: comisiones, límites, redes de pago, anuncios de la comunidad y auditoría.
export default function Settings() {
  const { toast } = useAdmin();
  const [tab, setTab] = useState('general');
  const [cfg, setCfg] = useState(null);
  const [anns, setAnns] = useState(null);
  const [audit, setAudit] = useState(null);
  const [annModal, setAnnModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    adminApi('/settings').then(setCfg).catch(() => setCfg({}));
    adminApi('/settings/announcements').then(setAnns).catch(() => setAnns([]));
    adminApi('/audit-logs?limit=80').then(setAudit).catch(() => setAudit([]));
  };
  useEffect(load, []);

  const set = (k) => (e) => setCfg(c => ({ ...c, [k]: e.target.value }));
  const setNetworkItem = (listKey, idx, field, value) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list[idx] = { ...list[idx], [field]: value };
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const addNetworkItem = (listKey) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list.push(listKey === 'deposit_networks'
        ? { key: 'RED' + (list.length + 1), name: 'Nueva red', address: '', feeNote: '' }
        : { key: 'RED' + (list.length + 1), name: 'Nueva red' });
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const removeNetworkItem = (listKey, idx) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list.splice(idx, 1);
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const payMethods = () => {
    try { return JSON.parse(cfg.payment_methods || '[]'); } catch { return []; }
  };
  const setPaymentItem = (idx, field, value) => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list[idx] = { ...list[idx], [field]: value };
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };
  const addPaymentItem = () => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list.push({ key: 'metodo' + (list.length + 1), name: 'Nuevo método', details: '', active: 1 });
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };
  const removePaymentItem = (idx) => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list.splice(idx, 1);
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      await adminApi('/settings', { method: 'PUT', body: cfg });
      toast('Ajustes guardados y registrados en auditoría');
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const saveAnn = async () => {
    try {
      await adminApi('/settings/announcements', { method: 'POST', body: annModal });
      toast('Anuncio publicado');
      setAnnModal(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  if (!cfg || !anns || !audit) return <Loader />;
  const depositNets = JSON.parse(cfg.deposit_networks || '[]');
  const withdrawNets = JSON.parse(cfg.withdraw_networks || '[]');

  return (
    <>
      <div className="page-head">
        <h2>Ajustes</h2>
        <p>Parámetros de la plataforma, redes de pago, comunidad y registro de auditoría.</p>
      </div>
      <div className="filters">
        {[['general', 'General y bonos'], ['networks', 'Billeteras y redes'], ['payments', 'Métodos de pago'], ['anns', 'Comunidad'], ['audit', 'Auditoría']].map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'general' && (
        <Card className="card-glow">
          <div className="form-row">
            <Field label="DEPÓSITO MÍNIMO (USDT)"><input className="input" type="number" step="0.01" value={cfg.min_deposit_usdt} onChange={set('min_deposit_usdt')} /></Field>
            <Field label="RETIRO MÍNIMO (USDT)"><input className="input" type="number" step="0.01" value={cfg.min_withdrawal_usdt} onChange={set('min_withdrawal_usdt')} /></Field>
          </div>
          <div className="form-row">
            <Field label="COMISIÓN DE RETIRO (%)"><input className="input" type="number" step="0.1" value={cfg.withdrawal_fee_pct} onChange={set('withdrawal_fee_pct')} /></Field>
            <Field label="HORA DE REINICIO DIARIO (UTC)"><input className="input" type="number" min="0" max="23" value={cfg.daily_reset_hour_utc} onChange={set('daily_reset_hour_utc')} /></Field>
          </div>
          <div className="form-row">
            <Field label="PUZZLES GRATUITOS DIARIOS (SIN PLAN)"><input className="input" type="number" min="0" value={cfg.free_daily_puzzles} onChange={set('free_daily_puzzles')} /></Field>
            <Field label="TIEMPO MÍNIMO DE PARTIDA (S)" hint="Antifraude: partidas más rápidas se rechazan"><input className="input" type="number" min="0" value={cfg.min_game_seconds} onChange={set('min_game_seconds')} /></Field>
          </div>
          <div className="form-row">
            <Field label="BONO POR REGISTRO (USDT)"><input className="input" type="number" step="0.01" value={cfg.bonus_registration_usdt} onChange={set('bonus_registration_usdt')} /></Field>
            <Field label="LIBERACIÓN DEL BONO DE REGISTRO">
              <select className="input" value={cfg.bonus_registration_release} onChange={set('bonus_registration_release')}>
                <option value="on_first_plan">Al comprar el primer plan</option>
                <option value="immediate">Inmediato al registrarse</option>
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="BONO POR PRIMER PLAN (%)"><input className="input" type="number" step="0.5" value={cfg.bonus_first_plan_pct} onChange={set('bonus_first_plan_pct')} /></Field>
            <Field label="COMISIÓN POR ACTIVIDAD DE REFERIDOS (%)"><input className="input" type="number" step="0.5" value={cfg.commission_puzzle_pct} onChange={set('commission_puzzle_pct')} /></Field>
          </div>
          <div className="form-row">
            <Field label="URL DEL SITIO (ENLACES DE INVITACIÓN)"><input className="input" value={cfg.site_url} onChange={set('site_url')} /></Field>
            <Field label="CORREO DE SOPORTE"><input className="input" value={cfg.support_email} onChange={set('support_email')} /></Field>
          </div>
          <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar ajustes'}</Button>
        </Card>
      )}

      {tab === 'networks' && (
        <>
          <Card className="card-glow">
            <h3 style={{ fontSize: 15 }}>Redes de DEPÓSITO — direcciones de tus billeteras</h3>
            <small style={{ display: 'block', marginBottom: 10, color: 'var(--muted)' }}>
              Estas son las direcciones donde los usuarios envían USDT. Verifica cada dirección antes de guardar: los envíos a una dirección errónea no se pueden recuperar.
            </small>
            {depositNets.map((n, i) => (
              <div key={i} className="net-editor">
                <div className="form-row">
                  <Field label="RED"><input className="input" value={n.name} onChange={e => setNetworkItem('deposit_networks', i, 'name', e.target.value)} /></Field>
                  <Field label="CLAVE" hint="Identificador interno (TRC20, BEP20…)"><input className="input" value={n.key} onChange={e => setNetworkItem('deposit_networks', i, 'key', e.target.value)} /></Field>
                </div>
                <Field label="DIRECCIÓN DE LA BILLETERA"><input className="input mono" value={n.address} onChange={e => setNetworkItem('deposit_networks', i, 'address', e.target.value)} /></Field>
                <Field label="COMISIÓN DE RED (NOTA)"><input className="input" value={n.feeNote || ''} onChange={e => setNetworkItem('deposit_networks', i, 'feeNote', e.target.value)} /></Field>
                <div className="actions-row">
                  <Button variant="danger" onClick={() => removeNetworkItem('deposit_networks', i)}><Icon name="trash" size={12} /> Quitar red</Button>
                </div>
              </div>
            ))}
            <div className="actions-row" style={{ marginBottom: 10 }}>
              <Button variant="soft" onClick={() => addNetworkItem('deposit_networks')}><Icon name="plus" size={13} /> Añadir red de depósito</Button>
            </div>
            <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>Guardar billeteras y redes</Button>
          </Card>
          <Card>
            <h3 style={{ fontSize: 15 }}>Redes de RETIRO disponibles</h3>
            {withdrawNets.map((n, i) => (
              <div key={i} className="net-editor">
                <div className="form-row">
                  <Field label="NOMBRE DE LA RED"><input className="input" value={n.name} onChange={e => setNetworkItem('withdraw_networks', i, 'name', e.target.value)} /></Field>
                  <Field label="CLAVE"><input className="input" value={n.key} onChange={e => setNetworkItem('withdraw_networks', i, 'key', e.target.value)} /></Field>
                </div>
                <div className="actions-row">
                  <Button variant="danger" onClick={() => removeNetworkItem('withdraw_networks', i)}><Icon name="trash" size={12} /> Quitar</Button>
                </div>
              </div>
            ))}
            <div className="actions-row" style={{ marginBottom: 10 }}>
              <Button variant="soft" onClick={() => addNetworkItem('withdraw_networks')}><Icon name="plus" size={13} /> Añadir red de retiro</Button>
            </div>
            <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>Guardar redes de retiro</Button>
          </Card>
        </>
      )}

      {tab === 'payments' && (
        <Card className="card-glow">
          <h3 style={{ fontSize: 15 }}>Métodos de pago aceptados</h3>
          <small style={{ display: 'block', marginBottom: 10, color: 'var(--muted)' }}>
            Se muestran a los usuarios en la pantalla de Depósitos: billeteras propias, Binance Pay, transferencias, etc.
          </small>
          {payMethods().map((m, i) => (
            <div key={i} className="net-editor">
              <div className="form-row">
                <Field label="NOMBRE DEL MÉTODO"><input className="input" value={m.name} onChange={e => setPaymentItem(i, 'name', e.target.value)} /></Field>
                <Field label="CLAVE"><input className="input" value={m.key} onChange={e => setPaymentItem(i, 'key', e.target.value)} /></Field>
              </div>
              <Field label="DETALLES / INSTRUCCIONES"><textarea className="input" style={{ minHeight: 60 }} value={m.details} onChange={e => setPaymentItem(i, 'details', e.target.value)} /></Field>
              <div className="actions-row" style={{ alignItems: 'center' }}>
                <Button variant={m.active ? 'success' : 'soft'} onClick={() => setPaymentItem(i, 'active', m.active ? 0 : 1)}>
                  {m.active ? 'Visible para usuarios' : 'Oculto'}
                </Button>
                <Button variant="danger" onClick={() => removePaymentItem(i)}><Icon name="trash" size={12} /> Quitar</Button>
              </div>
            </div>
          ))}
          <div className="actions-row" style={{ marginBottom: 10 }}>
            <Button variant="soft" onClick={() => addPaymentItem()}><Icon name="plus" size={13} /> Añadir método de pago</Button>
          </div>
          <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>Guardar métodos de pago</Button>
        </Card>
      )}

      {tab === 'anns' && (
        <>
          <div className="filters">
            <Button variant="primary" onClick={() => setAnnModal({ title: '', body: '', kind: 'news' })}>
              <Icon name="plus" size={14} /> Nueva publicación
            </Button>
          </div>
          {anns.length === 0 ? <Empty icon="globe" title="Sin publicaciones" /> : anns.map(a => (
            <Card key={a.id} style={{ opacity: a.active ? 1 : 0.55 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                <span className="badge st-closed">{a.kind}</span>
                <b>{a.title}</b>
                <small style={{ marginLeft: 'auto' }}>{dateTime(a.createdAt)}</small>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>{a.body}</p>
              <div className="actions-row">
                <Button variant={a.active ? 'danger' : 'success'} onClick={async () => {
                  await adminApi(`/settings/announcements/${a.id}/toggle`, { method: 'POST' }); load();
                }}>{a.active ? 'Ocultar' : 'Publicar'}</Button>
                <Button variant="soft" onClick={async () => {
                  if (!confirm(`¿Eliminar "${a.title}"?`)) return;
                  await adminApi(`/settings/announcements/${a.id}`, { method: 'DELETE' }); load();
                }}><Icon name="trash" size={13} /> Eliminar</Button>
              </div>
            </Card>
          ))}
        </>
      )}

      {tab === 'audit' && (
        <Card>
          <h3 style={{ fontSize: 15 }}>Registro de auditoría administrativa</h3>
          {audit.length === 0 ? <Empty icon="shield" title="Sin registros" /> : (
            <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
              <table className="mini-table">
                <thead><tr><th>Fecha</th><th>Admin</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
                <tbody>
                  {audit.map(a => (
                    <tr key={a.id}>
                      <td><small>{dateTime(a.createdAt)}</small></td>
                      <td><b>{a.adminName}</b></td>
                      <td><span className="badge st-closed">{a.action}</span></td>
                      <td><small>{a.entity}{a.entityId ? ` #${a.entityId}` : ''}</small></td>
                      <td><small style={{ wordBreak: 'break-all' }}>{a.details}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={!!annModal} onClose={() => setAnnModal(null)} title="Nueva publicación para la comunidad" wide>
        {annModal && (
          <>
            <Field label="TIPO">
              <select className="input" value={annModal.kind} onChange={e => setAnnModal(a => ({ ...a, kind: e.target.value }))}>
                <option value="news">Noticia</option>
                <option value="announcement">Anuncio</option>
                <option value="update">Novedad</option>
                <option value="official">Comunicado oficial</option>
              </select>
            </Field>
            <Field label="TÍTULO"><input className="input" value={annModal.title} onChange={e => setAnnModal(a => ({ ...a, title: e.target.value }))} /></Field>
            <Field label="CONTENIDO"><textarea className="input" style={{ minHeight: 120 }} value={annModal.body} onChange={e => setAnnModal(a => ({ ...a, body: e.target.value }))} /></Field>
            <Button className="btn-block" variant="primary" onClick={saveAnn}>Publicar</Button>
          </>
        )}
      </Modal>
    </>
  );
}
