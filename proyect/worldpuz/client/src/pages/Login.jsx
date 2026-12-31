import React, { useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field } from '../components/UI';
import { LogoMark } from '../components/Icons';
import GoogleButton from '../components/GoogleButton';

export default function Login() {
  const { login, googleLogin, toast, config } = useApp();
  const nav = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const google = !!config?.google?.clientId;

  const submit = async (e) => {
    e.preventDefault();
    setProblem('');
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      toast('Sesión iniciada');
      nav(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (credential) => {
    if (googleBusy) return;
    setProblem('');
    setGoogleBusy(true);
    try {
      await googleLogin(credential, params.get('ref') || undefined);
      toast('Sesión iniciada con Google');
      nav(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setProblem(err.message);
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
        {problem && <p className="note" role="alert">{problem}</p>}
        <GoogleButton onCredential={onGoogle} />
        {googleBusy && <small className="session-note">Validando con Google…</small>}
        {google && <div className="auth-divider"><span>o con tu contraseña</span></div>}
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
        <div className="auth-alt">
          ¿No tienes cuenta? <Link to={`/register${params.get('ref') ? `?ref=${encodeURIComponent(params.get('ref'))}` : ''}`}>Crea una gratis</Link>
        </div>
        <small className="session-note">Tu sesión se mantiene abierta en este dispositivo.</small>
      </div>
    </div>
  );
}
