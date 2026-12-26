import React, { useEffect, useState } from 'react';
import Icon from './Icons';

// Avatar generado a partir de las iniciales y un color determinista.
export function Avatar({ name = '?', color = '#22e06b', size = 40, showDot = false }) {
  const initials = String(name).slice(0, 2).toUpperCase();
  return (
    <span className="avatar-wrap" style={{ width: size, height: size }}>
      <span className="avatar" style={{ width: size, height: size, background: `linear-gradient(140deg, ${color}, #1c2440)`, fontSize: size * 0.36 }}>
        {initials}
      </span>
      {showDot && <span className="avatar-dot" />}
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

export function Progress({ value, max = 100, variant = 'green' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="progress">
      <div className={`progress-fill progress-${variant}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide = false }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ icon = 'box', title, hint }) {
  return (
    <div className="empty">
      <Icon name={icon} size={38} />
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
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
          <button key={t.key} className={`tab ${active === t.key ? 'tab-active' : ''}`} onClick={() => onChange(t.key)}>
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
    <Button variant={ok ? 'success' : 'soft'} onClick={copy}>
      <Icon name={ok ? 'check' : 'copy'} size={16} /> {ok ? '¡Copiado!' : label}
    </Button>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts">
      {items.map(t => (
        <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
      ))}
    </div>
  );
}
