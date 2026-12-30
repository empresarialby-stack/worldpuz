import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field } from '../components/UI';
import { LogoMark } from '../components/Icons';
import GoogleButton, { googleEnabled } from '../components/GoogleButton';

export default function Login() {
  const { login, googleLogin, toast } = useApp();
  const nav = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      toast('Sesión iniciada');
      nav(location.state?.from?.pathname || '/', { replace: true });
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
      await googleLogin(credential, params.get('ref') || undefined);
      toast('Sesión iniciada con Google');
      nav(location.state?.from?.pathname || '/', { replace: true });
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
          <h1>Entra en Worldpuz</h1>
        </div>
        <form onSubmit={submit}>
          <Field label="Usuario o correo">
            <input className="input" value={identifier} onChange={e => setIdentifier(e.target.value)}
              autoComplete="username" required />
          </Field>
          <Field label="Contraseña">
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)}
              autoComplete="current-password" required />
          </Field>
          <Button className="btn-lg btn-block" disabled={busy || googleBusy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
        </form>
        {googleEnabled && <div className="auth-divider"><span>o</span></div>}
        <GoogleButton onCredential={onGoogle} onError={onGoogleError} />
        {googleBusy && <small style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Validando con Google…</small>}
        <div className="auth-alt">
          ¿No tienes cuenta? <Link to={`/register${params.get('ref') ? `?ref=${encodeURIComponent(params.get('ref'))}` : ''}`}>Crea una gratis</Link>
        </div>
        <small className="session-note">Tu sesión se mantiene abierta en este dispositivo.</small>
      </div>
    </div>
  );
}
