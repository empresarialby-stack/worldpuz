import React, { useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field } from '../components/UI';
import { LogoMark } from '../components/Icons';
import GoogleButton from '../components/GoogleButton';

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
      toast('¡Bienvenido de nuevo!');
      nav(location.state?.from?.pathname || '/', { replace: true });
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
        <div className="auth-logo">
          <LogoMark size={58} />
          <div className="auth-title">Worldpuz</div>
          <small>Resuelve puzzles de criptomonedas y gana recompensas</small>
        </div>
        <form onSubmit={submit}>
          <Field label="USUARIO O CORREO (GMAIL)">
            <input className="input" value={identifier} onChange={e => setIdentifier(e.target.value)}
              placeholder="Tu usuario o Gmail" autoComplete="username" required />
          </Field>
          <Field label="CONTRASEÑA">
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="Tu contraseña" autoComplete="current-password" required />
          </Field>
          <Button className="btn-lg" disabled={busy || googleBusy}>{busy ? 'Entrando…' : 'Iniciar sesión'}</Button>
        </form>
        <div className="auth-divider"><span>o</span></div>
        <GoogleButton onCredential={onGoogle} onError={(m) => toast(m, 'err')} />
        {googleBusy && <small style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Validando con Google…</small>}
        <div className="auth-alt">
          ¿No tienes cuenta? <Link to="/register">Regístrate gratis</Link>
        </div>
        <small className="session-note">La sesión queda fija en este dispositivo.</small>
      </div>
    </div>
  );
}
