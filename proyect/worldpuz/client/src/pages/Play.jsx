import React, { useEffect, useState } from 'react';
import { assetUrl } from '../asset';
import { useNavigate } from 'react-router-dom';
import { get } from '../api';
import TopBar from '../components/TopBar';
import { Card, Loader, Empty, Button } from '../components/UI';
import Icon from '../components/Icons';
import { usdt } from '../format';

// Biblioteca de puzzles: SIN niveles ni bloqueos. El botón principal lanza un
// puzzle aleatorio; también puede elegirse una imagen concreta de la galería.
// La recompensa por puzzle es la del plan activo del usuario.
export default function Play() {
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    get('/game/puzzles').then(setData).catch(e => setError(e.message));
  }, []);

  return (
    <div className="app-shell app-shell-wide">
      <TopBar />
      <div className="page-head">
        <h2>Puzzles de criptomonedas</h2>
        <p>Cada partida sale un puzzle aleatorio: la imagen llega casi completa y solo colocas las piezas que faltan.</p>
      </div>

      <Card className="card-glow" style={{ textAlign: 'center' }}>
        <h3 style={{ marginBottom: 4 }}>Tu partida de hoy</h3>
        {!data ? <small>Cargando…</small> : (
          <>
            <div className="play-counters">
              <span className="pill pill-green"><Icon name="check" size={13} /> {data.completedToday} completados</span>
              <span className="pill pill-dark"><Icon name="puzzle" size={13} /> {data.remaining} restantes</span>
              <span className="pill pill-orange"><Icon name="clock" size={13} /> Límite diario: {data.quota}</span>
            </div>
            <div className="reward-pill" style={{ marginTop: 10 }}>
              <Icon name="coin" size={14} />
              {data.rewardSource === 'plan' && data.plan
                ? `Pago por puzzle (${data.plan.name}): +${usdt(data.reward)} USDT`
                : `Pago por puzzle: +${usdt(data.reward)} USDT`}
            </div>
            <Button className="btn-lg" variant="primary" style={{ marginTop: 12 }}
              onClick={() => nav('/play/random')} disabled={data.remaining <= 0}>
              <Icon name="puzzle" size={17} filled /> {data.remaining > 0 ? 'Jugar puzzle aleatorio' : 'Sin puzzles disponibles hoy'}
            </Button>
            <small style={{ display: 'block', marginTop: 8 }}>
              {data.source === 'free'
                ? 'Puzzles gratuitos del día — con un plan tendrás más partidas y mejor pago'
                : 'Cantidad diaria según tu plan activo'}
            </small>
          </>
        )}
      </Card>

      {error && <Empty icon="info" title="No se pudo cargar la biblioteca" hint={error} />}
      {!data && !error && <Loader />}

      {data && (
        <>
          <div className="section-title"><Icon name="image" size={16} /> Biblioteca ({data.puzzles.length})</div>
          <div className="level-grid">
            {data.puzzles.map(p => (
              <div key={p.id} className="level-card" onClick={() => nav(`/play/${p.id}`)}>
                <div className="level-cover">
                  <img src={assetUrl(p.image)} alt={p.name} loading="lazy" />
                </div>
                <div className="level-body">
                  <div className="level-coin">{p.name}</div>
                  <div className="level-meta">
                    <span className="pill pill-dark" style={{ padding: '2px 8px' }}><Icon name="timer" size={11} /> {data.timeSeconds}s</span>
                    <span className="pill pill-dark" style={{ padding: '2px 8px' }}>9 piezas</span>
                  </div>
                  <div className="level-reward">+{usdt(data.reward)}<small style={{ color: 'var(--muted)', fontWeight: 700 }}> por puzzle</small></div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
