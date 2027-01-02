import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon, { CoinMark } from './Icons';
import { cpz } from '../format';
import { assetUrl } from '../asset';

// Foto de perfil o, si no hay, las iniciales.
export function Avatar({ name = '?', photo = null, size = 36 }) {
  const [failed, setFailed] = useState(null);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * .36 }} aria-hidden="true">
      {photo && failed !== photo ? <img src={assetUrl(photo)} alt="" width={size} height={size} onError={() => setFailed(photo)} /> : String(name).slice(0, 2).toUpperCase()}
    </span>
  );
}

export function Card({ children, className = '', onClick, glow = false, style }) {
  return (
    <div className={`card ${glow ? 'card-glow' : ''} ${className}`} onClick={onClick} style={style}>
      {children}
    </div>
  );
}

export function Button({ children, variant = 'primary', className = '', ...rest }) {
  return (
    <button className={`btn btn-${variant} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Pill({ children, variant = 'dark', className = '' }) {
  return <span className={`pill pill-${variant} ${className}`}>{children}</span>;
}

export function Progress({ value, max = 100, variant = '' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="progress">
      <div className={`progress-fill ${variant}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// Ventana sobre la página. Con `locked` no se cierra al tocar fuera ni con Escape.
export function Modal({ open, onClose, title, children, wide = false, locked = false }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = locked ? null : onClose;
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    box.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close.current?.();
      if (e.key !== 'Tab') return;
      const items = [...box.current.querySelectorAll('button:not(:disabled), a[href], input, select, textarea')];
      if (!items.length) return;
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || document.activeElement === box.current) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) close.current?.(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <div className="modal-head">
          <h3>{title}</h3>
          {!locked && <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18} /></button>}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ icon = 'info', title, hint, children }) {
  return (
    <div className="empty">
      <Icon name={icon} size={34} />
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
      {children}
    </div>
  );
}

export function Loader({ label = 'Cargando…' }) {
  return (
    <div className="loader">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs-scroll">
      <div className="tabs">
        {tabs.map(t => (
          <button type="button" key={t.key} aria-pressed={active === t.key} className={`tab ${active === t.key ? 'tab-active' : ''}`} onClick={() => onChange(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// Contraseña con un botón para verla: en el teléfono es fácil escribirla mal.
export function PasswordInput(props) {
  const [seen, setSeen] = useState(false);
  return (
    <span className="input-group password-input">
      <input className="input" {...props} type={seen ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck="false" />
      <button type="button" className="btn btn-soft btn-sm" aria-pressed={seen} onClick={() => setSeen(s => !s)}>{seen ? 'Ocultar' : 'Ver'}</button>
    </span>
  );
}

// Aviso de error de un formulario. Se lleva a la vista, porque en el teléfono puede quedar fuera.
export function Problem({ children }) {
  const ref = useRef(null);
  useEffect(() => { if (children) ref.current?.scrollIntoView({ block: 'nearest' }); }, [children]);
  return children ? <p className="note" role="alert" ref={ref}>{children}</p> : null;
}

// Cuenta atrás de copiado al portapapeles.
export function CopyButton({ text, label = 'Copiar', onDone }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setOk(true);
    onDone && onDone();
    setTimeout(() => setOk(false), 2000);
  };
  return (
    <Button type="button" variant={ok ? 'success' : 'soft'} onClick={copy}>
      <Icon name={ok ? 'check' : 'copy'} size={16} /> {ok ? '¡Copiado!' : label}
    </Button>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts" role="status">
      {items.map(t => (
        t.to ? <Link key={t.id} to={t.to} className={`toast toast-${t.type}`}>{t.message}</Link>
          : <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
      ))}
    </div>
  );
}

// Cantidad de CoinsPuzz con su moneda.
export function Coins({ value, plus = false, size = 16 }) {
  return <span className="coins"><CoinMark size={size} />{plus ? '+' : ''}{cpz(value)}</span>;
}

export function PageHead({ title, children }) {
  return <div className="page-head"><h1>{title}</h1>{children && <p>{children}</p>}</div>;
}

// Archivo privado (comprobantes y adjuntos): se descarga con la sesión de quien lo ve.
export function PrivateFile({ url, token, alt }) {
  const [file, setFile] = useState(null);
  useEffect(() => {
    let stop = false;
    let src;
    setFile(null);
    fetch(assetUrl(url), { headers: { Authorization: `Bearer ${token}` } })
      .then(r => { if (!r.ok) throw new Error(); return r.blob(); })
      .then(b => { if (!stop) { src = URL.createObjectURL(b); setFile({ src, image: b.type.startsWith('image/') }); } })
      .catch(() => { if (!stop) setFile({ error: true }); });
    return () => { stop = true; if (src) URL.revokeObjectURL(src); };
  }, [url, token]);
  if (!file) return <small>Cargando archivo…</small>;
  if (file.error) return <small>El archivo ya no está disponible.</small>;
  return file.image ? <img src={file.src} alt={alt} /> : <a href={file.src} target="_blank" rel="noreferrer">Abrir archivo</a>;
}
