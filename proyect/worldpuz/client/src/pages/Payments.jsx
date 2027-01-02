import React, { useCallback, useEffect, useState } from 'react';
import { get } from '../api';
import { useChanges } from '../live';
import { Button, Empty, Loader, PageHead } from '../components/UI';
import { dateTime, usdt } from '../format';

// Retiros ya pagados, con su transacción en la red. Es pública: se ve sin entrar.
export default function Payments() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback((quiet) => { setError(null); get('/payments').then(setData).catch(e => { if (quiet !== true) setError(e.message); }); }, []);
  useEffect(() => load(), [load]);
  useChanges(['activity'], load);
  if (error) return <Empty icon="info" title="No se pudieron cargar los pagos" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;
  return (
    <>
      <PageHead title="Pagos">Retiros que WorldPuzz ya ha enviado a sus usuarios. Abre cada transacción para comprobarla en la red.</PageHead>
      {data.count === 0 ? <Empty icon="withdraw" title="Todavía no hay pagos" hint="Cuando se envíe el primer retiro, aparecerá aquí con su transacción." /> : (
        <>
          <dl className="figures card">
            <div><dt>Total pagado</dt><dd>{usdt(data.total)} <i>USDT</i></dd></div>
            <div><dt>Retiros</dt><dd>{data.count}</dd></div>
            <div><dt>Usuarios pagados</dt><dd>{data.users}</dd></div>
          </dl>
          <section className="card">
            <h2>{data.count > data.list.length ? `Últimos ${data.list.length} pagos` : 'Todos los pagos'}</h2>
            <ul className="rows">
              {data.list.map(p => (
                <li key={p.id}>
                  <span className="grow"><b>{p.username}</b><small>{p.network}, {dateTime(p.paidAt)}</small></span>
                  <span className="right"><b className="plus">{usdt(p.amount)} USDT</b>{p.url && <small><a href={p.url} target="_blank" rel="noopener noreferrer">Ver transacción</a></small>}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
