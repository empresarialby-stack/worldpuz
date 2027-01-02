import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Field, Loader, Modal } from '../components/UI';
import Icon from '../components/Icons';

const STANDARD = [
  ['TRC20', 'Tron (TRC-20)', 'Empieza por T y tiene 34 caracteres'],
  ['BEP20', 'BNB Smart Chain (BEP-20)', 'Empieza por 0x y tiene 42 caracteres'],
  ['ERC20', 'Ethereum (ERC-20)', 'Empieza por 0x y tiene 42 caracteres'],
  ['TON', 'TON', 'Empieza por UQ o EQ y tiene 48 caracteres. Es la única que sale dentro de Telegram']
];
const HINTS = Object.fromEntries(STANDARD.map(([key, , hint]) => [key, hint]));
const parse = (text) => { try { return JSON.parse(text) || []; } catch { return []; } };

// Abrir y cerrar los depósitos, y las direcciones donde se reciben.
export default function DepositSettings({ onChange }) {
  const { toast } = useAdmin();
  const [nets, setNets] = useState(null);
  const [min, setMin] = useState('');
  const [open, setOpen] = useState(false);
  const [methods, setMethods] = useState([]);
  const [overPlans, setOverPlans] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const dirty = useRef(false);

  const show = (cfg) => {
    dirty.current = false;
    const saved = parse(cfg.deposit_networks);
    const missing = STANDARD.filter(([key]) => !saved.some(n => n.key === key)).map(([key, name]) => ({ key, name, address: '', feeNote: '' }));
    setNets([...saved, ...missing]);
    setMin(cfg.min_deposit_usdt);
    setOpen(cfg.deposits_enabled === '1');
    setMethods(parse(cfg.payment_methods).filter(m => m.active && m.details));
  };
  const load = () => {
    setError(null);
    adminApi('/settings').then(show).catch(e => setError(e.message));
    adminApi('/plans').then(ps => setOverPlans(ps.filter(p => p.active && p.returns.pct > 100))).catch(() => {});
  };
  useEffect(load, []);
  // Si otro administrador cambia algo se ve al momento, salvo lo que se esté escribiendo.
  useLive(['settings', 'plans'], () => {
    adminApi('/settings').then(cfg => (dirty.current ? setOpen(cfg.deposits_enabled === '1') : show(cfg))).catch(() => {});
  });

  const save = async (enabled, message) => {
    setBusy(true);
    try {
      show(await adminApi('/settings', { method: 'PUT', body: { deposit_networks: JSON.stringify(nets), min_deposit_usdt: min, deposits_enabled: enabled ? '1' : '0' } }));
      setConfirm(false);
      onChange?.(enabled);
      toast(message);
    } catch (e) { toast(e.message, 'err'); setConfirm(false); }
    setBusy(false);
  };
  const setNet = (key, field, value) => { dirty.current = true; setNets(list => list.map(n => (n.key === key ? { ...n, [field]: value } : n))); };

  if (error) return <Card><p>{error}</p><Button variant="soft" onClick={load}>Reintentar</Button></Card>;
  if (!nets) return <Loader />;
  const ready = nets.filter(n => n.address.trim());

  return (
    <>
      <Card>
        <div className="switch-row">
          <span className="grow">
            <h3>{open ? 'Los depósitos están abiertos' : 'Los depósitos están cerrados'}</h3>
            <p className="muted">{open ? 'Los usuarios ven tus direcciones en Perfil, Depósitos.' : 'Escribe tus direcciones abajo y después ábrelos. Los usuarios no ven nada hasta entonces.'}</p>
          </span>
          {open
            ? <Button variant="danger" disabled={busy} onClick={() => save(false, 'Depósitos cerrados')}>Cerrar depósitos</Button>
            : <Button disabled={busy || (!ready.length && !methods.length)} onClick={() => setConfirm(true)}>Abrir depósitos</Button>}
        </div>
      </Card>

      <Card>
        <h3>Tus direcciones para recibir USDT</h3>
        <p className="muted">Cópialas desde tu billetera. Deja vacía la red que no uses.</p>
        {nets.map(n => (
          <div key={n.key} className="net-editor">
            <Field label={n.name} hint={HINTS[n.key]}>
              <input className="input mono" value={n.address} onChange={e => setNet(n.key, 'address', e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck="false" placeholder="Dirección de tu billetera" />
            </Field>
            <Field label="Comisión aproximada de la red">
              <input className="input" value={n.feeNote || ''} onChange={e => setNet(n.key, 'feeNote', e.target.value)} />
            </Field>
          </div>
        ))}
        <Field label="Depósito mínimo (USDT)"><input className="input" type="number" min="0" step="any" value={min} onChange={e => { dirty.current = true; setMin(e.target.value); }} /></Field>
        <Button className="btn-block" disabled={busy} onClick={() => save(open, 'Cambios guardados')}>{busy ? 'Guardando…' : 'Guardar cambios'}</Button>
        <p className="muted" style={{ marginTop: 14 }}>
          {methods.length ? `También se ofrece: ${methods.map(m => m.name).join(', ')}. ` : '¿Aceptas Binance Pay, transferencias u otra forma de pago? '}
          <Link to="/admin/settings?tab=payments">Métodos de pago</Link>
        </p>
      </Card>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Comprueba antes de abrir">
        <p>Los usuarios enviarán su dinero aquí. Un envío a una dirección equivocada no se puede recuperar.</p>
        <ul className="rows">
          {ready.map(n => <li key={n.key}><span className="grow"><b>{n.name}</b><code className="break">{n.address.trim()}</code></span></li>)}
          {methods.map(m => <li key={m.key}><span className="grow"><b>{m.name}</b><small>{m.details}</small></span></li>)}
        </ul>
        {overPlans.length > 0 && (
          <div className="warn" role="alert" style={{ marginTop: 14 }}>
            <Icon name="info" size={20} />
            <p><b>{overPlans.length === 1 ? 'Un plan devuelve' : `${overPlans.length} planes devuelven`} más de lo que cuesta{overPlans.length === 1 ? '' : 'n'}.</b> Con dinero real, esa diferencia la pagas tú o los depósitos de otros usuarios. <Link to="/admin/plans">Revisar planes</Link></p>
          </div>
        )}
        <Button className="btn-block" disabled={busy} onClick={() => save(true, 'Depósitos abiertos')}>{busy ? 'Abriendo…' : 'Son correctas, abrir depósitos'}</Button>
      </Modal>
    </>
  );
}
