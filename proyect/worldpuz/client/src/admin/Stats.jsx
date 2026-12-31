import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useLive } from './live';
import { Card, Loader, Empty } from '../components/UI';
import { cpz, usdt } from '../format';

// Estadísticas: actividad diaria de la plataforma (14 días) con gráfico de barras.
export default function Stats() {
  const [daily, setDaily] = useState(null);

  const load = () => { adminApi('/stats/daily?days=14').then(setDaily).catch(() => setDaily(d => d || [])); };
  useEffect(load, []);
  useLive(['play', 'users', 'deposits', 'withdrawals', 'plans', 'events', 'referrals'], load);

  if (!daily) return <Loader />;
  if (daily.length === 0) return <Empty icon="chart" title="Sin datos" />;

  const maxReg = Math.max(1, ...daily.map(d => d.registrations));
  const maxPuz = Math.max(1, ...daily.map(d => d.puzzles));
  const maxRew = Math.max(1, ...daily.map(d => d.rewards));

  return (
    <>
      <div className="page-head">
        <h2>Estadísticas</h2>
        <p>Actividad diaria de los últimos 14 días.</p>
      </div>

      <Card>
        <h3>Usuarios registrados por día</h3>
        <div className="chart">
          {daily.map(d => (
            <div className="chart-col" key={d.day} title={`${d.day}: ${d.registrations}`}>
              <div className="chart-bar b" style={{ height: `${(d.registrations / maxReg) * 100}%` }} />
              <span className="chart-day">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3>Puzzles completados por día</h3>
        <div className="chart">
          {daily.map(d => (
            <div className="chart-col" key={d.day} title={`${d.day}: ${d.puzzles}`}>
              <div className="chart-bar" style={{ height: `${(d.puzzles / maxPuz) * 100}%` }} />
              <span className="chart-day">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3>Recompensas acreditadas por día (CPZ)</h3>
        <div className="chart">
          {daily.map(d => (
            <div className="chart-col" key={d.day} title={`${d.day}: ${cpz(d.rewards)}`}>
              <div className="chart-bar o" style={{ height: `${(d.rewards / maxRew) * 100}%` }} />
              <span className="chart-day">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3>Detalle diario</h3>
        <div className="table-wrap">
          <table className="mini-table">
            <thead><tr><th>Día</th><th>Registros</th><th>Puzzles</th><th>CPZ</th><th>Depósitos (USDT)</th><th>Retiros (USDT)</th></tr></thead>
            <tbody>
              {daily.map(d => (
                <tr key={d.day}>
                  <td><b>{d.day}</b></td>
                  <td>{d.registrations}</td>
                  <td>{d.puzzles}</td>
                  <td style={{ color: 'var(--accent)', fontWeight: 800 }}>{cpz(d.rewards)}</td>
                  <td>{usdt(d.deposits)}</td>
                  <td>{usdt(d.withdrawals)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
