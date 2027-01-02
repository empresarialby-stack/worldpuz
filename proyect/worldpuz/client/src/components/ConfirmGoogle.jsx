import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { getToken, post } from '../api';
import { initData, inTelegram, openOutside } from '../telegram';
import { Button, Field } from './UI';
import GoogleButton from './GoogleButton';
import CodeForm, { usePendingCode } from './CodeForm';

// El servidor no pide la contraseña a quien entró hace menos de 10 minutos. Aquí solo decide si se enseña el campo.
function justEntered() {
  try { return Date.now() / 1000 - JSON.parse(atob(getToken().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).iat < 9 * 60; } catch { return false; }
}

// Google no funciona dentro de Telegram: se abre el navegador con la misma cuenta.
function GoogleOutside() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { openOutside(`${window.location.origin}/enter#${(await post('/auth/pass', { to: 'web', initData })).pass}`); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  return <><p className="code-intro">Google se confirma en el navegador de tu teléfono. Después vuelve a Telegram.</p><Button className="btn-block" disabled={busy} onClick={go}>Abrir el navegador</Button></>;
}

// Botón de Google para la cuenta abierta. Su correo pasa a ser el de la cuenta.
export const GoogleConfirm = () => (inTelegram ? <GoogleOutside /> : <GoogleHere />);
function GoogleHere() {
  const { linkGoogle, toast } = useApp();
  const [pending, setPending] = usePendingCode('link');
  const [needed, setNeeded] = useState(() => !justEntered());
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const done = () => toast('Cuenta de Google confirmada');
  const link = async (answer) => {
    if (busy) return;
    setProblem('');
    if (needed && !password) return setProblem('Escribe primero tu contraseña de WorldPuzz');
    setBusy(true);
    try {
      const out = await linkGoogle(answer, password || undefined);
      if (out.codeRequired) setPending(out);
      else done();
    } catch (err) {
      if (err.code === 'PASSWORD_NEEDED') setNeeded(true);
      setProblem(err.message);
    }
    setBusy(false);
  };
  if (pending) return <CodeForm pending={pending} setPending={setPending} onDone={done} />;
  return (
    <>
      {problem && <p className="error-text" role="alert">{problem}</p>}
      {needed && (
        <Field label="Tu contraseña de WorldPuzz">
          <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
      )}
      <GoogleButton onGoogle={link} busy={busy} />
    </>
  );
}

// Aviso para quien creó su cuenta a mano: sale en todas las páginas hasta que confirma.
export default function ConfirmGoogle() {
  const { user } = useApp();
  return (
    <section className="card confirm-google">
      <h2>Confirma tu cuenta de Google</h2>
      <p className="muted">{user.email && `Escribiste ${user.email}. `}Confírmala para jugar, ganar premios y retirar. Si eliges otra, tu cuenta usará el correo de esa.</p>
      <GoogleConfirm />
    </section>
  );
}
