import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field } from '../components/UI';
import { LogoMark } from '../components/Icons';
import GoogleButton from '../components/GoogleButton';

export default function Register() {
  const { register, googleLogin, toast } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const refParam = params.get('ref') || '';
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    ref: refParam
  });
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) return toast('La contraseña debe tener al menos 8 caracteres', 'err');
    setBusy(true);
    try {
      await register({ ...form, ref: form.ref.trim() || undefined });
      toast('¡Cuenta creada! Bienvenido a Worldpuz');
      nav('/', { replace: true });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (credential) => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      await googleLogin(credential, form.ref.trim() || refParam || undefined);
      toast('Cuenta lista con Google. ¡Bienvenido!');
      nav('/', { replace: true });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-logo">
          <LogoMark size={58} />
          <div className="auth-title">Crea tu cuenta</div>
          <small>Únete a la comunidad de Worldpuz</small>
        </div>
        <form onSubmit={submit}>
          <Field label="NOMBRE DE USUARIO" hint="3-20 caracteres: letras, números o _">
            <input className="input" value={form.username} onChange={set('username')} placeholder="Tu alias cripto" required />
          </Field>
          <Field label="CORREO (GMAIL)">
            <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="tucorreo@gmail.com" required />
          </Field>
          <Field label="CONTRASEÑA" hint="Mínimo 8 caracteres">
            <input className="input" type="password" value={form.password} onChange={set('password')} placeholder="Elige una contraseña segura" required />
          </Field>
          <Field label="CÓDIGO DE INVITACIÓN (OPCIONAL)">
            <input className="input" value={form.ref} onChange={set('ref')} placeholder="Código de quien te invitó" />
          </Field>
          <Button className="btn-lg" disabled={busy || googleBusy}>{busy ? 'Creando cuenta…' : 'Registrarme'}</Button>
        </form>
        <div className="auth-divider"><span>o</span></div>
        <GoogleButton onCredential={onGoogle} onError={(m) => toast(m, 'err')} />
        {googleBusy && <small style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Vinculando tu cuenta de Google…</small>}
        <div className="auth-alt">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </div>
        <small className="session-note">La sesión queda fija en este dispositivo.</small>
      </div>
    </div>
  );
}
