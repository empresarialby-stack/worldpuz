import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field } from '../components/UI';
import { LogoMark } from '../components/Icons';
import GoogleButton, { googleEnabled } from '../components/GoogleButton';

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
      toast('Cuenta creada');
      nav('/', { replace: true });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const onGoogleError = useCallback((m) => toast(m, 'err'), [toast]);
  const googleRef = useRef();
  const onGoogle = useCallback((credential) => googleRef.current(credential), []);
  googleRef.current = async (credential) => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      await googleLogin(credential, form.ref.trim() || refParam || undefined);
      toast('Cuenta lista con Google');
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
        <Link to="/" className="auth-logo" aria-label="Volver a Inicio"><LogoMark size={56} /></Link>
        <div className="auth-intro">
          <h1>Crea tu cuenta</h1>
          {refParam && <p className="badge ok">Te invitaron con el código {refParam}</p>}
        </div>
        <form onSubmit={submit}>
          <Field label="Nombre de usuario" hint="De 3 a 20 letras, números o guiones bajos">
            <input className="input" value={form.username} onChange={set('username')} autoComplete="username" required />
          </Field>
          <Field label="Correo de Gmail">
            <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="tucorreo@gmail.com" autoComplete="email" required />
          </Field>
          <Field label="Contraseña" hint="Mínimo 8 caracteres">
            <input className="input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" required />
          </Field>
          <Field label="Código de invitación (opcional)">
            <input className="input" value={form.ref} onChange={set('ref')} />
          </Field>
          <Button className="btn-lg btn-block" disabled={busy || googleBusy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</Button>
        </form>
        {googleEnabled && <div className="auth-divider"><span>o</span></div>}
        <GoogleButton onCredential={onGoogle} onError={onGoogleError} />
        {googleBusy && <small style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Vinculando tu cuenta de Google…</small>}
        <div className="auth-alt">
          ¿Ya tienes cuenta? <Link to={`/login${refParam ? `?ref=${encodeURIComponent(refParam)}` : ''}`}>Inicia sesión</Link>
        </div>
        <small className="session-note">Tu sesión se mantiene abierta en este dispositivo.</small>
      </div>
    </div>
  );
}
