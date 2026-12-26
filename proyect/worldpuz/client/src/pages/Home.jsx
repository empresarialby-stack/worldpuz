import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { get } from '../api';
import TopBar from '../components/TopBar';
import ActivityFeed from '../components/ActivityFeed';
import Ranking from '../components/Ranking';
import { Card, Progress } from '../components/UI';
import Icon from '../components/Icons';
import { usdt } from '../format';

// Inicio: presentación de Worldpuz, actividad en vivo, ranking y estadísticas personales.
export default function Home() {
  const { user, wallet, refreshWallet, gameStatus, refreshGameStatus } = useHomeData();
  const nav = useNavigate();

  return (
    <div className="app-shell">
      <TopBar />

      <section className="hero">
        <svg className="hero-deco" style={{ right: -18, top: 14, animation: 'floatY 5s ease-in-out infinite' }} width="74" height="74" viewBox="0 0 64 64">
          <path d="M14 8h12c-1.5 4 1 8 6 8s7.5-4 6-8h12v14c4-1.5 8 1 8 6s-4 7.5-8 6v14H36c1.5 4-1 8-6 8s-7.5-4-6-8H14V36c4 1.5 8-1 8-6s-4-7.5-8-6V8z" fill="rgba(34,224,107,0.25)" />
        </svg>
        <svg className="hero-deco" style={{ left: -14, bottom: 10, animation: 'floatY 6s ease-in-out infinite reverse' }} width="52" height="52" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(74,168,255,0.4)" strokeWidth="3" strokeDasharray="8 7" />
        </svg>
        <span className="hero-badge"><Icon name="fire" size={13} filled /> UNIVERSO WORLDPUZ</span>
        <h1 className="hero-title">
          RESUELVE <span className="neon">PUZZLES DE CRIPTOMONEDAS</span> Y DESCUBRE EL UNIVERSO DE WORLDPUZ
        </h1>
        <p className="hero-sub">Completa desafíos, consigue recompensas, invita amigos y escala posiciones en la comunidad</p>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={() => nav('/play')}>
            <Icon name="puzzle" size={17} filled /> Comenzar a jugar
          </button>
          <button className="btn btn-ghost" onClick={() => nav('/plans')}>
            <Icon name="card" size={16} /> Ver planes
          </button>
        </div>
      </section>

      <ActivityFeed />

      <h3 className="section-title"><Icon name="trophy" size={17} /> Ranking de los 10 primeros</h3>
      <Card><Ranking /></Card>

      <h3 className="section-title"><Icon name="chart" size={17} /> Tus estadísticas</h3>
      <div className="stats-grid">
        <div className="stat-tile">
          <div className="stat-value">{usdt(gameStatus?.earnedToday || 0)}</div>
          <div className="stat-label">Ganancias de hoy (USDT)</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value white">{gameStatus?.completedToday ?? 0}/{gameStatus?.quota ?? '—'}</div>
          <div className="stat-label">Puzzles completados hoy</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value white">{gameStatus?.remaining ?? 0}</div>
          <div className="stat-label">Puzzles restantes hoy</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value white">{wallet ? usdt(wallet.available) : '0.00'}</div>
          <div className="stat-label">Saldo disponible (USDT)</div>
        </div>
      </div>

      <Card className="goal-card">
        <GoalProgress />
      </Card>
    </div>
  );
}

// Progreso hacia la meta mínima de retiro (configurable en el panel admin).
function GoalProgress() {
  const [cfg, setCfg] = useState(null);
  const { wallet } = useApp();
  useEffect(() => { get('/config').then(setCfg).catch(() => {}); }, []);
  const goal = cfg?.minWithdrawal ?? 10;
  const avail = wallet?.available ?? 0;
  return (
    <>
      <div className="goal-head">
        <span>Meta de retiro: <b style={{ color: 'var(--text)' }}>{usdt(goal)} USDT</b> ({cfg?.withdrawalGoalNote || 'TRC-20'})</span>
        <span>{Math.min(100, Math.round((avail / goal) * 100))}%</span>
      </div>
      <Progress value={avail} max={goal} />
      <div className="goal-head" style={{ marginTop: 7 }}>
        <span>Disponible: {usdt(avail)} USDT</span>
        {avail < goal
          ? <span>Faltan {usdt(goal - avail)} USDT</span>
          : <Link to="/profile/withdrawals">¡Ya puedes retirar! →</Link>}
      </div>
    </>
  );
}

// Refresca el estado de juego al entrar al Inicio.
function useHomeData() {
  const ctx = useApp();
  const [gameStatus, setGameStatus] = useState(ctx.gameStatus);
  useEffect(() => {
    let alive = true;
    get('/game/status').then(s => { if (alive) setGameStatus(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => { ctx.refreshWallet(); }, []);
  return { ...ctx, gameStatus, refreshGameStatus: () => {} };
}
