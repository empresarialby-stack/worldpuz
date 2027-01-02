import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Button, Field, Loader, PasswordInput, Problem } from '../components/UI';
import { BrandName, LogoMark } from '../components/Icons';
import GoogleButton from '../components/GoogleButton';
import CodeForm, { usePendingCode } from '../components/CodeForm';

export default function Register() {
  const { register, googleLogin, toast, config } = useApp();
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
  const [problem, setProblem] = useState('');
  const [pending, setPending] = usePendingCode('auth');
  const google = !!config?.google?.clientId;
  const onlyGoogle = !!config?.google?.onlySignup;
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const enterApp = (message = 'Tu cuenta está lista') => {
    toast(message);
    nav('/', { replace: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (onlyGoogle) return;
    setProblem('');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(form.username.trim())) return setProblem('El nombre de usuario debe tener de 3 a 20 letras sin tilde, números o guiones bajos, sin espacios');
    if (form.password.length < 8) return setProblem('La contraseña debe tener al menos 8 caracteres');
    setBusy(true);
    try {
      const out = await register({ ...form, username: form.username.trim(), ref: form.ref.trim() || undefined });
      if (out.codeRequired) setPending(out);
      else enterApp(config.google?.toPlay ? 'Cuenta creada. Ahora confirma tu cuenta de Google' : undefined);
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (answer) => {
    if (googleBusy) return;
    setProblem('');
    setGoogleBusy(true);
    try {
      const out = await googleLogin(answer, form.ref.trim() || undefined, form.username.trim() || undefined);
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
          <h1>{pending ? 'Verifica tu cuenta' : 'Crea tu cuenta'}</h1>
          {refParam && <p className="badge ok">Te invitaron con el código {refParam}</p>}
        </div>
        {pending ? <CodeForm pending={pending} setPending={setPending} onDone={() => enterApp()} /> : !config ? <Loader /> : (
          <>
            <form onSubmit={submit}>
              <Field label={onlyGoogle ? 'Nombre de usuario (opcional)' : 'Nombre de usuario'} hint="De 3 a 20 letras, números o guiones bajos. Lo ven los demás">
                <input className="input" value={form.username} onChange={set('username')} autoComplete="username" autoCapitalize="none" spellCheck="false" required={!onlyGoogle} />
              </Field>
              {!onlyGoogle && (
                <>
                  <Field label={google ? 'Correo de tu cuenta de Google' : 'Correo de Gmail'} hint={config.google?.toPlay ? 'Al entrar te pediremos confirmarla' : undefined}>
                    <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="tucorreo@gmail.com" autoComplete="email" required />
                  </Field>
                  <Field label="Contraseña" hint="Mínimo 8 caracteres. Con ella volverás a entrar">
                    <PasswordInput value={form.password} onChange={set('password')} autoComplete="new-password" required />
                  </Field>
                </>
              )}
              <Field label="Código de invitación (opcional)">
                <input className="input" value={form.ref} onChange={set('ref')} />
              </Field>
              <Problem>{problem}</Problem>
              {!onlyGoogle && <Button className="btn-lg btn-block" disabled={busy || googleBusy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</Button>}
            </form>
            {google && !onlyGoogle && <div className="auth-divider"><span>o</span></div>}
            <GoogleButton onGoogle={onGoogle} busy={googleBusy} />
            {config.oneAccountPerDevice && <small className="session-note">Solo se permite una cuenta por teléfono. Para comprobarlo guardamos un identificador de este dispositivo.</small>}
          </>
        )}
        <div className="auth-alt">
          ¿Ya tienes cuenta? <Link to={`/login${refParam ? `?ref=${encodeURIComponent(refParam)}` : ''}`}>Inicia sesión</Link>
        </div>
        <small className="session-note">Al crear una cuenta aceptas los <Link to="/terms" target="_blank">términos de uso</Link> y la <Link to="/privacy" target="_blank">política de privacidad</Link>.</small>
        <small className="session-note">Tu sesión se mantiene abierta en este dispositivo.</small>
      </div>
    </div>
  );
}
