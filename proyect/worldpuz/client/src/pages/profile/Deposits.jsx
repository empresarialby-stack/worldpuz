import React, { useCallback, useEffect, useState } from 'react';
import { get, upload } from '../../api';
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

  const load = useCallback(() => {
    setError(null);
    get('/wallet/deposit-info').then(d => { setInfo(d); setNetwork(n => n || d.networks[0]?.key || ''); }).catch(e => setError(e.message));
    get('/wallet/deposits').then(setHistory).catch(() => setHistory([]));
  }, []);
  useEffect(load, [load]);

  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!fd.get('proof')?.size) fd.delete('proof');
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

  return (
    <>
      <PageHead title="Depósitos">Envía USDT desde tu billetera y registra aquí el envío. El equipo lo revisa y suma el saldo a tu cuenta.</PageHead>

      {info.networks.length === 0 ? (
        <Empty icon="deposit" title="Los depósitos todavía no están activos" hint="No envíes dinero todavía. Cuando se activen, verás aquí la dirección." />
      ) : (
        <form className="card" onSubmit={submit}>
          <Field label="Red">
            <select className="input" name="network" value={network} onChange={e => setNetwork(e.target.value)} required>
              {info.networks.map(n => <option key={n.key} value={n.key}>{n.name}</option>)}
            </select>
          </Field>
          {net && (
            <div className="field">
              <span className="field-label">Envía solo USDT por {net.name} a esta dirección</span>
              <div className="address"><code>{net.address}</code><CopyButton text={net.address} /></div>
              {net.feeNote && <span className="field-hint">Comisión aproximada de la red: {net.feeNote}</span>}
            </div>
          )}
          <Field label="Cantidad enviada (USDT)" hint={`Mínimo ${usdt(info.minDeposit)} USDT`}>
            <input className="input" name="amount" type="number" min={info.minDeposit} step="0.01" inputMode="decimal" required />
          </Field>
          <Field label="Hash de la transacción (TXID)" hint="Lo encuentras en el detalle del envío de tu billetera"><input className="input" name="txid" autoComplete="off" /></Field>
          <Field label="Comprobante (imagen o PDF)"><input className="input" name="proof" type="file" accept="image/*,.pdf" /></Field>
          <Button className="btn-block" disabled={busy}>{busy ? 'Enviando…' : 'Registrar depósito'}</Button>
        </form>
      )}

      {info.paymentMethods.length > 0 && (
        <section className="card">
          <h2>Otros métodos de pago</h2>
          <ul className="rows">{info.paymentMethods.map(m => <li key={m.key}><span className="grow"><b>{m.name}</b><small style={{ whiteSpace: 'pre-wrap' }}>{m.details}</small></span></li>)}</ul>
        </section>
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
