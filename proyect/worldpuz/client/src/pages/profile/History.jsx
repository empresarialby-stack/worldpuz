import React, { useEffect, useState } from 'react';
import { get } from '../../api';
import { Card, Tabs, Empty, Button } from '../../components/UI';
import Icon from '../../components/Icons';
import { usdt, dateTime } from '../../format';

// Historial de acciones: todos los movimientos de la cuenta con filtros.
const FILTERS = [
  { key: '', label: 'Todo' },
  { key: 'puzzle_reward', label: 'Recompensas' },
  { key: 'puzzle_bonus', label: 'Bonos de puzzle' },
  { key: 'daily_profit', label: 'Ganancia diaria' },
  { key: 'referral_bonus', label: 'Bonos de referidos' },
  { key: 'plan_purchase', label: 'Compras de planes' },
  { key: 'deposit', label: 'Depósitos' },
  { key: 'withdrawal', label: 'Retiros' }
];

const LABELS = {
  deposit: 'Depósito', withdrawal: 'Retiro', plan_purchase: 'Compra de plan',
  puzzle_reward: 'Recompensa de puzzle', puzzle_bonus: 'Bono de puzzle',
  daily_profit: 'Ganancia diaria', referral_bonus: 'Bono por referido', admin_adjustment: 'Ajuste administrativo'
};

export default function History() {
  const [type, setType] = useState('');
  const [txs, setTxs] = useState(null);

  useEffect(() => {
    setTxs(null);
    get(`/wallet/transactions?limit=100${type ? `&type=${type}` : ''}`)
      .then(d => setTxs(d.transactions))
      .catch(() => setTxs([]));
  }, [type]);

  return (
    <>
      <div className="page-head">
        <h2>Historial de acciones</h2>
        <p>Todos los movimientos de tu cuenta: puzzles, recompensas, depósitos, retiros, planes y bonos.</p>
      </div>
      <Tabs tabs={FILTERS} active={type} onChange={setType} />
      <Card>
        {!txs ? <Empty title="Cargando…" /> : txs.length === 0 ? (
          <Empty icon="history" title="No hay registros de este tipo" />
        ) : txs.map(t => {
          const earning = t.amount >= 0;
          return (
            <div className="tx-row" key={t.id}>
              <span className={`tx-icon ${earning ? 'plus' : 'minus'}`}>
                <Icon name={earning ? 'cash' : 'withdraw'} size={16} />
              </span>
              <div className="tx-info">
                <b>{LABELS[t.type] || t.type}</b>
                <span>{t.description} · {dateTime(t.createdAt)}</span>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={`tx-amount ${earning ? 'plus' : 'minus'}`}>{earning ? '+' : ''}{usdt(t.amount)}</div>
                <small style={{ fontSize: 10.5 }}>saldo: {usdt(t.balanceAfter)}</small>
              </div>
            </div>
          );
        })}
      </Card>
    </>
  );
}
