import React, { useEffect, useState } from 'react';
import { get, upload } from '../../api';
import { useApp } from '../../context/AppContext';
import { Card, Button, Field, Empty } from '../../components/UI';
import Icon from '../../components/Icons';
import { usdt, dateTime } from '../../format';

// Depósitos: cantidad, red de pago, dirección, instrucciones, comprobante e historial.
export default function Deposits() {
  const { toast, refreshWallet } = useApp();
  const [info, setInfo] = useState(null);
  const [history, setHistory] = useState(null);
  const [amount, setAmount] = useState('');
  const [network, setNetwork] = useState('');
  const [txid, setTxid] = useState('');
  const [proof, setProof] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    get('/wallet/deposit-info').then(d => { setInfo(d); if (!network && d.networks.length) setNetwork(d.networks[0].key); }).catch(e => toast(e.message, 'err'));
    get('/wallet/deposits').then(setHistory).catch(() => setHistory([]));
  };
  useEffect(load, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('amount', amount);
      fd.append('network', network);
      if (txid.trim()) fd.append('txid', txid.trim());
      if (proof) fd.append('proof', proof);
      const out = await upload('/wallet/deposits', fd);
      toast(out.message);
      setAmount(''); setTxid(''); setProof(null);
      load();
      refreshWallet();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const selected = info?.networks.find(n => n.key === network);

  return (
    <>
      <div className="page-head">
        <h2>Depósitos</h2>
        <p>Envía USDT desde tu billetera externa; el equipo verifica la transacción y acredita tu saldo.</p>
      </div>

      {info && (
        <Card className="disclaimer" style={{ margin: '10px 0' }}>
          <Icon name="info" size={16} style={{ flex: 'none', marginTop: 2 }} />
          <span>Depósito mínimo: <b>{info.minDeposit} USDT</b>. Entorno de demostración: configura las direcciones reales en el Panel de Administración antes de recibir pagos.</span>
        </Card>
      )}

      {info && info.paymentMethods && info.paymentMethods.length > 0 && (
        <Card>
          <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="cash" size={16} /> Métodos de pago aceptados</h3>
          <div className="pay-methods">
            {info.paymentMethods.map(m => (
              <div key={m.key} className="pay-method">
                <b>{m.name}</b>
                <span>{m.details}</span>
              </div>
            ))}
          </div>
          <small style={{ display: 'block', marginTop: 8, color: 'var(--muted)' }}>
            Elige el método que prefieras; si usas una transferencia directa, registra el depósito con la red y el TXID correspondientes.
          </small>
        </Card>
      )}

      <Card className="card-glow">
        <form onSubmit={submit}>
          <Field label={`CANTIDAD (USDT)${info ? ` · MÍNIMO ${info.minDeposit}` : ''}`}>
            <input className="input" type="number" min="0" step="0.01" inputMode="decimal"
              value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" required />
          </Field>
          <Field label="RED DE PAGO">
            <select className="input" value={network} onChange={e => setNetwork(e.target.value)} required>
              {(info?.networks || []).map(n => <option key={n.key} value={n.key}>{n.name}</option>)}
            </select>
          </Field>
          {selected && (
            <Field label={`DIRECCIÓN DE DEPÓSITO (${selected.key})`} hint={selected.feeNote ? `Comisión de red aproximada: ${selected.feeNote}` : undefined}>
              <div className="address-box">
                <span>{selected.address}</span>
                <button type="button" className="icon-btn" onClick={() => { navigator.clipboard?.writeText(selected.address); toast('Dirección copiada'); }}>
                  <Icon name="copy" size={15} />
                </button>
              </div>
            </Field>
          )}
          {info && (
            <Field label="INSTRUCCIONES">
              <ol style={{ margin: '4px 0 0', paddingLeft: 18, color: 'var(--muted)', fontSize: 13 }}>
                {info.instructions.map((s, i) => <li key={i} style={{ marginBottom: 4 }}>{s}</li>)}
              </ol>
            </Field>
          )}
          <Field label="HASH DE LA TRANSACCIÓN (TXID)">
            <input className="input" value={txid} onChange={e => setTxid(e.target.value)} placeholder="0x… o hash de la red" />
          </Field>
          <Field label="COMPROBANTE (CAPTURA O PDF)">
            <input className="input" type="file" accept="image/*,.pdf" onChange={e => setProof(e.target.files[0] || null)} />
          </Field>
          <Button className="btn-block" variant="primary" disabled={busy}>
            {busy ? 'Registrando…' : <><Icon name="deposit" size={16} /> Registrar solicitud de depósito</>}
          </Button>
        </form>
      </Card>

      <Card>
        <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="history" size={16} /> Historial de depósitos</h3>
        {!history ? <Empty title="Cargando…" /> : history.length === 0 ? (
          <Empty icon="deposit" title="Sin depósitos registrados" />
        ) : history.map(d => (
          <div className="tx-row" key={d.id}>
            <span className="tx-icon plus"><Icon name="deposit" size={16} /></span>
            <div className="tx-info">
              <b>{usdt(d.amount)} USDT · {d.network}</b>
              <span>{dateTime(d.createdAt)}{d.txid ? ` · TXID: ${d.txid.slice(0, 14)}…` : ''}{d.hasProof ? ' · con comprobante' : ''}</span>
            </div>
            <span className={`badge st-${d.status}`}>
              {d.status === 'pending' ? 'Pendiente' : d.status === 'approved' ? 'Aprobado' : 'Rechazado'}
            </span>
          </div>
        ))}
      </Card>
    </>
  );
}
