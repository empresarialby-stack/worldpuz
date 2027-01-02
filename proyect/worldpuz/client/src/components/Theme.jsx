import React from 'react';
import { setTheme, useTheme } from '../theme';
import Icon from './Icons';

// Botón de la cabecera: pasa de un modo al otro.
export function ThemeButton() {
  const dark = useTheme() === 'dark';
  return (
    <button type="button" className="bell-btn theme-btn" aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      <Icon name={dark ? 'sun' : 'moon'} size={19} />
    </button>
  );
}

// Elección en el perfil: en teléfonos estrechos el botón no cabe en la cabecera.
export function ThemePicker() {
  const theme = useTheme();
  return (
    <section className="card theme-pick">
      <h2>Apariencia</h2>
      <div className="actions">
        {[['light', 'sun', 'Claro'], ['dark', 'moon', 'Oscuro']].map(([id, icon, label]) => (
          <button key={id} type="button" className={`tab${theme === id ? ' active' : ''}`} aria-pressed={theme === id} onClick={() => setTheme(id)}><Icon name={icon} size={16} />&nbsp;{label}</button>
        ))}
      </div>
    </section>
  );
}
