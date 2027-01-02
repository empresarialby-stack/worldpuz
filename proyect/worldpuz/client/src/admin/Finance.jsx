import React, { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { adminApi, getAdminToken } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Tabs, Empty, Modal, Field, Loader, PrivateFile } from '../components/UI';
import Icon from '../components/Icons';
import DepositSettings from './DepositSettings';
import { cpz, dateTime, money, rate, signed, usdt } from '../format';

const STATUS = { pending: 'Por revisar', reviewing: 'En revisión', approved: 'Aprobado', processing: 'Por enviar', completed: 'Completado', rejected: 'Rechazado' };

// Finanzas: depósitos por verificar, retiros por aprobar y movimientos.
export default function Finance() {
  const { toast, can } = useAdmin();
  const wanted = useSearchParams()[0].get('tab');
  const [tab, setTab] = useState(!can('finance') ? 'setup' : wanted === 'setup' && !can('settings') ? 'deposits' : wanted || 'deposits');
  const [deposits, setDeposits] = useState(null);
  const [withdrawals, setWithdrawals] = useState(null);
  const [txs, setTxs] = useState(null);
  const [swaps, setSwaps] = useState(null);
  const [depFilter, setDepFilter] = useState('pending');
  const [wdrFilter, setWdrFilter] = useState('');
  const [reject, setReject] = useState(null); // {kind, id}
  const [rejectNote, setRejectNote] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [complete, setComplete] = useState(null);
  const [approve, setApprove] = useState(null); // {id, username, network, declared, amount}
  const [depositsOpen, setDepositsOpen] = useState(null);

  const loadDeposits = () => adminApi(`/finance/deposits${depFilter ? `?status=${depFilter}` : ''}`).then(setDeposits).catch(() => setDeposits(d => d || []));
  const loadWithdrawals = () => adminApi(`/finance/withdrawals${wdrFilter ? `?status=${wdrFilter}` : ''}`).then(setWithdrawals).catch(() => setWithdrawals(d => d || []));
  const loadTxs = () => adminApi('/finance/transactions').then(setTxs).catch(() => setTxs(d => d || []));
  const loadSwaps = () => adminApi('/finance/swaps').then(setSwaps).catch(() => setSwaps(d => d || []));

  const loadOpen = () => { if (can('settings')) adminApi('/settings').then(c => setDepositsOpen(c.deposits_enabled === '1')).catch(() => {}); };
  useLive(['settings'], loadOpen);
  useEffect(() => {
    loadOpen();
    if (can('finance')) { loadTxs(); loadSwaps(); }
  }, []);
  useLive(['deposits', 'withdrawals', 'swaps', 'plans', 'users', 'play', 'events', 'rankings'], ({ topic }) => {
    if (!can('finance')) return;
    const all = topic === '*';
    if (all || topic === 'deposits') loadDeposits();
    if (all || topic === 'withdrawals') loadWithdrawals();
    if (all || topic === 'swaps') loadSwaps();
    loadTxs();
  });
  // Un aviso pulsado estando ya en Finanzas abre su apartado.
  const visit = useLocation().key;
  useEffect(() => {
    if (!can('finance') || !['deposits', 'withdrawals', 'txs'].includes(wanted)) return;
    setTab(wanted);
    if (wanted === 'deposits') setDepFilter('pending');
    if (wanted === 'withdrawals') setWdrFilter('');
  }, [visit]);
  useEffect(() => { if (can('finance')) loadDeposits(); }, [depFilter]);
  useEffect(() => { if (can('finance')) loadWithdrawals(); }, [wdrFilter]);

  const act = async (path, okMsg, body) => {
    try { await adminApi(path, { method: 'POST', body }); toast(okMsg); loadDeposits(); loadWithdrawals(); loadTxs(); return true; }
    catch (e) { toast(e.message, 'err'); return false; }
  };

  const doReject = async () => {
    try {
      await adminApi(`/finance/${reject.kind}/${reject.id}/reject`, { method: 'POST', body: { note: rejectNote } });
      toast(reject.kind === 'deposits' ? 'Depósito rechazado' : 'Retiro rechazado');
      setReject(null); setRejectNote('');
      loadDeposits(); loadWithdrawals();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Finanzas</h2>
        <p>Verifica depósitos, gestiona solicitudes de retiro y consulta todos los movimientos.</p>
      </div>
      <Tabs tabs={[
        ...(can('settings') ? [{ key: 'setup', label: 'Configurar depósitos' }] : []),
        ...(can('finance') ? [{ key: 'deposits', label: `Depósitos (${deposits?.length ?? '…'})` },
        { key: 'withdrawals', label: `Retiros (${withdrawals?.length ?? '…'})` },
        { key: 'swaps', label: 'Cambios de CPZ' },
        { key: 'txs', label: 'Movimientos' }] : [])
      ]} active={tab} onChange={setTab} />

      {tab === 'setup' && <DepositSettings onChange={setDepositsOpen} />}

      {tab === 'deposits' && (
        <>
          {depositsOpen === false && (
            <Card>
              <div className="switch-row">
                <span className="grow"><h3>Los depósitos están cerrados</h3><p className="muted">Pon tus direcciones y ábrelos para empezar a recibir.</p></span>
                <Button onClick={() => setTab('setup')}>Configurar depósitos</Button>
              </div>
            </Card>
          )}
          <div className="filters">
            {[['pending', 'Pendientes'], ['approved', 'Aprobados'], ['rejected', 'Rechazados'], ['', 'Todos']].map(([k, l]) => (
              <button key={k} className={`tab ${depFilter === k ? 'tab-active' : ''}`} onClick={() => setDepFilter(k)}>{l}</button>
            ))}
          </div>
          {!deposits ? <Loader /> : deposits.length === 0 ? <Empty icon="deposit" title="Nada por aquí" /> : (
            <Card>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>ID</th><th>Usuario</th><th>Importe</th><th>Red</th><th>TXID</th><th>Comprobante</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead>
                  <tbody>
                    {deposits.map(d => (
                      <tr key={d.id}>
                        <td>#{d.id}</td>
                        <td><b>{d.username}</b> <small>#{d.userId}</small></td>
                        <td style={{ color: 'var(--accent)', fontWeight: 800 }}>{usdt(d.amount)}</td>
                        <td>{d.network}</td>
                        <td><code className="break">{d.txid || 'Sin TXID'}</code></td>
                        <td>
                          {d.proofUrl
                            ? <Button variant="soft" onClick={() => setProofFile(d.proofUrl)}><Icon name="eye" size={13} /> Ver</Button>
                            : 'No'}
                        </td>
                        <td><small>{dateTime(d.createdAt)}</small></td>
                        <td><span className={`badge st-${d.status}`}>{STATUS[d.status]}</span></td>
                        <td>
                          {d.status === 'pending' && (
                            <div className="actions-row">
                              <Button variant="success" onClick={() => setApprove({ id: d.id, username: d.username, network: d.network, declared: d.amount, amount: d.amount })}>Aprobar</Button>
                              <Button variant="danger" onClick={() => setReject({ kind: 'deposits', id: d.id })}>Rechazar</Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'withdrawals' && (
        <>
          <div className="filters">
            {[['', 'Todos'], ['pending', 'Pendientes'], ['reviewing', 'En revisión'], ['processing', 'Procesando'], ['completed', 'Completados'], ['rejected', 'Rechazados']].map(([k, l]) => (
              <button key={k} className={`tab ${wdrFilter === k ? 'tab-active' : ''}`} onClick={() => setWdrFilter(k)}>{l}</button>
            ))}
          </div>
          {!withdrawals ? <Loader /> : withdrawals.length === 0 ? <Empty icon="withdraw" title="Nada por aquí" /> : (
            <Card>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>ID</th><th>Usuario</th><th>Importe</th><th>Comisión</th><th>Neto</th><th>Red</th><th>Dirección</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead>
                  <tbody>
                    {withdrawals.map(w => (
                      <tr key={w.id}>
                        <td>#{w.id}</td>
                        <td><b>{w.username}</b> <small>#{w.userId}</small></td>
                        <td>{usdt(w.amount)}</td>
                        <td style={{ color: 'var(--muted)' }}>{usdt(w.fee)}</td>
                        <td style={{ color: 'var(--accent)', fontWeight: 800 }}>{usdt(w.net)}</td>
                        <td>{w.network}</td>
                        <td><code className="break">{w.address}</code></td>
                        <td><small>{dateTime(w.createdAt)}</small></td>
                        <td><span className={`badge st-${w.status}`}>{STATUS[w.status]}</span>{w.status === 'completed' && !w.txid && <small style={{ display: 'block' }}>Sin hash</small>}</td>
                        <td>
                          <div className="actions-row">
                            {w.status === 'pending' && <Button variant="soft" onClick={() => act(`/finance/withdrawals/${w.id}/review`, 'Marcado en revisión')}>Revisar</Button>}
                            {['pending', 'reviewing'].includes(w.status) && <Button variant="success" onClick={() => act(`/finance/withdrawals/${w.id}/approve`, 'Retiro aprobado. Haz el envío y márcalo como completado')}>Aprobar</Button>}
                            {w.status === 'processing' && <Button variant="primary" onClick={() => setComplete(w)}>Completar</Button>}
                            {['pending', 'reviewing'].includes(w.status) && <Button variant="danger" onClick={() => setReject({ kind: 'withdrawals', id: w.id })}>Rechazar</Button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'swaps' && (
        !swaps ? <Loader /> : swaps.length === 0 ? <Empty icon="swap" title="Nadie ha cambiado monedas todavía" /> : (
          <Card>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Usuario</th><th>CPZ</th><th>Valor</th><th>Comisión</th><th>USDT recibido</th><th>Fecha</th></tr></thead>
                <tbody>
                  {swaps.map(x => (
                    <tr key={x.id}><td>#{x.id}</td><td><b>{x.username}</b></td><td>{cpz(x.coins)}</td><td>{rate(x.rate)}</td><td>{usdt(x.fee)}</td><td><b>{usdt(x.net)}</b></td><td><small>{dateTime(x.createdAt)}</small></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      {tab === 'txs' && (
        !txs ? <Loader /> : txs.length === 0 ? <Empty icon="history" title="Sin movimientos" /> : (
          <Card>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Usuario</th><th>Tipo</th><th>Importe</th><th>Saldo tras</th><th>Concepto</th><th>Fecha</th></tr></thead>
                <tbody>
                  {txs.map(t => (
                    <tr key={t.id}>
                      <td>#{t.id}</td>
                      <td><b>{t.username}</b> <small>#{t.userId}</small></td>
                      <td><span className="badge st-closed">{t.type}</span></td>
                      <td className={t.amount >= 0 ? 'plus' : ''} style={{ fontWeight: 800 }}>{signed(t.amount, t.currency)}</td>
                      <td>{money(t.balanceAfter, t.currency)}</td>
                      <td><small>{t.description}</small></td>
                      <td><small>{dateTime(t.createdAt)}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      <Modal open={!!approve} onClose={() => setApprove(null)} title="Aprobar depósito">
        {approve && (
          <form onSubmit={async (e) => {
            e.preventDefault();
            await act(`/finance/deposits/${approve.id}/approve`, 'Depósito aprobado y acreditado', { amount: Number(approve.amount) });
            setApprove(null);
          }}>
            <p>Comprueba en tu billetera que el dinero de <b>{approve.username}</b> llegó por {approve.network}. Al aprobar se suma a su saldo.</p>
            <Field label="Cantidad recibida (USDT)" hint={`El usuario indicó ${usdt(approve.declared)}. Escribe lo que llegó de verdad.`}>
              <input className="input" type="number" min="0.01" step="any" required value={approve.amount} onChange={e => setApprove(a => ({ ...a, amount: e.target.value }))} />
            </Field>
            <Button className="btn-block">Aprobar y sumar al saldo</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!complete} onClose={() => setComplete(null)} title="Completar retiro">
        {complete && (
          <form onSubmit={async (e) => {
            e.preventDefault();
            const txid = new FormData(e.currentTarget).get('txid');
            if (await act(`/finance/withdrawals/${complete.id}/complete`, 'Retiro completado', { txid })) setComplete(null);
          }}>
            <p>Hazlo después de enviar <b>{usdt(complete.net)} USDT</b> a <b>{complete.username}</b> por {complete.network}.</p>
            <Field label="Hash de la transacción (TXID)" hint="Lo da tu billetera al enviar. Con él, el pago sale en la página pública de Pagos. Después no se puede añadir.">
              <input className="input mono" name="txid" autoComplete="off" spellCheck="false" />
            </Field>
            <Button className="btn-block">Marcar como pagado</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!reject} onClose={() => setReject(null)} title="Rechazar con motivo">
        <Field label="Motivo (el usuario lo verá)">
          <textarea className="input" value={rejectNote} onChange={e => setRejectNote(e.target.value)} placeholder="Ej: el TXID no corresponde a la red indicada" />
        </Field>
        <Button className="btn-block" variant="danger" onClick={doReject}>Confirmar rechazo</Button>
      </Modal>

      <Modal open={!!proofFile} onClose={() => setProofFile(null)} title="Comprobante de depósito" wide>
        {proofFile && <PrivateFile url={proofFile} token={getAdminToken()} alt="Comprobante" />}
      </Modal>
    </>
  );
}
