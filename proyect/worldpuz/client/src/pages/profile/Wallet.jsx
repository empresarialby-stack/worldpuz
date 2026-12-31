import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../api';
import { useChanges } from '../../live';
import { useApp } from '../../context/AppContext';
import { Empty, Loader } from '../../components/UI';
import Icon, { CoinMark } from '../../components/Icons';
import { TxList } from './History';
import { cpz, usdt } from '../../format';

// Los dos saldos con sus acciones. También se usa en Mi cuenta.
export function Balances() {
  const { wallet, coin } = useApp();
  return (
    <div className="balances">
      <section className="card bal-coin">
        <small>{coin.name}</small>
        <p className="big"><CoinMark size={34} /> {cpz(wallet?.coins)} <i>{coin.symbol}</i></p>
        <small>Valen {usdt((wallet?.coins || 0) * coin.value)} USDT ahora</small>
        <Link className="btn btn-dark btn-block" to="/profile/swap"><Icon name="swap" size={18} /> Cambiar por USDT</Link>
      </section>
      <section className="card">
        <small>Saldo</small>
        <p className="big">{usdt(wallet?.available)} <i>USDT</i></p>
        <small>{wallet?.pending > 0 ? `${usdt(wallet.pending)} USDT en retiros por revisar` : 'Para comprar planes o retirar'}</small>
        <div className="actions">
          <Link className="btn btn-primary" to="/profile/deposits"><Icon name="deposit" size={18} /> Depositar</Link>
          <Link className="btn btn-soft" to="/profile/withdrawals"><Icon name="withdraw" size={18} /> Retirar</Link>
        </div>
      </section>
    </div>
  );
}

export default function Wallet() {
  const { wallet, coin, refreshMe } = useApp();
  const [txs, setTxs] = useState(null);
  const load = () => { get('/wallet/transactions?limit=12').then(d => setTxs(d.transactions)).catch(() => setTxs(t => t || [])); };
  useEffect(() => { refreshMe(); load(); }, [refreshMe]);
  useChanges(['me'], load);

  return (
    <>
      <Balances />
      <dl className="figures card">
        <div><dt>Monedas ganadas</dt><dd>{cpz(wallet?.totalEarned)} <i>{coin.symbol}</i></dd></div>
        <div><dt>Por referidos</dt><dd>{cpz(wallet?.totalBonus)} <i>{coin.symbol}</i></dd></div>
        <div><dt>Depositado</dt><dd>{usdt(wallet?.totalDeposited)} <i>USDT</i></dd></div>
        <div><dt>Retirado</dt><dd>{usdt(wallet?.totalWithdrawn)} <i>USDT</i></dd></div>
      </dl>
      <section className="card">
        <div className="card-head"><h2>Últimos movimientos</h2><Link to="/profile/history">Ver todos</Link></div>
        {!txs ? <Loader /> : txs.length === 0 ? <Empty icon="history" title="Sin movimientos" hint="Tus premios, depósitos y retiros aparecerán aquí." /> : <TxList items={txs} />}
      </section>
    </>
  );
}
