import React, { useEffect, useState } from 'react';

const two = (n) => String(n).padStart(2, '0');

// Cuenta atrás en horas, minutos y segundos. Llama a onEnd una vez al llegar a cero.
// Con `days` separa los días.
export default function Countdown({ to, onEnd, days = false }) {
  const [left, setLeft] = useState(() => Math.max(0, to - Date.now()));
  useEffect(() => {
    const tick = () => {
      const ms = Math.max(0, to - Date.now());
      setLeft(ms);
      if (ms === 0) { clearInterval(t); setTimeout(onEnd, 1200); }
    };
    const t = setInterval(tick, 1000);
    tick();
    return () => clearInterval(t);
  }, [to, onEnd]);
  const s = Math.ceil(left / 1000);
  const hours = Math.floor(s / 3600);
  const parts = [...(days ? [[Math.floor(hours / 24), 'd'], [hours % 24, 'h']] : [[hours, 'h']]), [Math.floor(s / 60) % 60, 'min'], [s % 60, 's']];
  return (
    <div className="countdown" role="timer" aria-label={`${hours} horas y ${Math.floor(s / 60) % 60} minutos`}>
      {parts.map(([n, unit]) => <span key={unit}><b>{two(n)}</b><small>{unit}</small></span>)}
    </div>
  );
}
