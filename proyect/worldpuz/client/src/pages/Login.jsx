import React, { useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { post } from '../api';
import { useApp } from '../context/AppContext';
import { Button, Field, PasswordInput, Problem } from '../components/UI';
import { BrandName, LogoMark } from '../components/Icons';
import GoogleButton from '../components/GoogleButton';
import CodeForm, { usePendingCode } from '../components/CodeForm';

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
  const [pending, setPending] = usePendingCode('auth');
  const google = !!config?.google?.clientId;
  const [reset, setReset] = usePendingCode('reset'); // contraseña olvidada, con el código enviado
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState('');

  const askReset = async (e) => {
    e.preventDefault();
    setProblem('');
    setBusy(true);
    try { setReset(await post('/auth/forgot', { email: email.trim() })); setForgot(false); } catch (err) { setProblem(err.message); }
    setBusy(false);
  };
  const openForgot = () => { setProblem(''); setEmail(identifier.includes('@') ? identifier.trim() : ''); setForgot(true); };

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

  const enterApp = () => {
    toast('Sesión iniciada con Google');
    nav(location.state?.from?.pathname || '/', { replace: true });
  };

  const onGoogle = async (answer) => {
    if (googleBusy) return;
    setProblem('');
    setGoogleBusy(true);
    try {
      const out = await googleLogin(answer, params.get('ref') || undefined);
      if (out.codeRequired) setPending(out);
      else enterApp();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Link to="/" className="auth-logo brand" aria-label="WorldPuzz, volver a Inicio"><LogoMark size={56} /><BrandName /></Link>
        <div className="auth-intro">
          <h1>{pending ? 'Verifica tu cuenta' : reset || forgot ? 'Cambia tu contraseña' : 'Entra en WorldPuzz'}</h1>
        </div>
        {pending ? <CodeForm pending={pending} setPending={setPending} onDone={enterApp} /> : reset ? <CodeForm pending={reset} setPending={setReset} newPassword onDone={() => { toast('Contraseña cambiada'); nav('/', { replace: true }); }} /> : forgot ? (
          <form onSubmit={askReset}>
            <p className="code-intro">Escribe el correo de tu cuenta. Te enviaremos un código para poner otra contraseña.</p>
            <Field label="Correo"><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tucorreo@gmail.com" autoComplete="email" required /></Field>
            <Problem>{problem}</Problem>
            <Button className="btn-lg btn-block" disabled={busy}>{busy ? 'Enviando el código…' : 'Solicitar código'}</Button>
            <div className="auth-alt"><button type="button" className="link-btn" onClick={() => { setProblem(''); setForgot(false); }}>Volver</button></div>
          </form>
        ) : <>
        <GoogleButton onGoogle={onGoogle} busy={googleBusy} />
        {google && <div className="auth-divider"><span>o con tu contraseña</span></div>}
        <form onSubmit={submit}>
          <Field label="Usuario o correo">
            <input className="input" value={identifier} onChange={e => setIdentifier(e.target.value)}
              autoComplete="username" autoCapitalize="none" spellCheck="false" required />
          </Field>
          <Field label="Contraseña">
            <PasswordInput value={password} onChange={e => setPassword(e.target.value)}
              autoComplete="current-password" required />
          </Field>
          <Problem>{problem}</Problem>
          <Button className="btn-lg btn-block" disabled={busy || googleBusy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
        </form>
        {config?.emailCode && <div className="auth-alt"><button type="button" className="link-btn" onClick={openForgot}>¿Olvidaste tu contraseña?</button></div>}
        <div className="auth-alt">
          ¿No tienes cuenta? <Link to={`/register${params.get('ref') ? `?ref=${encodeURIComponent(params.get('ref'))}` : ''}`}>Crea una gratis</Link>
        </div>
        </>}
        <small className="session-note">Tu sesión se mantiene abierta en este dispositivo.</small>
      </div>
    </div>
  );
}
