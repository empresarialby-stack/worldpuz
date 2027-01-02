import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../../api';
import { useChanges } from '../../live';
import { inTelegram, onlyAllowed } from '../../telegram';
import { useApp } from '../../context/AppContext';
import { Button, Empty, Field, Loader, Modal, PageHead } from '../../components/UI';
import { cpz, dateTime, usdt } from '../../format';

const STATUS = { pending: 'Por revisar', reviewing: 'En revisión', approved: 'Aprobado', processing: 'Enviando', completed: 'Completado', rejected: 'Rechazado' };

export default function Withdrawals() {
  const { user, config, wallet, coin, toast, refreshMe } = useApp();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState(null);
  const [amount, setAmount] = useState('');
  const [network, setNetwork] = useState('');
  const [address, setAddress] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback((quiet) => {
    setError(null);
    get('/wallet/withdraw-info').then(all => { const d = { ...all, networks: onlyAllowed(all.networks) }; setInfo(d); setNetwork(n => (d.networks.some(x => x.key === n) ? n : d.networks[0]?.key || '')); }).catch(e => { if (quiet !== true) setError(e.message); });
    get('/wallet/withdrawals').then(setHistory).catch(() => setHistory(h => h || []));
    refreshMe();
  }, [refreshMe]);
  useEffect(() => load(), [load]);
  useChanges(['me', 'settings'], load);

  if (error) return <Empty icon="info" title="No se pudieron cargar los retiros" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!info) return <Loader />;

  const needsGoogle = config?.google?.toWithdraw && !user.googleLinked;
  const have = wallet?.available || 0;
  const n = Number(amount) || 0;
  const fee = Math.round(n * info.feePct * 100) / 1e4;

  const submit = async () => {
    setBusy(true);
    try {
      const out = await post('/wallet/withdrawals', { amount: n, network, address: address.trim() });
      toast(out.message);
      setAmount(''); setAddress('');
      load();
    } catch (e) { toast(e.message, 'err'); }
    setConfirm(false);
    setBusy(false);
  };

  return (
    <>
      <PageHead title="Retiros">Envía tu saldo en USDT a tu propia billetera.</PageHead>
      <dl className="figures card">
        <div><dt>Puedes retirar</dt><dd>{usdt(have)} <i>USDT</i></dd></div>
        <div><dt>Mínimo</dt><dd>{usdt(info.minWithdrawal)} <i>USDT</i></dd></div>
        <div><dt>Comisión</dt><dd>{info.feePct} %</dd></div>
      </dl>
      {wallet?.coins > 0 && have < info.minWithdrawal && <p className="note">Tienes {cpz(wallet.coins)} {coin.symbol}. <Link to="/profile/swap">Cámbialos por USDT</Link> para poder retirarlos.</p>}

      {needsGoogle && <p className="note">Antes de retirar, <Link to="/profile">vincula tu cuenta de Google en tu perfil</Link>.</p>}

      {info.networks.length === 0 ? <Empty icon="withdraw" title={inTelegram ? 'Los retiros desde Telegram todavía no están activos' : 'Los retiros todavía no están activos'} hint="Tu saldo está guardado en tu cuenta." /> : (
      <form className="card" onSubmit={e => { e.preventDefault(); setConfirm(true); }}>
        <Field label="Cantidad (USDT)" hint={n > 0 ? `Recibirás ${usdt(n - fee)} USDT` : undefined}>
          <span className="input-group">
            <input className="input" type="number" min={info.minWithdrawal} max={have} step="0.0001" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required />
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setAmount(String(have))}>Todo</button>
          </span>
        </Field>
        <Field label="Red">
          <select className="input" value={network} onChange={e => setNetwork(e.target.value)} required>{info.networks.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}</select>
        </Field>
        <Field label="Dirección de tu billetera" hint="Comprueba que sea de la misma red. Un envío a otra dirección no se puede recuperar.">
          <input className="input mono" value={address} onChange={e => setAddress(e.target.value)} placeholder={{ TRC20: 'T…', TON: 'UQ…' }[network] || '0x…'} autoComplete="off" spellCheck="false" required />
        </Field>
        <Button className="btn-block" disabled={needsGoogle || have < info.minWithdrawal}>{needsGoogle ? 'Vincula Google para retirar' : have < info.minWithdrawal ? 'Aún no llegas al mínimo' : 'Revisar retiro'}</Button>
      </form>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirma el retiro">
        <dl className="lines">
          <div><dt>Retiras</dt><dd>{usdt(n)} USDT</dd></div>
          <div><dt>Comisión ({info.feePct} %)</dt><dd>{usdt(fee)} USDT</dd></div>
          <div><dt>Recibes</dt><dd><b>{usdt(n - fee)} USDT</b></dd></div>
          <div><dt>Red</dt><dd>{info.networks.find(x => x.key === network)?.name}</dd></div>
          <div><dt>Dirección</dt><dd className="break">{address}</dd></div>
        </dl>
        <p className="muted small">El importe se aparta de tu saldo ahora. Si se rechaza la solicitud, vuelve a tu cuenta. Al pagarse, puede salir en la página pública de pagos con tu nombre recortado y el enlace a la transacción.</p>
        <Button className="btn-block" onClick={submit} disabled={busy}>{busy ? 'Enviando…' : 'Pedir retiro'}</Button>
      </Modal>

      <section className="card">
        <h2>Tus retiros</h2>
        {config?.payments && <p className="muted small"><Link to="/payments">Ver los pagos hechos a todos los usuarios</Link></p>}
        {!history ? <Loader /> : history.length === 0 ? <Empty icon="withdraw" title="Sin retiros" /> : (
          <ul className="rows">
            {history.map(w => (
              <li key={w.id}><span className="grow"><b>{usdt(w.amount)} USDT</b><small>{w.network} a {w.address.slice(0, 6)}…{w.address.slice(-4)}, {dateTime(w.createdAt)}{w.note ? `. ${w.note}` : ''}</small></span><span className={`badge st-${w.status}`}>{STATUS[w.status]}</span></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
