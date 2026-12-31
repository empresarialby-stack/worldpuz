import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../api';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import { Button, Modal, Loader, Empty, Coins, PageHead } from '../components/UI';
import PlanChange from '../components/PlanChange';
import Icon from '../components/Icons';
import { cpz, usdt, dateShort } from '../format';

export default function Plans() {
  const { user, wallet, coin, config, toast, refreshMe } = useApp();
  const nav = useNavigate();
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = (quiet) => { setError(null); get('/plans').then(list => {
      setPlans(list);
      setSelected(s => s && (list.find(p => p.id === s.id) || null)); // la compra abierta enseña el precio de ahora
    }).catch(e => { if (quiet !== true) setError(e.message); }); };
  useEffect(() => load(), []);
  useChanges(['plans', 'roulette', 'settings'], load);

  const current = user?.plan;
  const short = selected && (wallet?.available || 0) < selected.price;

  const buy = async () => {
    setBusy(true);
    try {
      const out = await post(`/plans/${selected.id}/purchase`);
      toast(`Plan ${out.user.plan.name} activado`);
      setSelected(null);
    } catch (e) {
      toast(e.message, 'err');
      load();
    }
    await refreshMe();
    setBusy(false);
  };

  return (
    <>
      <PageHead title="Planes">Con un plan cobras más por cada puzzle, recibes monedas cada día{config?.ads?.puzzleForPlans ? '' : ' y no ves anuncios para canjear los puzzles'}. Cada uno muestra su precio y lo que devuelve en total. Solo puedes tener un plan a la vez.</PageHead>

      {current && (
        <div className="card current-plan">
          <span className="tile-icon"><Icon name="crown" size={20} /></span>
          <div className="grow"><b>Tu plan: {current.name}</b><small>Nivel {current.level}, activo hasta el {dateShort(current.expiresAt)}</small></div>
        </div>
      )}

      <PlanChange plan={current} />

      {error ? <Empty icon="info" title="No se pudieron cargar los planes" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>
        : !plans ? <Loader /> : plans.length === 0 ? <Empty icon="crown" title="Ahora no hay planes a la venta" hint="Puedes seguir jugando los puzzles gratis." /> : (
          <ul className="plans">
            {plans.map(p => {
              const mine = current?.id === p.id;
              const lower = !mine && current && current.level >= p.level;
              return (
                <li key={p.id} className={mine ? 'mine' : lower ? 'lower' : ''}>
                  <div className="plan-head"><span>Nivel {p.level}</span>{mine && <span className="badge ok">Activo</span>}</div>
                  <h2>{p.name}</h2>
                  <p className="price">{usdt(p.price)} <i>USDT por {p.durationDays} días</i></p>
                  <dl>
                    <div><dt>Puzzles al día</dt><dd>{p.puzzlesPerDay}</dd></div>
                    <div><dt>Por cada puzzle</dt><dd><Coins value={p.rewardCoins} plus /></dd></div>
                    <div><dt>Cada día</dt><dd><Coins value={p.dailyCoins} plus /></dd></div>
                    {p.extraSpins > 0 && <div><dt>Ruleta</dt><dd>+{p.extraSpins} al día</dd></div>}
                    {p.returns && <div className="plan-total"><dt>Devuelve en total</dt><dd>unos {usdt(p.returns.usdt)} USDT</dd></div>}
                  </dl>
                  <Button className="btn-block" variant={mine || lower ? 'soft' : 'primary'} disabled={mine || lower}
                    onClick={() => (user ? setSelected(p) : nav('/login', { state: { from: { pathname: '/plans' } } }))}>
                    {mine ? 'Es tu plan' : lower ? 'Inferior al tuyo' : current ? 'Cambiar a este plan' : 'Elegir plan'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Plan ${selected.name}` : ''}>
        {selected && (
          <>
            {current && (
              <div className="warn" role="alert">
                <Icon name="info" size={20} />
                <p><b>Perderás tu plan {current.name}.</b> Se cierra al comprar este, aunque le queden días, y no se devuelve su precio.</p>
              </div>
            )}
            <dl className="lines">
              <div><dt>Precio</dt><dd>{usdt(selected.price)} USDT</dd></div>
              <div><dt>Tu saldo</dt><dd>{usdt(wallet?.available)} USDT</dd></div>
              <div><dt>Incluye</dt><dd>{selected.puzzlesPerDay} puzzles al día de +{cpz(selected.rewardCoins)} {coin.symbol}</dd></div>
              <div><dt>Duración</dt><dd>{selected.durationDays} días</dd></div>
              {selected.returns && <div><dt>Devuelve en total</dt><dd>unos {cpz(selected.returns.coins)} {coin.symbol} ({usdt(selected.returns.usdt)} USDT)</dd></div>}
            </dl>
            <p className="muted small">Es el total si completas todos los puzzles{selected.extraSpins > 0 ? ', con el premio medio de la ruleta' : ''} y el valor actual de {coin.symbol}.</p>
            {!current && selected.puzzlesPerDay < (config?.freePuzzles || 0) && <p className="muted small">Ahora, sin plan, tienes {config.freePuzzles} puzzles al día. Con este plan serán {selected.puzzlesPerDay}.</p>}
            {short ? (
              <>
                <p className="muted">Te faltan {usdt(selected.price - (wallet?.available || 0))} USDT. Puedes depositar o cambiar tus {coin.symbol}.</p>
                <div className="actions">
                  <Button variant="primary" onClick={() => nav('/profile/deposits')}>Depositar</Button>
                  <Button variant="soft" onClick={() => nav('/profile/swap')}>Cambiar {coin.symbol}</Button>
                </div>
              </>
            ) : (
              <Button className="btn-block" variant="primary" onClick={buy} disabled={busy}>
                {busy ? 'Activando…' : current ? `Perder ${current.name} y pagar ${usdt(selected.price)} USDT` : `Pagar ${usdt(selected.price)} USDT`}
              </Button>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
