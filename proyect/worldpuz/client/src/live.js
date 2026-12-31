import { useEffect, useRef } from 'react';

// Tiempo real de la web. El servidor dice qué cambió y cada pantalla abierta vuelve a pedir sus
// datos. El tema '*' significa «puede haber cambiado todo» (al reconectar o volver a la pestaña).
const listeners = new Set();
const waiting = new Map();

// Varios avisos seguidos del mismo tema cuentan como uno.
export function emitChange(topic) {
  if (waiting.has(topic)) return;
  waiting.set(topic, setTimeout(() => {
    waiting.delete(topic);
    listeners.forEach(fn => fn(topic));
  }, 250));
}

// Llama a fn(true) cuando cambia alguno de los temas. El `true` pide una carga silenciosa:
// si falla, se queda lo que ya se veía.
export function useChanges(topics, fn) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  const key = topics.join();
  useEffect(() => {
    const on = (topic) => { if (topic === '*' || key.split(',').includes(topic)) latest.current(true); };
    listeners.add(on);
    return () => listeners.delete(on);
  }, [key]);
}
