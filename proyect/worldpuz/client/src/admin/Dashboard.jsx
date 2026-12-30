import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useLive } from './live';
import { Card, Loader, Empty } from '../components/UI';
import Icon from '../components/Icons';
import { Link } from 'react-router-dom';
import { cpz, usdt } from '../format';

// Panel general: KPIs de toda la plataforma.
export default function Dashboard() {
  const [data, setData] = useState(null);
  const load = () => { adminApi('/stats/overview').then(setData).catch(() => setData(d => d || {})); };
  useEffect(load, []);
  useLive(null, load);

  if (!data) return <Loader />;
  const kpis = [
    { label: 'Usuarios registrados', value: data.users },
    { label: 'Usuarios activos', value: data.usersActive },
    { label: 'Nuevos (7 días)', value: data.usersNew7d },
    { label: 'Planes activos', value: data.activePlans },
    { label: 'Puzzles completados', value: data.puzzlesCompleted },
    { label: 'CPZ repartidos', value: cpz(data.rewardsCredited) },
    { label: 'CPZ en manos de usuarios', value: cpz(data.coinsHeld) },
    { label: 'USDT que deberías si todos retiraran hoy', value: usdt(data.owedUsdt), cls: 'hot' },
    { label: 'Tiradas de ruleta', value: data.spins },
    { label: 'Depósitos aprobados (USDT)', value: usdt(data.depositsApproved) },
    { label: 'Depósitos pendientes', value: data.depositsPending, cls: 'hot' },
    { label: 'Retiros aprobados (USDT)', value: usdt(data.withdrawalsCompleted) },
    { label: 'Retiros por revisar', value: data.withdrawalsPending, cls: 'hot' },
    { label: 'Referidos', value: data.referrals },
    { label: 'Tickets abiertos', value: data.openTickets, cls: 'hot' }
  ];

  return (
    <>
      <div className="page-head">
        <h2>Panel general</h2>
        <p>Estado actual de Worldpuz: usuarios, actividad, finanzas y pendientes de revisión.</p>
      </div>
      {!data.users && data.users !== undefined ? (
        <Empty icon="chart" title="Sin datos todavía" hint="Cuando la plataforma tenga actividad aparecerán las métricas." />
      ) : null}
      {sessionStorage.getItem('worldpuz_default_password') === '1' && (
        <div className="warn" role="alert"><Icon name="lock" size={20} /><p><b>Tu contraseña es la inicial y está publicada en el repositorio.</b> Cámbiala en Ajustes, sección Seguridad.</p></div>
      )}
      <div className="kpi-grid">
        {kpis.map(k => (
          <div className="kpi" key={k.label}>
            <b className={k.cls || ''}>{k.value ?? '—'}</b>
            <span>{k.label}</span>
          </div>
        ))}
      </div>
      <Card>
        <h3>Antes de abrir al público</h3>
        <ul className="rows">
          <li><span className="grow">Cambia la contraseña de administrador si sigues usando la inicial.</span><Link to="/admin/settings">Ajustes</Link></li>
          <li><span className="grow">Pon tus direcciones de billetera y abre los depósitos.</span><Link to="/admin/finance?tab=setup">Depósitos</Link></li>
          <li><span className="grow">Revisa cuánto devuelve cada plan sobre su precio.</span><Link to="/admin/plans">Planes</Link></li>
        </ul>
      </Card>
    </>
  );
}
