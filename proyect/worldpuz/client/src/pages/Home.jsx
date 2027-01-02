import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import { get } from '../api';
import LiveBanner from '../components/LiveBanner';
import EventCard from '../components/EventCard';
import Ranking from '../components/Ranking';
import { Progress } from '../components/UI';
import Icon, { CoinMark } from '../components/Icons';
import { cpz, rate, usdt } from '../format';
import { piecePath } from '../game/puzzle';

export default function Home() {
  const { user, coin, config, event } = useApp();
  const running = event?.status === 'active';
  return (
    <>
      {running && <EventCard />}
      <section className="hero">
        <div>
          <h1>Completa puzzles y gana <em>{coin.name}</em></h1>
          <p>Coloca las piezas, completa tareas e invita a tus amigos. Cada premio suma {coin.symbol}, la moneda de WorldPuzz, que puedes cambiar por USDT.</p>
          <div className="actions">
            <Link className="btn btn-primary btn-lg" to={user ? '/play' : '/register'}>{user ? 'Jugar ahora' : 'Crear cuenta gratis'}</Link>
            <Link className="btn btn-ghost btn-lg" to="/plans">Ver planes</Link>
          </div>
          <p className="rate-chip"><CoinMark size={20} /> 1 {coin.symbol} = {rate(coin.value)} USDT</p>
        </div>
        <HeroPuzzle />
      </section>

      {!running && <EventCard />}
      <LiveBanner />
      {config?.payments && <ul className="earn"><Earn to="/payments" icon="withdraw" title="Pagos a usuarios">Mira los retiros enviados, con su transacción</Earn></ul>}
      {user && <Today />}

      <section className="rankings">
        <h2 className="section-title">Rankings de la semana</h2>
        <Ranking />
      </section>

      <section>
        <h2 className="section-title">Cómo funciona</h2>
        <ol className="steps">
          <li><b>Crea tu cuenta</b><p>Es gratis. Recibes un código propio para invitar a otras personas.</p></li>
          <li><b>Completa un puzzle</b><p>Verás la imagen casi terminada. Arrastra las tres piezas que faltan a su lugar antes de que acabe el tiempo.</p></li>
          <li><b>Canjea el premio</b><p>{config?.ads?.puzzleForPlans ? `Completas un anuncio o una tarea y recibes tus ${coin.symbol}.` : `Sin plan, completas un anuncio o una tarea para recibir tus ${coin.symbol}. Con un plan se suman al instante.`}</p></li>
          <li><b>Cámbialo por USDT</b><p>Desde tu perfil conviertes {coin.symbol} en USDT y pides el retiro a tu billetera.</p></li>
        </ol>
      </section>

      <section>
        <h2 className="section-title">Cómo ganar {coin.symbol}</h2>
        <ul className="earn">
          <Earn to="/play" icon="puzzle" title="Puzzles gratis">
            {config ? `${config.freePuzzles} al día, +${cpz(config.freeReward)} ${coin.symbol} cada uno` : 'Todos los días'}
          </Earn>
          <Earn to="/plans" icon="crown" title="Planes">Mejor premio por puzzle, monedas cada día{config?.ads?.puzzleForPlans ? '' : ' y sin anuncios en los puzzles'}</Earn>
          <Earn to="/tasks" icon="tasks" title="Tareas">{config?.streak?.enabled ? `Racha diaria de hasta +${cpz(config.streak.step * 7)} ${coin.symbol} y tareas con premio` : `Tareas con premio en ${coin.symbol}`}</Earn>
          {config?.rouletteEnabled && <Earn to="/roulette" icon="wheel" title="Ruleta">Tiradas cada día con premios en {coin.symbol}</Earn>}
          <Earn to="/invite" icon="gift" title="Referidos">
            {config ? `${config.referral.approvedCoins > 0 ? `+${cpz(config.referral.approvedCoins)} ${coin.symbol} por invitado válido, ` : ''}+${cpz(config.referral.registrationBonus)} ${coin.symbol} ${config.referral.registrationRelease === 'on_first_plan' ? 'cuando tu invitado compra su primer plan' : 'por invitado'}, ${config.referral.commissionPct} % de sus puzzles con plan${config.referral.validSpins > 0 ? ' y giros gratis de ruleta' : ''}` : 'Premios por cada persona que invites'}
          </Earn>
        </ul>
      </section>
    </>
  );
}

function Earn({ to, icon, title, children }) {
  return (
    <li><Link to={to}><span className="tile-icon"><Icon name={icon} size={20} /></span><span className="grow"><b>{title}</b><small>{children}</small></span><Icon name="chevron" size={18} /></Link></li>
  );
}

// Puzzle de portada: una pieza se coloca sola al cargar la página.
function HeroPuzzle() {
  const others = [0, 1, 2, 3, 4, 6, 7, 8].map(s => piecePath(s)).join('');
  const piece = piecePath(5);
  return (
    <svg className="hero-puzzle" viewBox="-6 -6 350 336" role="img" aria-label="Puzzle con una pieza por colocar">
      <defs><clipPath id="hp-rest"><path d={others} /></clipPath><clipPath id="hp-one"><path d={piece} /></clipPath></defs>
      <rect width="300" height="300" rx="4" fill="var(--bg)" />
      <path d={piece} fill="#0003" stroke="var(--accent)" strokeWidth="1.500" strokeDasharray="5 5" />
      <image href="/puzzles/btc.svg" width="300" height="300" clipPath="url(#hp-rest)" />
      <path d={others} fill="none" stroke="#0009" strokeWidth="1.500" />
      <g className="hero-piece">
        <image href="/puzzles/btc.svg" width="300" height="300" clipPath="url(#hp-one)" />
        <path d={piece} fill="none" stroke="var(--accent)" strokeWidth="3" />
      </g>
    </svg>
  );
}

function Today() {
  const { wallet, config, coin } = useApp();
  const [game, setGame] = useState(null);
  const load = () => { get('/game/status').then(setGame).catch(() => {}); };
  useEffect(load, []);
  useChanges(['me', 'day', 'settings'], load);
  const goal = config?.minWithdrawal || 0;
  const total = (wallet?.available || 0) + (wallet?.coins || 0) * coin.value;
  return (
    <section className="card today">
      <h2>Tu día</h2>
      <dl className="figures">
        <div><dt>Ganado hoy</dt><dd>{cpz(game?.earnedToday)} <i>{coin.symbol}</i></dd></div>
        <div><dt>Puzzles de hoy</dt><dd>{game ? `${game.completedToday} de ${game.quota}` : '…'}</dd></div>
        <div><dt>Tus monedas</dt><dd>{cpz(wallet?.coins)} <i>{coin.symbol}</i></dd></div>
        <div><dt>Tu saldo</dt><dd>{usdt(wallet?.available)} <i>USDT</i></dd></div>
      </dl>
      {goal > 0 && (
        <div className="goal">
          <span>{total >= goal
            ? <>Ya alcanzas el retiro mínimo de {usdt(goal)} USDT. <Link to="/profile/withdrawals">Pedir retiro</Link></>
            : <>Tienes el valor de {usdt(total)} USDT de los {usdt(goal)} necesarios para retirar</>}</span>
          <Progress value={total} max={goal} />
        </div>
      )}
    </section>
  );
}
