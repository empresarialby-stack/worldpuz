import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import PhotoPicker from '../../components/PhotoPicker';
import PlanChange from '../../components/PlanChange';
import Icon from '../../components/Icons';
import { GoogleConfirm } from '../../components/ConfirmGoogle';
import { hasPendingCode } from '../../components/CodeForm';
import { Balances } from './Wallet';
import { ThemePicker } from '../../components/Theme';
import { LegalLinks } from '../Legal';
import { Button, Field } from '../../components/UI';
import { dateShort } from '../../format';

export default function Account() {
  const { user } = useApp();

  return (
    <>
      <section className="card account">
        <PhotoPicker />
        <div className="grow">
          <h1>{user.username}</h1>
          <small>{user.email}</small>
          <small>Miembro desde el {dateShort(user.createdAt)}, usuario n.º {user.id}</small>
        </div>
        <Link className="btn btn-soft btn-sm" to="/plans"><Icon name="crown" size={16} /> {user.plan ? `${user.plan.name}, hasta el ${dateShort(user.plan.expiresAt)}` : 'Sin plan. Ver planes'}</Link>
      </section>

      <PlanChange plan={user.plan} />

      <Balances />

      <Link to="/invite" className="card linkcard">
        <Icon name="gift" size={20} /><span className="grow">Tu código para invitar: <b>{user.refCode}</b></span><Icon name="chevron" size={18} />
      </Link>

      <ThemePicker />

      <Groups />

      <LinkGoogle />

      <NameForm />

      <PasswordForm />

      <LegalLinks />
    </>
  );
}

// Grupos de la comunidad. Cada botón sale cuando administración pone su enlace.
function Groups() {
  const { config } = useApp();
  const { telegram, whatsapp } = config?.groups || {};
  if (!telegram && !whatsapp) return null;
  return (
    <section className="card">
      <h2>Únete a la comunidad</h2>
      <div className="actions">
        {telegram && <a className="btn btn-primary" href={telegram} target="_blank" rel="noopener noreferrer"><Icon name="send" size={18} /> Telegram</a>}
        {whatsapp && <a className="btn btn-primary" href={whatsapp} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={18} filled /> WhatsApp</a>}
      </div>
    </section>
  );
}

// Cuando confirmar Google no es obligatorio. Si lo es, el aviso sale arriba en toda la web.
function LinkGoogle() {
  const { user, config, needsGoogle } = useApp();
  const [open, setOpen] = useState(() => hasPendingCode('link'));
  if (user.googleLinked || needsGoogle || !config?.google?.clientId) return null;
  return (
    <>
      <button type="button" className="card linkcard" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name="check" size={20} /><span className="grow">Vincular mi cuenta de Google{config.google.toWithdraw && <small style={{ display: 'block' }}>Hace falta para retirar</small>}</span><Icon name="chevron" size={18} />
      </button>
      {open && <div className="card"><GoogleConfirm /></div>}
    </>
  );
}

function NameForm() {
  const { user, changeUsername, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(user.username);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await changeUsername(name.trim());
      setOpen(false);
      toast('Nombre de usuario cambiado');
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="card linkcard" aria-expanded={open} onClick={() => { setName(user.username); setOpen(o => !o); }}>
        <Icon name="edit" size={20} /><span className="grow">Cambiar mi nombre de usuario</span><Icon name="chevron" size={18} />
      </button>
      {open && (user.nameChangeFrom
        ? <p className="card">Podrás volver a cambiarlo a partir del {dateShort(user.nameChangeFrom)}.</p>
        : (
          <form className="card" onSubmit={submit}>
            <Field label="Nombre nuevo" hint="De 3 a 20 letras, números o guiones bajos. Después podrás cambiarlo otra vez a los 7 días">
              <input className="input" value={name} onChange={e => setName(e.target.value)} minLength={3} maxLength={20} autoComplete="off" autoCapitalize="none" spellCheck="false" required />
            </Field>
            <Button disabled={busy || name.trim() === user.username}>{busy ? 'Guardando…' : 'Guardar nombre'}</Button>
          </form>
        ))}
    </>
  );
}

function PasswordForm() {
  const { user, changePassword, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const { current, next, repeat } = Object.fromEntries(new FormData(e.currentTarget));
    if (next !== repeat) return toast('Las contraseñas nuevas no coinciden', 'err');
    setBusy(true);
    try {
      await changePassword(current, next);
      setOpen(false);
      toast('Contraseña guardada. Se cerraron las demás sesiones');
    } catch (err) { toast(err.message, 'err'); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="card linkcard" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name="lock" size={20} /><span className="grow">{user.hasPassword ? 'Cambiar mi contraseña' : 'Crear una contraseña'}</span><Icon name="chevron" size={18} />
      </button>
      {open && (
        <form className="card" onSubmit={submit}>
          {user.hasPassword && <Field label="Contraseña actual"><input className="input" type="password" name="current" autoComplete="current-password" required /></Field>}
          <Field label="Contraseña nueva" hint="Mínimo 8 caracteres"><input className="input" type="password" name="next" minLength={8} maxLength={72} autoComplete="new-password" required /></Field>
          <Field label="Repite la contraseña nueva"><input className="input" type="password" name="repeat" minLength={8} maxLength={72} autoComplete="new-password" required /></Field>
          <Button disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button>
        </form>
      )}
    </>
  );
}
