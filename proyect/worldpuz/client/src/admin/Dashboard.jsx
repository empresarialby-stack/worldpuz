import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { Card, Loader, Empty } from '../components/UI';
import Icon from '../components/Icons';
import { usdt } from '../format';

// Panel general: KPIs de toda la plataforma.
export default function Dashboard() {
  const [data, setData] = useState(null);
  useEffect(() => { adminApi('/stats/overview').then(setData).catch(() => setData({})); }, []);

  if (!data) return <Loader />;
  const kpis = [
    { label: 'Usuarios registrados', value: data.users, cls: 'neon' },
    { label: 'Usuarios activos', value: data.usersActive },
    { label: 'Nuevos (7 días)', value: data.usersNew7d },
    { label: 'Planes activos', value: data.activePlans, cls: 'neon' },
    { label: 'Puzzles completados', value: data.puzzlesCompleted },
    { label: 'Recompensas acreditadas', value: usdt(data.rewardsCredited), cls: 'neon' },
    { label: 'Depósitos aprobados', value: usdt(data.depositsApproved) },
    { label: 'Depósitos pendientes', value: data.depositsPending, cls: 'orange' },
    { label: 'Retiros completados', value: usdt(data.withdrawalsCompleted) },
    { label: 'Retiros por revisar', value: data.withdrawalsPending, cls: 'orange' },
    { label: 'Referidos', value: data.referrals },
    { label: 'Bonos de referidos pagados', value: usdt(data.referralBonusesPaid) },
    { label: 'Tickets abiertos', value: data.openTickets, cls: 'orange' }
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
      <div className="kpi-grid">
        {kpis.map(k => (
          <div className="kpi" key={k.label}>
            <b className={k.cls || ''}>{k.value ?? '—'}</b>
            <span>{k.label}</span>
          </div>
        ))}
      </div>
      <Card style={{ marginTop: 12 }}>
        <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="shield" size={16} /> Recordatorios de puesta en producción</h3>
        <ul style={{ color: 'var(--muted)', fontSize: 13.5, paddingLeft: 20, margin: '6px 0' }}>
          <li>Configura las <b>direcciones reales de depósito</b> y las redes en Ajustes.</li>
          <li>Cambia la contraseña del administrador (variables <b>ADMIN_USERNAME</b> / <b>ADMIN_PASSWORD</b> y <b>JWT_SECRET</b>).</li>
          <li>Las ganancias son parámetros ilustrativos: define un modelo económico sostenible antes de habilitar pagos reales.</li>
          <li>Para producción a gran escala migra la base de datos a PostgreSQL (ver README).</li>
        </ul>
      </Card>
    </>
  );
}
