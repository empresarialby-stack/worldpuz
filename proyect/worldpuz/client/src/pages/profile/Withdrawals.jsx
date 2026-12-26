import React, { useEffect, useState } from 'react';
import { get, post } from '../../api';
import { useApp } from '../../context/AppContext';
import { Card, Button, Field, Modal, Empty } from '../../components/UI';
import Icon from '../../components/Icons';
import { usdt, dateTime } from '../../format';

// Retiros: cantidad, red, dirección, comisión, confirmación y estados.
const STATUS_LABEL = {
  pending: 'Pendiente', reviewing: 'En revisión', approved: 'Aprobado',
  processing: 'Procesando', completed: 'Completado', rejected: 'Rechazado'
};

export default function Withdrawals() {
  const { wallet, toast, refreshWallet } = useApp();
  const [info, setInfo] = useState(null);
  const [history, setHistory] = useState(null);
  const [amount, setAmount] = useState('');
  const [network, setNetwork] = useState('');
  const [address, setAddress] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => {
    get('/wallet/withdraw-info').then(d => { setInfo(d); if (!network && d.networks.length) setNetwork(d.networks[0].key); }).catch(e => toast(e.message, 'err'));
    get('/wallet/withdrawals').then(setHistory).catch(() => setHistory([]));
    refreshWallet();
  };
  useEffect(load, []);

  const amountNum = Number(amount) || 0;
  const fee = info ? amountNum * info.feePct / 100 : 0;
  const net = Math.max(0, amountNum - fee);

  const submit = async () => {
    setBusy(true);
    try {
      const out = await post('/wallet/withdrawals', { amount: amountNum, network, address: address.trim() });
      toast(out.message);
      setConfirm(false);
      setAmount(''); setAddress('');
      load();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <h2>Retiros</h2>
        <p>Solicita el envío de tu saldo disponible a tu billetera externa.</p>
      </div>

      {info && (
        <div className="stats-grid" style={{ marginBottom: 4 }}>
          <div className="stat-tile"><div className="stat-value">{usdt(wallet?.available)}</div><div className="stat-label">Saldo disponible (USDT)</div></div>
          <div className="stat-tile"><div className="stat-value white">{info.minWithdrawal}</div><div className="stat-label">Retiro mínimo (USDT)</div></div>
        </div>
      )}

      <Card className="card-glow">
        <form onSubmit={(e) => { e.preventDefault(); setConfirm(true); }}>
          <Field label={`CANTIDAD (USDT)${info ? ` · MÍNIMO ${info.minWithdrawal}` : ''}`}>
            <input className="input" type="number" min="0" step="0.01" inputMode="decimal"
              value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" required />
          </Field>
          <Field label={`COMISIÓN (${info ? info.feePct : 2}%)`}>
            <div className="address-box" style={{ borderStyle: 'solid', color: 'var(--text)' }}>
              <span>Comisión: <b style={{ color: 'var(--orange)' }}>{usdt(fee)} USDT</b> · Recibes: <b style={{ color: 'var(--green)' }}>{usdt(net)} USDT</b></span>
            </div>
          </Field>
          <Field label="RED BLOCKCHAIN">
            <select className="input" value={network} onChange={e => setNetwork(e.target.value)} required>
              {(info?.networks || []).map(n => <option key={n.key} value={n.key}>{n.name}</option>)}
            </select>
          </Field>
          <Field label="DIRECCIÓN DE BILLETERA" hint="Verifica cuidadosamente la dirección: las transacciones on-chain no se pueden revertir.">
            <input className="input" value={address} onChange={e => setAddress(e.target.value)}
              placeholder={network === 'TRC20' ? 'T… (dirección Tron)' : '0x… (dirección EVM)'} required />
          </Field>
          <Button className="btn-block" variant="orange" disabled={busy || !amountNum}>
            <Icon name="withdraw" size={16} /> Confirmar solicitud
          </Button>
        </form>
      </Card>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirmar retiro">
        <div className="result-rows">
          <div className="result-row"><span>Importe solicitado</span><b>{usdt(amountNum)} USDT</b></div>
          <div className="result-row"><span>Comisión ({info?.feePct}%)</span><b style={{ color: 'var(--orange)' }}>-{usdt(fee)} USDT</b></div>
          <div className="result-row"><span>Recibirás</span><b style={{ color: 'var(--green)' }}>{usdt(net)} USDT</b></div>
          <div className="result-row"><span>Red</span><b>{network}</b></div>
          <div className="result-row"><span>Dirección</span><b style={{ wordBreak: 'break-all', textAlign: 'right', maxWidth: 180 }}>{address}</b></div>
        </div>
        <p><small>El saldo se debita cuando el equipo aprueba la solicitud. Podrás seguir el estado en el historial.</small></p>
        <Button className="btn-block" variant="orange" onClick={submit} disabled={busy}>
          {busy ? 'Enviando…' : 'Sí, enviar solicitud'}
        </Button>
      </Modal>

      <Card>
        <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="history" size={16} /> Historial de retiros</h3>
        {!history ? <Empty title="Cargando…" /> : history.length === 0 ? (
          <Empty icon="withdraw" title="Sin solicitudes de retiro" />
        ) : history.map(w => (
          <div className="tx-row" key={w.id}>
            <span className="tx-icon minus"><Icon name="withdraw" size={16} /></span>
            <div className="tx-info">
              <b>{usdt(w.amount)} USDT → {usdt(w.net)} USDT ({w.network})</b>
              <span>{dateTime(w.createdAt)} · {w.address.slice(0, 12)}…{w.address.slice(-6)}</span>
            </div>
            <span className={`badge st-${w.status}`}>{STATUS_LABEL[w.status]}</span>
          </div>
        ))}
      </Card>
    </>
  );
}
