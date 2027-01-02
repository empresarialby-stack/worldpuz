import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { post } from '../api';
import { initData, startParam } from '../telegram';
import { Button, Field, Loader, PasswordInput } from '../components/UI';
import { BrandName, LogoMark } from '../components/Icons';

function Frame({ title, problem, children }) {
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-logo brand"><LogoMark size={56} /><BrandName /></div>
        <div className="auth-intro"><h1>{title}</h1></div>
        {problem && <p className="note" role="alert">{problem}</p>}
        {children}
      </div>
    </div>
  );
}

// Entrada desde Telegram. Quien ya unió su cuenta pasa sin hacer nada.
export function TelegramEntry() {
  const { telegramLogin, toast, user } = useApp();
  const [state, setState] = useState(null); // { name, link }
  const [have, setHave] = useState(false);
  const [other, setOther] = useState(false); // no quiere unir la cuenta que está abierta
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const enter = async (path, body, message) => {
    setProblem('');
    setBusy(true);
    try {
      const out = await telegramLogin(path, { initData, ...body });
      if (out.newcomer) setState(out);
      else if (message) toast(message);
    } catch (e) { setProblem(e.message); }
    setBusy(false);
  };
  const open = () => enter('', {});
  useEffect(() => { if (!started.current) { started.current = true; open(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (path, message) => (e) => { e.preventDefault(); enter(path, Object.fromEntries(new FormData(e.currentTarget)), message); };

  if (!state) return problem ? <Frame title="No se pudo entrar" problem={problem}><Button className="btn-block" disabled={busy} onClick={open}>Reintentar</Button></Frame> : <Loader label="Entrando con Telegram…" />;
  if (state.link) {
    return (
      <Frame title={`¿Eres ${state.link.username}?`} problem={problem}>
        <p className="code-intro">Uniremos tu Telegram a esa cuenta de WorldPuzz. Hazlo solo si tú abriste este enlace desde tu perfil.</p>
        <Button className="btn-lg btn-block" disabled={busy} onClick={() => enter('/link', { usePass: true }, 'Telegram unido a tu cuenta')}>Sí, entrar como {state.link.username}</Button>
        <div className="auth-alt"><button type="button" className="link-btn" onClick={() => setState({ ...state, link: null })}>No soy yo</button></div>
      </Frame>
    );
  }
  if (user && !user.telegramId && !other) {
    return (
      <Frame title={`Hola, ${user.username}`} problem={problem}>
        <p className="code-intro">Une esta cuenta a tu Telegram. Así entrarás sin contraseña cada vez que abras el bot. Solo hay que hacerlo una vez.</p>
        <Button className="btn-lg btn-block" disabled={busy} onClick={() => enter('/join', {}, 'Telegram unido a tu cuenta')}>{busy ? 'Uniendo…' : 'Unir y continuar'}</Button>
        <div className="auth-alt"><button type="button" className="link-btn" onClick={() => { setProblem(''); setOther(true); setHave(true); }}>Usar otra cuenta</button></div>
      </Frame>
    );
  }
  if (have) {
    return (
      <Frame title="Entra con tu cuenta" problem={problem}>
        <p className="code-intro">Si entras con Google, abre <b>worldpuzz.com</b> en tu navegador y toca <b>Abrir en Telegram</b> en tu perfil. Si tienes contraseña, escríbela aquí.</p>
        <form onSubmit={submit('/link', 'Telegram unido a tu cuenta')}>
          <Field label="Usuario o correo"><input className="input" name="identifier" autoComplete="username" required /></Field>
          <Field label="Contraseña"><PasswordInput name="password" autoComplete="current-password" required /></Field>
          <Button className="btn-lg btn-block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
        </form>
        <div className="auth-alt"><button type="button" className="link-btn" onClick={() => { setProblem(''); setHave(false); }}>Crear una cuenta nueva</button></div>
      </Frame>
    );
  }
  return (
    <Frame title="Crea tu cuenta" problem={problem}>
      <form onSubmit={submit('/create', 'Tu cuenta está lista')}>
        <Field label="Nombre de usuario" hint="De 3 a 20 letras, números o guiones bajos. Lo ven los demás"><input className="input" name="username" defaultValue={state.name} autoComplete="username" autoCapitalize="none" required /></Field>
        <Field label="Código de invitación (opcional)"><input className="input" name="ref" defaultValue={startParam.startsWith('r_') ? startParam.slice(2) : ''} /></Field>
        <Button className="btn-lg btn-block" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</Button>
      </form>
      <div className="auth-alt">¿Ya juegas en la web? <button type="button" className="link-btn" onClick={() => { setProblem(''); setHave(true); }}>Usar mi cuenta</button></div>
      <small className="session-note">Al crear una cuenta aceptas los <Link to="/terms">términos de uso</Link> y la <Link to="/privacy">política de privacidad</Link>.</small>
    </Frame>
  );
}

// Llegada al navegador desde la mini app, para lo que Telegram no deja hacer dentro: confirmar Google.
export function EnterPass() {
  const { enterPass } = useApp();
  const nav = useNavigate();
  const [pass] = useState(() => window.location.hash.slice(1));
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { post('/auth/pass/check', { pass }).then(o => setName(o.username)).catch(e => setProblem(e.message)); }, [pass]);
  const go = async () => {
    setBusy(true);
    try { await enterPass(pass); nav('/profile?google=1', { replace: true }); } catch (e) { setProblem(e.message); setName(''); }
    setBusy(false);
  };
  if (!name && !problem) return <Loader />;
  return (
    <Frame title={name ? `¿Eres ${name}?` : 'No se pudo entrar'} problem={problem}>
      {name ? (
        <>
          <p className="code-intro">Abrirás aquí tu cuenta de WorldPuzz para confirmar Google. Hazlo solo si vienes de Telegram.</p>
          <Button className="btn-lg btn-block" disabled={busy} onClick={go}>Sí, entrar como {name}</Button>
        </>
      ) : <Link className="btn btn-soft btn-block" to="/">Ir a Inicio</Link>}
    </Frame>
  );
}
