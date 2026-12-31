import { useEffect, useRef } from 'react';
import { API_BASE } from '../api';
import { getAdminToken } from './adminApi';

// Tiempo real del panel. El servidor dice qué cambió ({ topic, title?, body? }) y cada
// pantalla vuelve a pedir sus datos. El tema '*' significa «puede haber cambiado todo».
const listeners = new Set();
const emit = (event) => listeners.forEach(fn => fn(event));

const POLL_MS = 15000;  // sin conexión en vivo
const RETRY_MS = 5000;

export function connectLive(onStatus) {
  let ws;
  let retry;
  let stopped = false;
  let live = false;
  const connect = () => {
    const url = new URL(`${API_BASE || window.location.origin}/ws`);
    url.protocol = url.protocol.replace('http', 'ws');
    ws = new WebSocket(url);
    ws.onopen = () => { ws.send(JSON.stringify({ token: getAdminToken() })); live = true; onStatus(true); emit({ topic: '*' }); }; // lo perdido mientras no había conexión
    ws.onmessage = (ev) => { const { type, payload } = JSON.parse(ev.data); if (type === 'admin') emit(payload); };
    ws.onclose = () => {
      if (stopped) return;
      live = false;
      onStatus(false);
      retry = setTimeout(connect, RETRY_MS);
    };
  };
  connect();
  const poll = setInterval(() => { if (!live) emit({ topic: '*' }); }, POLL_MS);
  const visible = () => { if (!document.hidden) emit({ topic: '*' }); }; // al volver a la pestaña o desbloquear el móvil
  document.addEventListener('visibilitychange', visible);
  return () => {
    stopped = true;
    clearTimeout(retry);
    clearInterval(poll);
    document.removeEventListener('visibilitychange', visible);
    ws.close();
  };
}

// Llama a fn cuando cambia alguno de los temas. Sin temas, con cualquier cambio.
export function useLive(topics, fn) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  const key = topics ? topics.join() : '';
  useEffect(() => {
    const on = (event) => { if (!key || event.topic === '*' || key.split(',').includes(event.topic)) latest.current(event); };
    listeners.add(on);
    return () => listeners.delete(on);
  }, [key]);
}
