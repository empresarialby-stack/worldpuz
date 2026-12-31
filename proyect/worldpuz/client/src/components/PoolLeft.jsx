import React, { useEffect, useRef, useState } from 'react';
import { cpz } from '../format';
import { Progress } from './UI';

const SHOW_MS = 3500;

// Puzzles que quedan en el pool. Cuando entre todos resuelven alguno, sale al lado lo que bajó: -2.
export default function PoolLeft({ pool }) {
  const last = useRef(pool);
  const [drop, setDrop] = useState(null);
  useEffect(() => {
    // Lo resuelto es lo que baja descontando que la administración haya ampliado el pool.
    const solved = (last.current.left - pool.left) + (pool.size - last.current.size);
    last.current = pool;
    if (solved > 0) setDrop(d => ({ n: solved, id: (d?.id || 0) + 1 }));
  }, [pool.left, pool.size]);
  useEffect(() => {
    if (!drop) return undefined;
    const t = setTimeout(() => setDrop(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [drop]);
  return (
    <div className="pool">
      <span>Quedan <b>{cpz(pool.left)}</b> de {cpz(pool.size)} {pool.size === 1 ? 'puzzle' : 'puzzles'} {drop && <strong key={drop.id} className="pool-drop">-{drop.n}</strong>}</span>
      <Progress value={pool.left} max={pool.size} />
    </div>
  );
}
