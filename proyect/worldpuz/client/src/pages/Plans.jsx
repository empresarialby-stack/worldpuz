import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../api';
import { useApp } from '../context/AppContext';
import TopBar from '../components/TopBar';
import { Card, Button, Modal, Loader, Empty } from '../components/UI';
import Icon from '../components/Icons';
import { usdt } from '../format';

// Sección Planes: los 15 niveles de membresía (valores editables desde el panel admin).
export default function Plans() {
  const { user, wallet, toast, refreshWallet } = useApp();
  const nav = useNavigate();
  const [plans, setPlans] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => get('/plans').then(setPlans).catch(() => setPlans([]));
  useEffect(() => { load(); }, []);

  const currentLevel = user?.plan?.level || 0;

  const buy = async () => {
    setBusy(true);
    try {
      const out = await post(`/plans/${selected.id}/purchase`);
      toast(`¡Plan ${out.user.plan.name} activado! ${out.user.plan.puzzlesPerDay} puzzles diarios disponibles`);
      setSelected(null);
      refreshWallet();
      load();
    } catch (err) {
      if (err.code === 'INSUFFICIENT_FUNDS') {
        setSelected(null);
        toast('Saldo insuficiente: realiza un depósito primero', 'err');
        nav('/profile/deposits');
      } else {
        toast(err.message, 'err');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell app-shell-wide">
      <TopBar />
      <div className="page-head">
        <h2>Planes de membresía</h2>
        <p>15 niveles con puzzles diarios, ganancia diaria configurada y recompensas por puzzle.</p>
      </div>

      {!plans ? <Loader /> : plans.length === 0 ? (
        <Empty icon="card" title="No hay planes activos" hint="El administrador puede crearlos en el panel de administración." />
      ) : (
        <div className="plans-grid">
          {plans.map(p => {
            const isCurrent = currentLevel === p.level;
            const isDown = currentLevel > p.level;
            return (
              <div key={p.id} className={`plan-card ${isCurrent ? 'plan-current' : ''} ${isDown ? 'plan-locked' : ''}`}>
                <div className="plan-top">
                  <div style={{ display: 'flex', gap: 11, alignItems: 'center' }}>
                    <span className="plan-level-badge">N{p.level}</span>
                    <div>
                      <div className="plan-name">{p.name}</div>
                      <div className="plan-price">{usdt(p.price)} <small>USDT · {p.durationDays} días</small></div>
                    </div>
                  </div>
                  {isCurrent && <span className="badge st-active">Tu plan</span>}
                </div>
                <div className="plan-rows">
                  <div className="plan-row"><span>Ganancia diaria</span><b className="neon">+{usdt(p.dailyProfit)}</b></div>
                  <div className="plan-row"><span>Puzzles diarios</span><b>{p.puzzlesPerDay}</b></div>
                  <div className="plan-row"><span>Recompensa/puzzle</span><b>≈ {usdt(p.rewardPerPuzzle)}</b></div>
                  <div className="plan-row"><span>Duración</span><b>{p.durationDays} días</b></div>
                  <div className="plan-row"><span>Ganancia potencial</span><b className="neon">+{usdt(p.potential)} USDT</b></div>
                  <div className="plan-row"><span>Nivel requerido</span><b>{isDown ? `Tienes N${currentLevel}` : 'Abierto'}</b></div>
                </div>
                <Button
                  className="btn-block"
                  variant={isCurrent ? 'soft' : 'primary'}
                  disabled={isDown || (isCurrent)}
                  onClick={() => setSelected(p)}
                >
                  {isCurrent ? <><Icon name="check" size={15} /> Plan activo</>
                    : isDown ? <><Icon name="lock" size={15} /> Nivel inferior al actual</>
                      : <><Icon name="crown" size={16} /> Adquirir plan</>}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <div className="disclaimer">
        <Icon name="info" size={17} style={{ flex: 'none', marginTop: 2 }} />
        <span>
          Las ganancias mostradas son parámetros ilustrativos y no constituyen rendimientos garantizados.
          Los pagos y recompensas reales se activan junto con un modelo económico sostenible y el cumplimiento
          de los requisitos legales aplicables.
        </span>
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Confirmar compra · ${selected?.name || ''}`}>
        {selected && (
          <>
            <div className="plan-rows">
              <div className="plan-row"><span>Precio</span><b>{usdt(selected.price)} USDT</b></div>
              <div className="plan-row"><span>Saldo disponible</span><b className={wallet?.available >= selected.price ? 'neon' : ''}>{usdt(wallet?.available || 0)} USDT</b></div>
            </div>
            <p><small>Se debitará el precio del plan de tu saldo disponible. Podrás resolver {selected.puzzlesPerDay} puzzles diarios durante {selected.durationDays} días y recibir la ganancia diaria configurada.</small></p>
            <Button className="btn-block" variant="primary" onClick={buy} disabled={busy}>
              {busy ? 'Procesando…' : `Adquirir por ${usdt(selected.price)} USDT`}
            </Button>
          </>
        )}
      </Modal>
    </div>
  );
}
