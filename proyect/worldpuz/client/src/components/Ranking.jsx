import React from 'react';
import { useApp } from '../context/AppContext';
import Countdown from './Countdown';
import { Avatar, Coins, Empty, Loader } from './UI';

const BOARDS = {
  puzzles: { title: 'Más puzzles resueltos', one: 'puzzle', many: 'puzzles', empty: 'Resuelve un puzzle y ocupa el puesto 1.' },
  invites: { title: 'Más usuarios invitados', one: 'invitado válido', many: 'invitados válidos', empty: 'Invita a alguien y ocupa el puesto 1.' }
};
const count = (n, b) => `${n} ${n === 1 ? b.one : b.many}`;

// Los dos rankings de la semana, con su cuenta atrás. Solo ganan premio los tres primeros.
export default function Ranking() {
  const { ranking, config, loadRanking } = useApp();
  if (!ranking) return <Loader />;
  const days = config?.referral.validDays || 3;
  const paid = ['puzzles', 'invites'].some(k => ranking[k].prizes[0] > 0);
  return (
    <>
      <div className="card ranking-head">
        <div>
          <h3>Terminan en</h3>
          <p className="muted small">Cada semana empiezan de cero. {paid ? 'Los 3 primeros de cada uno reciben su premio al terminar.' : 'Los premios de esta semana se anunciarán aquí.'}</p>
        </div>
        <Countdown days to={ranking.endsAt} onEnd={loadRanking} />
      </div>
      <div className="two-cols">
        <Board board="puzzles" data={ranking.puzzles} />
        <Board board="invites" data={ranking.invites} note={`Un invitado cuenta cuando resuelve puzzles ${days === 1 ? 'un día' : `en ${days} días distintos`}.`} />
      </div>
    </>
  );
}

function Board({ board, data, note }) {
  const { user } = useApp();
  const text = BOARDS[board];
  const { prizes, rows, last } = data;
  const top = prizes.map((coins, i) => ({ position: i + 1, coins, who: rows[i] })).filter(p => p.who || p.coins > 0);
  const rest = rows.slice(prizes.length).map(who => ({ position: who.position, who }));
  const winners = last.filter(w => w.coins > 0);
  return (
    <section className="card">
      <h3>{text.title}</h3>
      {note && <p className="muted small">{note}</p>}
      {!top.length ? <Empty icon="trophy" title="Empieza de cero" hint={text.empty} /> : (
        <ol className="ranking">
          {[...top, ...rest].map(({ position, coins, who }) => {
            const me = who && who.userId === user?.id;
            return (
              <li key={position} className={`${position <= 3 ? `top top-${position}` : ''} ${me ? 'me' : ''}`}>
                <span className="pos">{position}</span>
                {who && <Avatar name={who.username} size={34} />}
                <div className="grow">
                  {who ? <><b>{who.username}{me ? ' (tú)' : ''}</b><small>{count(who.score, text)}</small></> : <small>Puesto libre</small>}
                </div>
                {coins > 0 && <Coins value={coins} />}
              </li>
            );
          })}
        </ol>
      )}
      {winners.length > 0 && <p className="muted small">Semana pasada: {winners.map(w => `${w.position}.º ${w.username}`).join(', ')}.</p>}
    </section>
  );
}
