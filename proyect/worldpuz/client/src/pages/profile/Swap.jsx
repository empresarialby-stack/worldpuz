import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../../api';
import { useChanges } from '../../live';
import { useApp } from '../../context/AppContext';
import { Button, Coins, Empty, Field, Loader, PageHead } from '../../components/UI';
import Icon from '../../components/Icons';
import { cpz, dateTime, rate, usdt } from '../../format';

const floor4 = (n) => Math.floor(n * 1e4 + 1e-6) / 1e4;

export default function Swap() {
  const { wallet, toast, setWallet } = useApp();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback((quiet) => { setError(null); get('/wallet/swap').then(setInfo).catch(e => { if (quiet !== true) setError(e.message); }); }, []);
  useEffect(() => load(), [load]);
  useChanges(['me', 'settings'], load);

  if (error) return <Empty icon="info" title="No se pudo cargar el cambio" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!info) return <Loader />;

  const have = wallet?.coins || 0;
  const { symbol, value } = info.coin;
  const n = Number(amount) || 0;
  const gross = floor4(n * value);
  const fee = Math.ceil(gross * info.feePct * 100 - 1e-6) / 1e4;
  const net = Math.max(0, gross - fee);
  const problem = !amount ? null : n > have ? `Tienes ${cpz(have)} ${symbol}` : n < info.minCoins ? `El mínimo es ${cpz(info.minCoins)} ${symbol}` : net <= 0 ? 'La cantidad es demasiado pequeña' : null;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await post('/wallet/swap', { coins: n, rate: value });
      setWallet(out.wallet);
      toast(`Recibiste ${usdt(out.net)} USDT`);
      setAmount('');
    } catch (err) { toast(err.message, 'err'); }
    load();
    setBusy(false);
  };

  return (
    <>
      <PageHead title="Cambiar monedas">Convierte tus {symbol} en USDT. Después puedes retirarlo o comprar un plan.</PageHead>
      {!info.enabled ? <Empty icon="swap" title="El cambio está cerrado por ahora" hint={`Tus ${symbol} siguen en tu saldo.`} /> : (
        <form className="card swap" onSubmit={submit}>
          <Field label={`Entregas ${symbol}`} hint={`Tienes ${cpz(have)}. Mínimo ${cpz(info.minCoins)}.`}>
            <span className="input-group">
              <input className="input big-input" type="number" inputMode="decimal" min="0" step="0.0001" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" />
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setAmount(String(have))}>Todo</button>
            </span>
          </Field>
          <span className="swap-arrow"><Icon name="arrowUp" size={18} /></span>
          <div className="field"><span className="field-label">Recibes USDT</span><output className="input big-input">{usdt(net)}</output></div>
          <dl className="lines">
            <div><dt>Valor</dt><dd>1 {symbol} = {rate(value)} USDT</dd></div>
            <div><dt>Comisión</dt><dd>{info.feePct > 0 ? `${info.feePct} % (${usdt(fee)} USDT)` : 'Sin comisión'}</dd></div>
          </dl>
          {problem && <p className="error-text" role="alert">{problem}</p>}
          <Button className="btn-lg btn-block" disabled={busy || !n || !!problem}>{busy ? 'Cambiando…' : 'Cambiar'}</Button>
          <p className="muted small center">El cambio es inmediato y no se puede deshacer. Para sacar el dinero, <Link to="/profile/withdrawals">pide un retiro</Link>.</p>
        </form>
      )}
      <section className="card">
        <h2>Tus cambios</h2>
        {info.history.length === 0 ? <Empty icon="swap" title="Todavía no has hecho ninguno" /> : (
          <ul className="rows">
            {info.history.map(h => <li key={h.id}><span className="grow"><Coins value={h.coins} /><small>{dateTime(h.createdAt)}, a {rate(h.rate)} USDT</small></span><b className="plus">+{usdt(h.net)} USDT</b></li>)}
          </ul>
        )}
      </section>
    </>
  );
}
