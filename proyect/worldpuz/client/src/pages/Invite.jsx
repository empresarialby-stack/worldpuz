import React, { useEffect, useState } from 'react';
import { get } from '../api';
import TopBar from '../components/TopBar';
import { Card, CopyButton, Empty } from '../components/UI';
import Icon from '../components/Icons';
import { usdt, dateShort } from '../format';

// Invitar: enlace exclusivo, compartir y panel de referidos con bonos.
const KIND_LABEL = { registration: 'Registro válido', first_plan: 'Primer plan', commission: 'Comisión de actividad' };

export default function Invite() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    get('/referrals').then(setData).catch(e => setError(e.message));
  }, []);

  if (error) return <div className="app-shell"><TopBar /><Empty icon="info" title="Error" hint={error} /></div>;
  if (!data) return <div className="app-shell"><TopBar /><Empty icon="gift" title="Cargando…" /></div>;

  const shareText = `Únete a Worldpuz: resuelve puzzles de criptomonedas y consigue recompensas. Regístrate con mi enlace: ${data.link}`;

  const shareNative = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Worldpuz', text: shareText, url: data.link }); } catch {}
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank');
    }
  };

  return (
    <div className="app-shell">
      <TopBar />
      <div className="page-head">
        <h2>Invita y gana</h2>
        <p>Cada persona que se registre con tu enlace queda asociada a tu cuenta de forma permanente.</p>
      </div>

      <Card className="card-glow">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="link" size={17} /> Tu enlace exclusivo</h3>
        <div className="link-box">{data.link}</div>
        <div style={{ margin: '10px 0 4px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="pill pill-dark">Código: <b style={{ color: 'var(--green)' }}>{data.code}</b></span>
          <CopyButton text={data.link} label="Copiar enlace" />
        </div>
        <div className="share-row">
          <a className="btn btn-success" style={{ flex: 1 }} target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>
            <Icon name="whatsapp" size={17} filled /> WhatsApp
          </a>
          <button className="btn btn-blue" style={{ flex: 1 }} onClick={shareNative}>
            <Icon name="share" size={16} /> Compartir
          </button>
        </div>
      </Card>

      <h3 className="section-title"><Icon name="chart" size={17} /> Tus referidos</h3>
      <div className="ref-stats">
        <div className="stat-tile"><div className="stat-value white">{data.stats.total}</div><div className="stat-label">Total de invitados</div></div>
        <div className="stat-tile"><div className="stat-value white">{data.stats.active}</div><div className="stat-label">Invitados activos</div></div>
        <div className="stat-tile"><div className="stat-value white">{data.stats.withPlan}</div><div className="stat-label">Invitados con plan</div></div>
        <div className="stat-tile"><div className="stat-value">{usdt(data.stats.bonusesCredited)}</div><div className="stat-label">Bonos acumulados (USDT)</div></div>
        <div className="stat-tile"><div className="stat-value orange">{usdt(data.stats.bonusesPending)}</div><div className="stat-label">Bonos pendientes (USDT)</div></div>
        <div className="stat-tile">
          <div className="stat-value white" style={{ fontSize: 13, lineHeight: 1.5 }}>
            +{data.config.commissionPct}% por actividad<br />
            +{data.config.firstPlanPct}% primer plan
          </div>
          <div className="stat-label">Comisiones configuradas</div>
        </div>
      </div>

      <Card>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15 }}><Icon name="users" size={16} /> Tus invitados</h3>
        {data.guests.length === 0 ? (
          <Empty icon="user" title="Todavía no tienes invitados" hint="Comparte tu enlace para empezar a construir tu red." />
        ) : (
          <div className="table-wrap">
            <table className="mini-table">
              <thead><tr><th>Usuario</th><th>Registro</th><th>Puzzles</th><th>Plan</th></tr></thead>
              <tbody>
                {data.guests.map(g => (
                  <tr key={g.id}>
                    <td><b>{g.username}</b></td>
                    <td>{dateShort(g.joinedAt)}</td>
                    <td>{g.puzzles}</td>
                    <td>{g.hasPlan ? <span className="badge st-active">Activo</span> : <span className="badge st-closed">Sin plan</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15 }}><Icon name="gift" size={16} /> Historial de bonificaciones</h3>
        {data.history.length === 0 ? (
          <Empty icon="gift" title="Sin bonificaciones aún" hint="Los bonos se acreditan cuando tus invitados cumplen las condiciones." />
        ) : (
          <div className="table-wrap">
            <table className="mini-table">
              <thead><tr><th>Tipo</th><th>Invitado</th><th>Estado</th><th>Importe</th><th>Fecha</th></tr></thead>
              <tbody>
                {data.history.map(b => (
                  <tr key={b.id}>
                    <td>{KIND_LABEL[b.kind] || b.kind}</td>
                    <td>{b.refereeName}</td>
                    <td><span className={`badge st-${b.status}`}>{b.status === 'credited' ? 'Acreditado' : 'Pendiente'}</span></td>
                    <td style={{ color: 'var(--green)', fontWeight: 800 }}>+{usdt(b.amount)}</td>
                    <td>{dateShort(b.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.config.registrationRelease === 'on_first_plan' && (
          <small style={{ display: 'block', marginTop: 8 }}>
            El bono por registro se libera cuando tu invitado adquiere su primer plan (registro válido).
          </small>
        )}
      </Card>
    </div>
  );
}
