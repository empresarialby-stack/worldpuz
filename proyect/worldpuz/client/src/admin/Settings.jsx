import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi, setAdminToken } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Field, Empty, Modal, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateTime } from '../format';

const ANN_KINDS = { news: 'Noticia', announcement: 'Anuncio', update: 'Novedad', official: 'Comunicado', payment: 'Día de pago' };
const YES_NO = [['1', 'Sí'], ['0', 'No']];
const TEXT = ['coin_name', 'coin_symbol', 'support_email', 'legal_name', 'legal_email', 'telegram_url', 'whatsapp_url'];
// [clave, etiqueta, permiso]
const TABS = [['general', 'Moneda y premios', 'settings'], ['networks', 'Billeteras y redes', 'settings'], ['payments', 'Métodos de pago', 'settings'],
  ['anns', 'Comunidad', 'community'], ['security', 'Seguridad'], ['audit', 'Auditoría', 'audit']];
// [clave, etiqueta, ayuda, opciones]
const GROUPS = [
  ['Grupos de Telegram y WhatsApp', [
    ['telegram_url', 'Enlace de Telegram', 'Por ejemplo https://t.me/tugrupo. Su botón sale en el perfil. Vacío: no sale'],
    ['whatsapp_url', 'Enlace de WhatsApp', 'Por ejemplo https://chat.whatsapp.com/… Su botón sale en el perfil. Vacío: no sale']
  ]],
  ['Cuentas', [
    ['google_only_signup', 'Cuentas nuevas solo con Google', 'Empieza a valer al configurar Google en el servidor', YES_NO],
    ['google_confirm', 'Confirmar Google antes de jugar', 'Quien crea su cuenta a mano no puede jugar, ganar ni mover dinero hasta confirmarla', YES_NO],
    ['google_to_withdraw', 'Google obligatorio para retirar', 'Quien entró antes con contraseña lo vincula en su perfil', YES_NO],
    ['email_code', 'Pedir un código por correo al verificar', 'Una vez por cuenta. Empieza a valer al configurar el envío de correos', YES_NO],
    ['one_account_per_device', 'Una sola cuenta por teléfono', 'Las excepciones se dan en Usuarios, Ver', YES_NO]
  ]],
  ['Moneda de la página', [
    ['coin_value_usdt', 'Valor de 1 moneda en USDT', 'Se aplica al momento a todos los cambios nuevos'],
    ['coin_name', 'Nombre'], ['coin_symbol', 'Símbolo'],
    ['swap_enabled', 'Permitir cambiarla por USDT', null, YES_NO],
    ['swap_min_coins', 'Cambio mínimo (monedas)'], ['swap_fee_pct', 'Comisión del cambio (%)']
  ]],
  ['Puzzles', [
    ['free_daily_puzzles', 'Puzzles gratis al día'], ['free_puzzle_reward_coins', 'Monedas por puzzle gratis'],
    ['puzzle_bonus_coins', 'Monedas extra en todos los puzzles'], ['puzzle_time_seconds', 'Tiempo para completarlo (segundos)'],
    ['min_game_seconds', 'Tiempo mínimo (segundos)', 'Las partidas más rápidas se rechazan por trampa'],
    ['daily_reset_hour_utc', 'Hora en que empieza el día (UTC)']
  ]],
  ['Anuncios y ruleta', [
    ['adwall_enabled', 'Usar la red de anuncios', 'Empieza a valer al poner sus claves en el servidor', YES_NO],
    ['adwall_fallback_minutes', 'Si no le salen anuncios, minutos de espera', 'Después puede ver el anuncio de la web. Con 0 el premio espera hasta que complete una tarea'],
    ['streak_ad', 'Anuncio para cobrar la racha', 'También con plan', YES_NO],
    ['puzzle_ad_for_plans', 'Anuncio en los puzzles también con plan', null, YES_NO],
    ['ad_seconds', 'Duración del anuncio de la web (segundos)'], ['roulette_enabled', 'Ruleta abierta', null, YES_NO],
    ['roulette_free_spins', 'Tiradas al día sin plan'], ['roulette_plan_spins', 'Tiradas al día con plan'],
    ['roulette_ad_for_plans', 'Anuncio en la ruleta también con plan', null, YES_NO]
  ]],
  ['Referidos', [
    ['referral_approved_coins', 'Monedas por invitado válido', 'Se pagan a quien invita cuando su invitado verifica su cuenta con Google y completa todos sus puzzles de un día'],
    ['bonus_registration_coins', 'Bono extra por invitado'],
    ['bonus_registration_release', 'Cuándo se paga el bono extra', null, [['on_first_plan', 'Cuando compra su primer plan'], ['immediate', 'Al registrarse']]],
    ['bonus_first_plan_pct', 'Bono por su primer plan (% del precio)'], ['commission_puzzle_pct', 'Comisión de sus puzzles con plan (%)', 'De lo que el invitado cobra por cada puzzle. No se le descuenta'],
    ['referral_valid_days', 'Días con puzzle para ganar el giro', 'Días distintos en los que el invitado resuelve al menos un puzzle'],
    ['referral_valid_spins', 'Giros gratis al cumplir esos días']
  ]],
  ['Retiros, soporte y responsable', [
    ['min_withdrawal_usdt', 'Retiro mínimo (USDT)'],
    ['withdrawal_fee_pct', 'Comisión de retiro (%)'], ['support_email', 'Correo de soporte'],
    ['legal_name', 'Responsable de la web', 'Nombre público en Privacidad y Términos. Pide permiso a esa persona'],
    ['legal_email', 'Correo del responsable', 'También es público. Vacío: se usa el de soporte']
  ]]
];

// Ajustes: comisiones, límites, redes de pago, anuncios de la comunidad y auditoría.
export default function Settings() {
  const { toast, can } = useAdmin();
  const tabs = TABS.filter(([, , need]) => !need || can(need));
  const wanted = useSearchParams()[0].get('tab');
  const [tab, setTab] = useState(tabs.some(([k]) => k === wanted) ? wanted : tabs[0][0]);
  const [cfg, setCfg] = useState(null);
  const [anns, setAnns] = useState(null);
  const [audit, setAudit] = useState(null);
  const [annModal, setAnnModal] = useState(null);
  const [busy, setBusy] = useState(false);

  // Lo que hay guardado. Lo que llega nuevo se ve al momento, salvo en los campos que se están
  // cambiando aquí, y al guardar solo se envían esos.
  const saved = useRef({});
  const showCfg = (fresh) => {
    const before = saved.current;
    saved.current = fresh;
    setCfg(c => Object.fromEntries(Object.keys(fresh).map(k => [k, c && k in c && c[k] !== before[k] ? c[k] : fresh[k]])));
  };
  const load = () => {
    if (!can('settings')) setCfg({});
    else adminApi('/settings').then(showCfg).catch(() => setCfg(c => c || {}));
    if (!can('community')) setAnns([]);
    else adminApi('/settings/announcements').then(setAnns).catch(() => setAnns(a => a || []));
    if (!can('audit')) setAudit([]);
    else adminApi('/audit-logs?limit=80').then(setAudit).catch(() => setAudit(a => a || []));
  };
  useEffect(() => { load(); }, []);
  useLive(null, load); // la auditoría cambia con cualquier cosa

  const set = (k) => (e) => setCfg(c => ({ ...c, [k]: e.target.value }));
  const setNetworkItem = (listKey, idx, field, value) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list[idx] = { ...list[idx], [field]: value };
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const addNetworkItem = (listKey) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list.push({ key: 'RED' + (list.length + 1), name: 'Nueva red' });
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const removeNetworkItem = (listKey, idx) => {
    setCfg(c => {
      const list = JSON.parse(c[listKey] || '[]');
      list.splice(idx, 1);
      return { ...c, [listKey]: JSON.stringify(list) };
    });
  };
  const payMethods = () => {
    try { return JSON.parse(cfg.payment_methods || '[]'); } catch { return []; }
  };
  const setPaymentItem = (idx, field, value) => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list[idx] = { ...list[idx], [field]: value };
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };
  const addPaymentItem = () => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list.push({ key: 'metodo' + (list.length + 1), name: 'Nuevo método', details: '', active: 1 });
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };
  const removePaymentItem = (idx) => {
    setCfg(c => {
      const list = JSON.parse(c.payment_methods || '[]');
      list.splice(idx, 1);
      return { ...c, payment_methods: JSON.stringify(list) };
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      const edited = Object.fromEntries(Object.entries(cfg).filter(([k, v]) => v !== saved.current[k]));
      const fresh = await adminApi('/settings', { method: 'PUT', body: edited });
      saved.current = fresh;
      setCfg(fresh);
      toast('Ajustes guardados y registrados en auditoría');
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const saveAnn = async () => {
    try {
      const { notified } = await adminApi('/settings/announcements', { method: 'POST', body: annModal });
      toast(notified ? `Publicado. Avisados: ${notified}` : 'Publicado');
      setAnnModal(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  if (!cfg || !anns || !audit) return <Loader />;
  const withdrawNets = JSON.parse(cfg.withdraw_networks || '[]');

  return (
    <>
      <div className="page-head">
        <h2>Ajustes</h2>
        <p>Parámetros de la plataforma, redes de pago, comunidad y registro de auditoría.</p>
      </div>
      <div className="filters">
        {tabs.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'general' && (
        <Card >
          {GROUPS.map(([title, fields]) => (
            <fieldset key={title} style={{ border: 0, padding: 0, margin: 0 }}>
              <h3 className="sub">{title}</h3>
              {title === 'Anuncios y ruleta' && <AdwallStatus />}
              <div className="form-row">
                {fields.map(([key, label, hint, options]) => (
                  <Field key={key} label={label} hint={hint}>
                    {options
                      ? <select className="input" value={cfg[key]} onChange={set(key)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                      : <input className="input" type={TEXT.includes(key) ? 'text' : 'number'} step="any" value={cfg[key]} onChange={set(key)} />}
                  </Field>
                ))}
              </div>
            </fieldset>
          ))}
          <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar ajustes'}</Button>
        </Card>
      )}

      {tab === 'networks' && (
        <>
          <Card>
            <h3>Direcciones para recibir depósitos</h3>
            <p className="muted">Se configuran junto al botón de abrir y cerrar depósitos.</p>
            <Link className="btn btn-soft" to="/admin/finance?tab=setup">Configurar depósitos</Link>
          </Card>
          <Card>
            <h3>Redes para retiros</h3>
            {withdrawNets.map((n, i) => (
              <div key={i} className="net-editor">
                <div className="form-row">
                  <Field label="Nombre de la red"><input className="input" value={n.name} onChange={e => setNetworkItem('withdraw_networks', i, 'name', e.target.value)} /></Field>
                  <Field label="Clave"><input className="input" value={n.key} onChange={e => setNetworkItem('withdraw_networks', i, 'key', e.target.value)} /></Field>
                </div>
                <div className="actions-row">
                  <Button variant="danger" onClick={() => removeNetworkItem('withdraw_networks', i)}><Icon name="trash" size={12} /> Quitar</Button>
                </div>
              </div>
            ))}
            <div className="actions-row" style={{ marginBottom: 10 }}>
              <Button variant="soft" onClick={() => addNetworkItem('withdraw_networks')}><Icon name="plus" size={13} /> Añadir red de retiro</Button>
            </div>
            <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>Guardar redes de retiro</Button>
          </Card>
        </>
      )}

      {tab === 'payments' && (
        <Card >
          <h3>Métodos de pago aceptados</h3>
          <small style={{ display: 'block', marginBottom: 10, color: 'var(--muted)' }}>
            El usuario los elige en Depósitos cuando los depósitos están abiertos: Binance Pay, transferencias, etc. Escribe en los detalles todo lo que necesita para pagarte.
          </small>
          {payMethods().map((m, i) => (
            <div key={i} className="net-editor">
              <div className="form-row">
                <Field label="Nombre del método"><input className="input" value={m.name} onChange={e => setPaymentItem(i, 'name', e.target.value)} /></Field>
                <Field label="Clave"><input className="input" value={m.key} onChange={e => setPaymentItem(i, 'key', e.target.value)} /></Field>
              </div>
              <Field label="Detalles / instrucciones"><textarea className="input" style={{ minHeight: 60 }} value={m.details} onChange={e => setPaymentItem(i, 'details', e.target.value)} /></Field>
              <div className="actions-row" style={{ alignItems: 'center' }}>
                <Button variant={m.active ? 'success' : 'soft'} onClick={() => setPaymentItem(i, 'active', m.active ? 0 : 1)}>
                  {m.active ? 'Visible para usuarios' : 'Oculto'}
                </Button>
                <Button variant="danger" onClick={() => removePaymentItem(i)}><Icon name="trash" size={12} /> Quitar</Button>
              </div>
            </div>
          ))}
          <div className="actions-row" style={{ marginBottom: 10 }}>
            <Button variant="soft" onClick={() => addPaymentItem()}><Icon name="plus" size={13} /> Añadir método de pago</Button>
          </div>
          <Button className="btn-block" variant="primary" onClick={save} disabled={busy}>Guardar métodos de pago</Button>
        </Card>
      )}

      {tab === 'anns' && (
        <>
          <div className="filters">
            <Button variant="primary" onClick={() => setAnnModal({ title: '', body: '', kind: 'news', notify: true })}>
              <Icon name="plus" size={14} /> Nueva publicación
            </Button>
          </div>
          {anns.length === 0 ? <Empty icon="globe" title="Sin publicaciones" /> : anns.map(a => (
            <Card key={a.id} style={{ opacity: a.active ? 1 : 0.55 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                <span className="badge st-closed">{ANN_KINDS[a.kind]}</span>
                <b>{a.title}</b>
                <small style={{ marginLeft: 'auto' }}>{dateTime(a.createdAt)}</small>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>{a.body}</p>
              <div className="actions-row">
                <Button variant={a.active ? 'danger' : 'success'} onClick={async () => {
                  await adminApi(`/settings/announcements/${a.id}/toggle`, { method: 'POST' }); load();
                }}>{a.active ? 'Ocultar' : 'Publicar'}</Button>
                <Button variant="soft" onClick={async () => {
                  if (!confirm(`¿Eliminar "${a.title}"?`)) return;
                  await adminApi(`/settings/announcements/${a.id}`, { method: 'DELETE' }); load();
                }}><Icon name="trash" size={13} /> Eliminar</Button>
              </div>
            </Card>
          ))}
        </>
      )}

      {tab === 'security' && <PasswordForm toast={toast} />}

      {tab === 'audit' && (
        <Card>
          <h3>Registro de auditoría administrativa</h3>
          {audit.length === 0 ? <Empty icon="shield" title="Sin registros" /> : (
            <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
              <table className="mini-table">
                <thead><tr><th>Fecha</th><th>Admin</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
                <tbody>
                  {audit.map(a => (
                    <tr key={a.id}>
                      <td><small>{dateTime(a.createdAt)}</small></td>
                      <td><b>{a.adminName}</b></td>
                      <td><span className="badge st-closed">{a.action}</span></td>
                      <td><small>{a.entity}{a.entityId ? ` #${a.entityId}` : ''}</small></td>
                      <td><small style={{ wordBreak: 'break-all' }}>{a.details}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={!!annModal} onClose={() => setAnnModal(null)} title="Nueva publicación para la comunidad" wide>
        {annModal && (
          <>
            <Field label="Tipo">
              <select className="input" value={annModal.kind} onChange={e => setAnnModal(a => ({ ...a, kind: e.target.value }))}>
                <option value="news">Noticia</option>
                <option value="announcement">Anuncio</option>
                <option value="update">Novedad</option>
                <option value="official">Comunicado oficial</option>
                <option value="payment">Día de pago</option>
              </select>
            </Field>
            <Field label="Título"><input className="input" value={annModal.title} onChange={e => setAnnModal(a => ({ ...a, title: e.target.value }))} /></Field>
            <Field label="Contenido"><textarea className="input" style={{ minHeight: 120 }} value={annModal.body} onChange={e => setAnnModal(a => ({ ...a, body: e.target.value }))} /></Field>
            <label className="check-row"><input type="checkbox" checked={annModal.notify} onChange={e => setAnnModal(a => ({ ...a, notify: e.target.checked }))} /> Avisar a todos los usuarios en su campana</label>
            <Button className="btn-block" variant="primary" onClick={saveAnn}>Publicar</Button>
          </>
        )}
      </Modal>
    </>
  );
}

// Qué red de anuncios está conectada, lo que ha confirmado y la dirección que hay que pegar en su panel.
// Va en el dominio de la web; render.yaml lo reenvía a la API.
const postbackUrl = `${window.location.origin}/api/oiii/postback`;
function AdwallStatus() {
  const [s, setS] = useState(null);
  useEffect(() => { adminApi('/settings/adwall').then(setS).catch(() => {}); }, []);
  if (!s) return null;
  return (
    <>
      <p className="muted small">{s.network
        ? `${s.network} en marcha. En 30 días: ${s.tasks} tareas, ${s.revenueUsd.toFixed(2)} USD para la web y ${cpz(s.coins)} CPZ para los usuarios.`
        : 'No hay ninguna red conectada: se ve el anuncio de prueba. Faltan OIII_API_KEY y OIII_SECRET en el servidor.'}</p>
      <Field label="Postback URL para oiii" hint="Cópiala al crear la app en su web"><input className="input" readOnly value={postbackUrl} onFocus={e => e.target.select()} /></Field>
    </>
  );
}

function PasswordForm({ toast }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { current, next, repeat } = Object.fromEntries(new FormData(form));
    if (next !== repeat) return toast('Las contraseñas nuevas no coinciden', 'err');
    setBusy(true);
    try {
      const { token } = await adminApi('/password', { method: 'POST', body: { current, next } });
      setAdminToken(token);
      form.reset();
      toast('Contraseña cambiada');
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  return (
    <Card>
      <h3>Cambiar mi contraseña</h3>
      <form onSubmit={submit} style={{ maxWidth: 420 }}>
        <Field label="Contraseña actual"><input className="input" type="password" name="current" autoComplete="current-password" required /></Field>
        <Field label="Contraseña nueva" hint="Mínimo 10 caracteres"><input className="input" type="password" name="next" minLength={10} autoComplete="new-password" required /></Field>
        <Field label="Repite la contraseña nueva"><input className="input" type="password" name="repeat" minLength={10} autoComplete="new-password" required /></Field>
        <Button disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</Button>
      </form>
    </Card>
  );
}
