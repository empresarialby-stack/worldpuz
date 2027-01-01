import React, { useEffect, useState } from 'react';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Empty, Field, Loader, Modal } from '../components/UI';
import Icon from '../components/Icons';
import { dateTime } from '../format';

const ROLE = { owner: 'Cuenta principal', admin: 'Administrador', moderator: 'Moderador' };
const MODERATOR = ['users', 'tickets', 'community'];
// Permisos con los que se puede mover dinero o cambiar adónde llega.
const SENSITIVE = ['balances', 'accounts', 'finance', 'settings', 'plans', 'roulette', 'tasks', 'events', 'referrals'];

const NEED_USERS = ['balances', 'accounts']; // no sirven sin poder ver a los usuarios

// Cuentas de administrador y moderador, con sus permisos. La ven la cuenta principal y los administradores.
export default function Team() {
  const { toast, me } = useAdmin();
  const owner = me.role === 'owner';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);     // alta o cambio de permisos
  const [reset, setReset] = useState(null);   // cuenta a la que se cambia la contraseña
  const [busy, setBusy] = useState(false);

  const load = () => { setError(null); adminApi('/team').then(setData).catch(e => setError(e.message)); };
  useEffect(load, []);
  useLive(['team'], () => adminApi('/team').then(setData).catch(() => {}));

  const run = async (path, opts, message) => {
    setBusy(true);
    try { await adminApi(path, opts); toast(message); setForm(null); setReset(null); load(); }
    catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };

  if (error) return <Empty icon="info" title="No se pudo cargar el equipo" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;
  const all = Object.keys(data.permissions);
  const mine = (list) => list.filter(p => me.permissions.includes(p)); // solo se reparte lo que uno tiene
  const preset = (role) => mine(role === 'admin' ? all : MODERATOR);
  const access = (m, extra) => ({ method: 'PUT', body: { role: m.role, permissions: m.permissions, active: m.active, ...extra } });

  const toggle = (p) => setForm(f => {
    let permissions = f.permissions.includes(p) ? f.permissions.filter(x => x !== p) : [...f.permissions, p];
    if (NEED_USERS.includes(p) && permissions.includes(p) && !permissions.includes('users')) permissions = [...permissions, 'users'];
    if (p === 'users' && !permissions.includes('users')) permissions = permissions.filter(x => !NEED_USERS.includes(x));
    return { ...f, permissions };
  });

  const submit = (e) => {
    e.preventDefault();
    if (form.id) run(`/team/${form.id}`, access(form), 'Permisos guardados');
    else run('/team', { method: 'POST', body: form }, `Cuenta ${form.username} creada`);
  };

  return (
    <>
      <div className="page-head">
        <h2>Equipo</h2>
        <p>Crea cuentas para quienes te ayudan y elige qué puede hacer cada una. {owner ? 'Tu cuenta principal lo tiene todo y no se puede quitar.' : 'Puedes dar los permisos que tú tienes. La cuenta principal no se puede cambiar ni quitar.'}</p>
      </div>
      <div className="filters">
        <Button onClick={() => setForm({ username: '', password: '', role: 'moderator', permissions: preset('moderator') })}><Icon name="plus" size={14} /> Nueva cuenta</Button>
      </div>

      {data.members.map(m => (
        <Card key={m.id} className={m.active ? '' : 'inactive'}>
          <div className="switch-row">
            <span className="grow">
              <h3>{m.username}</h3>
              <p className="muted">{ROLE[m.role]}{m.id === me.id ? ' (tú)' : ''}{m.active ? '' : ', acceso desactivado'}. {m.lastLogin ? `Última entrada: ${dateTime(m.lastLogin)}` : 'Todavía no ha entrado'}</p>
            </span>
            {m.manageable && (
              <div className="actions-row">
                <Button variant="soft" onClick={() => setForm({ ...m })}><Icon name="edit" size={14} /> Permisos</Button>
                <Button variant="soft" onClick={() => setReset({ id: m.id, username: m.username, password: '' })}><Icon name="lock" size={14} /> Contraseña</Button>
                <Button variant="soft" disabled={busy} onClick={() => run(`/team/${m.id}`, access(m, { active: !m.active }), m.active ? 'Acceso desactivado' : 'Acceso activado')}>{m.active ? 'Desactivar' : 'Activar'}</Button>
                <Button variant="danger" disabled={busy} onClick={() => window.confirm(`¿Quitar la cuenta ${m.username}? Dejará de entrar al panel.`) && run(`/team/${m.id}`, { method: 'DELETE' }, 'Cuenta quitada')}><Icon name="trash" size={14} /> Quitar</Button>
              </div>
            )}
          </div>
          {m.role !== 'owner' && <div className="perm-tags">{m.permissions.map(p => <span key={p} className="badge">{data.permissions[p]}</span>)}</div>}
        </Card>
      ))}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? `Permisos de ${form.username}` : 'Nueva cuenta'} wide>
        {form && (
          <form onSubmit={submit}>
            {!form.id && (
              <div className="form-row">
                <Field label="Usuario" hint="Letras, números y guion bajo"><input className="input" value={form.username} minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoComplete="off" autoCapitalize="off" required onChange={e => setForm(f => ({ ...f, username: e.target.value }))} /></Field>
                <Field label="Contraseña" hint="Mínimo 10 caracteres. Pásasela en privado"><input className="input" type="password" value={form.password} minLength={10} autoComplete="new-password" required onChange={e => setForm(f => ({ ...f, password: e.target.value }))} /></Field>
              </div>
            )}
            <Field label="Tipo de cuenta" hint="Al cambiarlo se marcan sus permisos habituales. Después puedes ajustarlos">
              <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value, permissions: preset(e.target.value) }))}>
                <option value="moderator">Moderador</option>
                <option value="admin">Administrador</option>
              </select>
            </Field>
            <fieldset className="perms">
              <legend className="field-label">Qué puede hacer</legend>
              {all.map(p => (
                <label key={p} className={`check-row ${me.permissions.includes(p) ? '' : 'inactive'}`}>
                  <input type="checkbox" checked={form.permissions.includes(p)} disabled={!me.permissions.includes(p)} onChange={() => toggle(p)} />
                  <span>{data.permissions[p]}{SENSITIVE.includes(p) && <small>Afecta al dinero</small>}</span>
                </label>
              ))}
            </fieldset>
            <Button className="btn-block" disabled={busy || !form.permissions.length}>{busy ? 'Guardando…' : form.id ? 'Guardar permisos' : 'Crear cuenta'}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!reset} onClose={() => setReset(null)} title={`Nueva contraseña para ${reset?.username || ''}`}>
        {reset && (
          <form onSubmit={e => { e.preventDefault(); run(`/team/${reset.id}/password`, { method: 'POST', body: { password: reset.password } }, 'Contraseña cambiada'); }}>
            <p className="muted">Se cerrarán las sesiones que esa cuenta tenga abiertas.</p>
            <Field label="Contraseña nueva" hint="Mínimo 10 caracteres"><input className="input" type="password" minLength={10} autoComplete="new-password" required value={reset.password} onChange={e => setReset(r => ({ ...r, password: e.target.value }))} /></Field>
            <Button className="btn-block" disabled={busy}>Cambiar contraseña</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
