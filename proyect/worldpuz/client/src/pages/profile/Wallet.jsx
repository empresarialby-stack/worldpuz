import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get } from '../../api';
import { useApp } from '../../context/AppContext';
import { Card, Button, Empty } from '../../components/UI';
import Icon from '../../components/Icons';
import { usdt, dateTime } from '../../format';

// Billetera: saldo disponible, pendiente, acumulados y últimos movimientos.
const TX_ICONS = {
  deposit: { icon: 'deposit', sign: 'plus' },
  withdrawal: { icon: 'withdraw', sign: 'minus' },
  plan_purchase: { icon: 'crown', sign: 'minus' },
  puzzle_reward: { icon: 'puzzle', sign: 'plus' },
  puzzle_bonus: { icon: 'star', sign: 'plus' },
  daily_profit: { icon: 'cash', sign: 'plus' },
  referral_bonus: { icon: 'gift', sign: 'plus' },
  admin_adjustment: { icon: 'settings', sign: 'plus' }
};

export default function Wallet() {
  const { wallet, refreshWallet } = useApp();
  const nav = useNavigate();
  const [txs, setTxs] = useState(null);

  useEffect(() => {
    refreshWallet();
    get('/wallet/transactions?limit=15').then(d => setTxs(d.transactions)).catch(() => setTxs([]));
  }, []);

  return (
    <>
      <Card className="card-glow" style={{ textAlign: 'center' }}>
        <small style={{ letterSpacing: 1 }}>SALDO DISPONIBLE</small>
        <div style={{ fontSize: 34, fontWeight: 900, color: 'var(--green)', textShadow: '0 0 24px var(--green-glow)' }}>
          {usdt(wallet?.available)} <small style={{ fontSize: 15 }}>USDT</small>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <Button variant="primary" style={{ flex: 1 }} onClick={() => nav('/profile/deposits')}>
            <Icon name="deposit" size={16} /> Depositar
          </Button>
          <Button variant="soft" style={{ flex: 1 }} onClick={() => nav('/profile/withdrawals')}>
            <Icon name="withdraw" size={16} /> Retirar
          </Button>
        </div>
      </Card>

      <div className="wallet-grid">
        <div className="stat-tile"><div className="stat-value orange">{usdt(wallet?.pending)}</div><div className="stat-label">Saldo pendiente (USDT)</div></div>
        <div className="stat-tile"><div className="stat-value">{usdt(wallet?.totalEarned)}</div><div className="stat-label">Ganancias acumuladas</div></div>
        <div className="stat-tile"><div className="stat-value white">{usdt(wallet?.totalDeposited)}</div><div className="stat-label">Total depositado</div></div>
        <div className="stat-tile"><div className="stat-value white">{usdt(wallet?.totalWithdrawn)}</div><div className="stat-label">Total retirado</div></div>
        <div className="stat-tile" style={{ gridColumn: '1 / -1' }}>
          <div className="stat-value">{usdt(wallet?.totalBonus)}</div><div className="stat-label">Bonificaciones por referidos (USDT)</div>
        </div>
      </div>

      <Card>
        <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="history" size={16} /> Últimos movimientos</h3>
        {!txs ? <Empty title="Cargando…" /> : txs.length === 0 ? (
          <Empty icon="history" title="Sin movimientos todavía" hint="Tus recompensas, depósitos y retiros aparecerán aquí." />
        ) : txs.map(t => {
          const meta = TX_ICONS[t.type] || { icon: 'coin', sign: t.amount >= 0 ? 'plus' : 'minus' };
          return (
            <div className="tx-row" key={t.id}>
              <span className={`tx-icon ${meta.sign}`}><Icon name={meta.icon} size={16} filled={meta.icon === 'puzzle'} /></span>
              <div className="tx-info">
                <b>{t.label}</b>
                <span>{t.description} · {dateTime(t.createdAt)}</span>
              </div>
              <span className={`tx-amount ${t.amount >= 0 ? 'plus' : 'minus'}`}>
                {t.amount >= 0 ? '+' : ''}{usdt(t.amount)}
              </span>
            </div>
          );
        })}
        {txs?.length >= 15 && (
          <Button variant="ghost" style={{ marginTop: 8 }} onClick={() => nav('/profile/history')}>
            Ver historial completo
          </Button>
        )}
      </Card>
    </>
  );
}
