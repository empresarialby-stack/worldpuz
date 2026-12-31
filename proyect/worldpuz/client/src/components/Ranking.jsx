import React from 'react';
import { useApp } from '../context/AppContext';
import Countdown from './Countdown';
import Podium from './Podium';
import { Avatar, Loader } from './UI';

const BOARDS = {
  puzzles: { title: 'Más puzzles resueltos', one: 'puzzle', many: 'puzzles', empty: 'Resuelve un puzzle del día y ocupa el puesto 1.' },
  invites: { title: 'Más usuarios invitados', one: 'invitado', many: 'invitados', empty: 'Invita a alguien y ocupa el puesto 1.' }
};
const count = (n, b) => `${n} ${n === 1 ? b.one : b.many}`;

// Los dos rankings de la semana, con su cuenta atrás. Solo ganan premio los tres primeros.
export default function Ranking() {
  const { ranking, loadRanking } = useApp();
  if (!ranking) return <Loader />;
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
        <Board board="puzzles" data={ranking.puzzles} note="Cuentan solo los puzzles del día, no los de los eventos." />
        <Board board="invites" data={ranking.invites} note="Un invitado suma cuando se registra y completa todos sus puzzles de un día." />
      </div>
    </>
  );
}

function Board({ board, data, note }) {
  const { user } = useApp();
  const text = BOARDS[board];
  const { prizes, rows, last } = data;
  const top = prizes.map((coins, i) => ({ position: i + 1, coins, who: rows[i] }));
  const rest = rows.slice(prizes.length);
  const winners = last.filter(w => w.coins > 0);
  return (
    <section className="card">
      <h3>{text.title}</h3>
      {note && <p className="muted small">{note}</p>}
      <Podium places={top} detail={who => count(who.score, text)} />
      {!rows.length && <p className="muted center">{text.empty}</p>}
      {rest.length > 0 && (
        <ol className="ranking">
          {rest.map(who => {
            const me = who.userId === user?.id;
            return (
              <li key={who.userId} className={me ? 'me' : ''}>
                <span className="pos">{who.position}</span>
                <Avatar name={who.username} photo={who.photo} size={34} />
                <div className="grow">
                  <b>{who.username}{me ? ' (tú)' : ''}</b><small>{count(who.score, text)}</small>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {winners.length > 0 && <p className="muted small">Semana pasada: {winners.map(w => `${w.position}.º ${w.username}`).join(', ')}.</p>}
    </section>
  );
}
