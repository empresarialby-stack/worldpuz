import { useSyncExternalStore } from 'react';

// Modo claro (el de salida) u oscuro. Se recuerda en este navegador; public/theme.js lo aplica al abrir la página.
const BAR = { light: '#ffffff', dark: '#08090b' };
const listeners = new Set();
const current = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
const paintBar = () => document.querySelector('meta[name=theme-color]')?.setAttribute('content', BAR[current()]);
paintBar();

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('wp_theme', theme); } catch { /* sin almacenamiento, dura hasta cerrar */ }
  paintBar();
  listeners.forEach(f => f());
}

export const useTheme = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, current);
