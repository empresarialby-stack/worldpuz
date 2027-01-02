import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Button, Field, PasswordInput, Problem } from './UI';

// Código pendiente. Se guarda en la pestaña: al ir a mirar el correo, el móvil puede recargar la página.
const KEY = 'worldpuz_code';
function readPending(kind) {
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY));
    return p && p.kind === kind && p.until > Date.now() ? p : null;
  } catch { return null; }
}

export const hasPendingCode = (kind) => !!readPending(kind);

// kind separa la pantalla de entrar o crear cuenta ('auth') de la de vincular en el perfil ('link').
export function usePendingCode(kind) {
  const [pending, set] = useState(() => readPending(kind));
  const setPending = (out) => {
    const p = out && { kind, ticket: out.ticket, email: out.email, minutes: out.minutes, until: Date.now() + out.minutes * 60000, resendAt: Date.now() + out.waitSeconds * 1000 };
    try { if (p) sessionStorage.setItem(KEY, JSON.stringify(p)); else sessionStorage.removeItem(KEY); } catch { /* sin permiso */ }
    set(p);
  };
  return [pending, setPending];
}

// `newPassword` pide además la contraseña nueva (contraseña olvidada).
export default function CodeForm({ pending, setPending, onDone, newPassword = false }) {
  const { confirmCode, resendCode, toast } = useApp();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const wait = Math.ceil((pending.resendAt - now) / 1000);

  const run = async (fn) => {
    setProblem('');
    setBusy(true);
    try { await fn(); } catch (e) { setProblem(e.message); setCode(''); setBusy(false); return; }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    if (newPassword && password.length < 8) return setProblem('La contraseña debe tener al menos 8 caracteres');
    run(async () => {
      const out = await confirmCode(pending.ticket, code, newPassword ? password : undefined);
      setPending(null);
      onDone(out);
    });
  };
  const again = () => run(async () => {
    setPending(await resendCode(pending.ticket));
    setCode('');
    toast('Te enviamos otro código');
  });

  return (
    <form onSubmit={submit}>
      <p className="code-intro">Enviamos un código de 6 números a <b>{pending.email}</b>. Vale durante {pending.minutes} minutos. Si no lo ves, mira en spam.</p>
      <Problem>{problem}</Problem>
      <Field label="Código">
        <input className="input code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} title="6 números" autoFocus required
          value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      </Field>
      {newPassword && <Field label="Contraseña nueva" hint="Mínimo 8 caracteres"><PasswordInput value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" maxLength={72} required /></Field>}
      <Button className="btn-lg btn-block" disabled={busy || code.length < 6}>{busy ? 'Un momento…' : newPassword ? 'Guardar y entrar' : 'Verificar cuenta'}</Button>
      <div className="code-actions">
        <button type="button" className="link-btn" disabled={busy || wait > 0} onClick={again}>{wait > 0 ? `Enviar otro en ${wait} s` : 'Enviar otro código'}</button>
        <button type="button" className="link-btn" disabled={busy} onClick={() => setPending(null)}>Volver a empezar</button>
      </div>
    </form>
  );
}
