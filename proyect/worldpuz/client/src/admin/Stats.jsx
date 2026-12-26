import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { Card, Loader, Empty } from '../components/UI';
import { usdt } from '../format';

// Estadísticas: actividad diaria de la plataforma (14 días) con gráfico de barras.
export default function Stats() {
  const [daily, setDaily] = useState(null);

  useEffect(() => {
    adminApi('/stats/daily?days=14').then(setDaily).catch(() => setDaily([]));
  }, []);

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
        <h3 style={{ fontSize: 15 }}>Usuarios registrados por día</h3>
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
        <h3 style={{ fontSize: 15 }}>Puzzles completados por día</h3>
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
        <h3 style={{ fontSize: 15 }}>Recompensas acreditadas por día (USDT)</h3>
        <div className="chart">
          {daily.map(d => (
            <div className="chart-col" key={d.day} title={`${d.day}: ${usdt(d.rewards)}`}>
              <div className="chart-bar o" style={{ height: `${(d.rewards / maxRew) * 100}%` }} />
              <span className="chart-day">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3 style={{ fontSize: 15 }}>Detalle diario</h3>
        <div className="table-wrap">
          <table className="mini-table">
            <thead><tr><th>Día</th><th>Registros</th><th>Puzzles</th><th>Recompensas</th><th>Depósitos</th><th>Retiros</th></tr></thead>
            <tbody>
              {daily.map(d => (
                <tr key={d.day}>
                  <td><b>{d.day}</b></td>
                  <td>{d.registrations}</td>
                  <td>{d.puzzles}</td>
                  <td style={{ color: 'var(--green)', fontWeight: 800 }}>{usdt(d.rewards)}</td>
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
