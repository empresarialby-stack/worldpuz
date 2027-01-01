import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateTime, money } from '../format';

const KIND = { registration: 'Registro', valid_guest: 'Invitado válido', first_puzzle: 'Primer puzzle', first_plan: 'Primer plan', commission: 'Comisión de puzzle' };

// Referidos: relaciones, bonos (con liberación manual), configuración y detección de fraude.
export default function Referrals() {
  const { toast } = useAdmin();
  const [data, setData] = useState(null);

  const load = () => adminApi('/referrals').then(setData).catch(e => { toast(e.message, 'err'); setData({ relations: [], bonuses: [], config: {} }); });
  useEffect(() => { load(); }, []);
  useLive(['referrals', 'plans', 'play', 'settings'], () => adminApi('/referrals').then(setData).catch(() => {}));

  const release = async (b) => {
    try {
      await adminApi(`/referrals/bonuses/${b.id}/release`, { method: 'POST' });
      toast(`Bono de ${money(b.amount, b.currency)} liberado para ${b.referrer}`);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  if (!data) return <Loader />;

  return (
    <>
      <div className="page-head">
        <h2>Referidos</h2>
        <p>Relaciones de invitación, bonificaciones y detección de posibles fraudes.</p>
      </div>

      <div className="kpi-grid" style={{ marginBottom: 6 }}>
        <div className="kpi"><b className="hot">{cpz(data.config.registrationBonus)}</b><span>Bono por registro (CPZ)</span></div>
        <div className="kpi"><b>{data.config.firstPlanPct}%</b><span>Bono por primer plan</span></div>
        <div className="kpi"><b>{data.config.commissionPct}%</b><span>Comisión de puzzles con plan</span></div>
        <div className="kpi"><b>{data.config.registrationRelease === 'on_first_plan' ? 'Al primer plan' : 'Inmediato'}</b><span>Liberación del bono de registro</span></div>
      </div>

      <Card>
        <h3><Icon name="gift" size={16} /> Bonificaciones</h3>
        {data.bonuses.length === 0 ? <Empty icon="gift" title="Sin bonificaciones" /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Tipo</th><th>Invitador</th><th>Invitado</th><th>Importe</th><th>Estado</th><th>Fecha</th><th>Acción</th></tr></thead>
              <tbody>
                {data.bonuses.map(b => (
                  <tr key={b.id}>
                    <td>{KIND[b.kind] || b.kind}</td>
                    <td><b>{b.referrer}</b></td>
                    <td>{b.referee}</td>
                    <td style={{ color: 'var(--accent)', fontWeight: 800 }}>{money(b.amount, b.currency)}</td>
                    <td><span className={`badge st-${b.status}`}>{b.status === 'credited' ? 'Acreditado' : 'Pendiente'}</span></td>
                    <td><small>{dateTime(b.createdAt)}</small></td>
                    <td>{b.status === 'pending' && <Button variant="orange" onClick={() => release(b)}>Liberar</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h3>
          <Icon name="shield" size={16} /> Relaciones de referidos
          {data.relations.some(r => r.fraudFlag) && <span className="badge st-rejected">{data.relations.filter(r => r.fraudFlag).length} con IP coincidente</span>}
        </h3>
        {data.relations.length === 0 ? <Empty icon="users" title="Sin referidos registrados" /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Invitador</th><th>Invitado</th><th>Válido</th><th>En el ranking</th><th>Giro</th><th>Con plan</th><th>Fecha</th><th>Alerta antifraude</th></tr></thead>
              <tbody>
                {data.relations.map(r => (
                  <tr key={r.id}>
                    <td><b>{r.referrer}</b></td>
                    <td>{r.referee}</td>
                    <td><span className={`badge ${r.approved ? 'st-active' : ''}`}>{r.approved ? 'Sí' : r.missing.length === 2 ? 'Falta Google y un día completo' : r.missing[0] === 'google' ? 'Falta Google' : 'Falta un día completo'}</span></td>
                    <td><span className={`badge ${r.ranked ? 'st-active' : ''}`}>{r.ranked ? 'Sí' : 'No'}</span></td>
                    <td><span className={`badge ${r.valid ? 'st-active' : ''}`}>{r.valid ? 'Ganado' : `${Math.min(r.days, data.config.validDays)} de ${data.config.validDays} días`}</span></td>
                    <td>{r.hasPlan ? <span className="badge st-active">Sí</span> : <span className="badge st-closed">No</span>}</td>
                    <td><small>{dateTime(r.createdAt)}</small></td>
                    <td>{r.fraudFlag
                      ? <span className="badge st-rejected" title="El invitado se registró desde la misma IP que el invitador">IP coincidente</span>
                      : <span style={{ color: 'var(--muted)' }}>No</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
