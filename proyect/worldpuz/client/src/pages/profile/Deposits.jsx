import React, { useCallback, useEffect, useState } from 'react';
import { get, upload } from '../../api';
import { useChanges } from '../../live';
import { inTelegram, onlyAllowed } from '../../telegram';
import { useApp } from '../../context/AppContext';
import { Button, CopyButton, Empty, Field, Loader, PageHead } from '../../components/UI';
import { dateTime, usdt } from '../../format';

const STATUS = { pending: 'Por revisar', approved: 'Aprobado', rejected: 'Rechazado' };

export default function Deposits() {
  const { toast } = useApp();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState(null);
  const [network, setNetwork] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback((quiet) => {
    setError(null);
    get('/wallet/deposit-info').then(all => {
      const d = { ...all, networks: onlyAllowed(all.networks), paymentMethods: inTelegram ? [] : all.paymentMethods };
      setInfo(d);
      const keys = [...d.networks.map(x => x.key), ...d.paymentMethods.map(m => `pago:${m.key}`)];
      setNetwork(n => (keys.includes(n) ? n : keys[0] || '')); }).catch(e => { if (quiet !== true) setError(e.message); });
    get('/wallet/deposits').then(setHistory).catch(() => setHistory(h => h || []));
  }, []);
  useEffect(() => load(), [load]);
  useChanges(['me', 'settings'], load);

  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!fd.get('proof')?.size) fd.delete('proof');
    if (!fd.get('txid').trim() && !fd.get('proof')) return toast('Escribe el hash (TXID) o adjunta el comprobante', 'err');
    setBusy(true);
    try {
      const out = await upload('/wallet/deposits', fd);
      toast(out.message);
      form.reset();
      load();
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };

  if (error) return <Empty icon="info" title="No se pudieron cargar los depósitos" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!info) return <Loader />;
  const net = info.networks.find(n => n.key === network);
  const method = info.paymentMethods.find(m => `pago:${m.key}` === network);

  return (
    <>
      <PageHead title="Depósitos">Haz el envío y regístralo aquí. El equipo lo revisa y suma el saldo a tu cuenta.</PageHead>

      {info.networks.length + info.paymentMethods.length === 0 ? (
        <Empty icon="deposit" title="Los depósitos todavía no están activos" hint="No envíes dinero todavía. Cuando se activen, verás aquí la dirección." />
      ) : (
        <form className="card" onSubmit={submit}>
          <Field label="Forma de pago">
            <select className="input" name="network" value={network} onChange={e => setNetwork(e.target.value)} required>
              {info.networks.map(n => <option key={n.key} value={n.key}>USDT por {n.name}</option>)}
              {info.paymentMethods.map(m => <option key={m.key} value={`pago:${m.key}`}>{m.name}</option>)}
            </select>
          </Field>
          {net && (
            <div className="field">
              <span className="field-label">Envía solo USDT por {net.name} a esta dirección</span>
              <div className="address"><code>{net.address}</code><CopyButton text={net.address} /></div>
              {net.feeNote && <span className="field-hint">Comisión aproximada de la red: {net.feeNote}</span>}
            </div>
          )}
          {method && (
            <div className="field">
              <span className="field-label">Datos para pagar por {method.name}</span>
              <div className="address"><span style={{ whiteSpace: 'pre-wrap', flex: '1 1 200px', overflowWrap: 'anywhere' }}>{method.details}</span><CopyButton text={method.details} /></div>
            </div>
          )}
          <Field label="Cantidad enviada (USDT)" hint={`Mínimo ${usdt(info.minDeposit)} USDT`}>
            <input className="input" name="amount" type="number" min={info.minDeposit} step="0.01" inputMode="decimal" required />
          </Field>
          <Field label={net ? 'Hash de la transacción (TXID)' : 'Referencia del pago'} hint={net ? 'Lo encuentras en el detalle del envío de tu billetera' : 'El número o código que te dio el pago'}><input className="input" name="txid" autoComplete="off" /></Field>
          <Field label="Comprobante (imagen o PDF)" hint="Hace falta el hash o el comprobante. Máximo 3 MB."><input className="input" name="proof" type="file" accept="image/*,.pdf" /></Field>
          <Button className="btn-block" disabled={busy}>{busy ? 'Enviando…' : 'Registrar depósito'}</Button>
        </form>
      )}

      <section className="card">
        <h2>Tus depósitos</h2>
        {!history ? <Loader /> : history.length === 0 ? <Empty icon="deposit" title="Sin depósitos" /> : (
          <ul className="rows">
            {history.map(d => (
              <li key={d.id}><span className="grow"><b>{usdt(d.amount)} USDT</b><small>{d.network}, {dateTime(d.createdAt)}{d.note ? `. ${d.note}` : ''}</small></span><span className={`badge st-${d.status}`}>{STATUS[d.status]}</span></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
