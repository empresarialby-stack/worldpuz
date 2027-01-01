import React, { useEffect, useState } from 'react';
import { get } from '../../api';
import { useChanges } from '../../live';
import { Tabs, Empty, Loader, PageHead } from '../../components/UI';
import Icon from '../../components/Icons';
import { dateTime, money, signed } from '../../format';

const FILTERS = [
  { key: '', label: 'Todo' }, { key: 'puzzle_reward', label: 'Puzzles' }, { key: 'task', label: 'Tareas' }, { key: 'streak', label: 'Racha' }, { key: 'roulette', label: 'Ruleta' }, { key: 'ad_task', label: 'Ofertas' }, { key: 'event_prize', label: 'Eventos' }, { key: 'ranking_prize', label: 'Rankings' },
  { key: 'daily_profit', label: 'Monedas diarias' }, { key: 'referral_bonus', label: 'Referidos' }, { key: 'swap', label: 'Cambios' },
  { key: 'plan_purchase', label: 'Planes' }, { key: 'deposit', label: 'Depósitos' }, { key: 'withdrawal_hold', label: 'Retiros' }
];
const ICON = { puzzle_reward: 'puzzle', roulette: 'wheel', task: 'tasks', streak: 'fire', ad_task: 'play', event_prize: 'trophy', ranking_prize: 'trophy', daily_profit: 'crown', plan_purchase: 'crown', referral_bonus: 'gift', swap: 'swap', deposit: 'deposit', admin_adjustment: 'edit' };

export function TxList({ items }) {
  return (
    <ul className="rows">
      {items.map(t => (
        <li key={t.id}>
          <Icon name={ICON[t.type] || (t.amount >= 0 ? 'deposit' : 'withdraw')} size={19} />
          <span className="grow"><b>{t.label}</b><small>{t.description}</small><small>{dateTime(t.createdAt)}</small></span>
          <span className="right fixed"><b className={t.amount >= 0 ? 'plus' : ''}>{signed(t.amount, t.currency)}</b><small>Quedan {money(t.balanceAfter, t.currency)}</small></span>
        </li>
      ))}
    </ul>
  );
}

const url = (type) => `/wallet/transactions?limit=100${type ? `&type=${type}` : ''}`;

export default function History() {
  const [type, setType] = useState('');
  const [txs, setTxs] = useState(null);
  useEffect(() => {
    let alive = true;
    setTxs(null);
    get(url(type)).then(d => alive && setTxs(d.transactions)).catch(() => alive && setTxs([]));
    return () => { alive = false; };
  }, [type]);
  useChanges(['me'], () => {
    get(url(type)).then(d => setTxs(d.transactions)).catch(() => {});
  });
  return (
    <>
      <PageHead title="Historial">Todos los movimientos de tus dos saldos.</PageHead>
      <Tabs tabs={FILTERS} active={type} onChange={setType} />
      <section className="card">{!txs ? <Loader /> : txs.length === 0 ? <Empty icon="history" title="No hay movimientos de este tipo" /> : <TxList items={txs} />}</section>
    </>
  );
}
