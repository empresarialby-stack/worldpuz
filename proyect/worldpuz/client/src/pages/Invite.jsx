import React, { useCallback, useEffect, useState } from 'react';
import { get } from '../api';
import { useChanges } from '../live';
import { inTelegram } from '../telegram';
import { useApp } from '../context/AppContext';
import { Button, CopyButton, Empty, Loader, PageHead } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateShort, signed } from '../format';

const KIND = { registration: 'Se registró', valid_guest: 'Invitado válido', first_puzzle: 'Primer puzzle', first_plan: 'Primer plan', commission: 'Comisión de puzzles' };

const MISSING = (m) => (m.length === 2 ? 'Falta Google y un día completo' : m[0] === 'google' ? 'Falta verificar con Google' : 'Falta un día completo');

export default function Invite() {
  const { coin, config } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback((quiet) => { setError(null); get('/referrals').then(setData).catch(e => { if (quiet !== true) setError(e.message); }); }, []);
  useEffect(() => load(), [load]);
  useChanges(['me', 'settings'], load);

  if (error) return <Empty icon="info" title="No se pudieron cargar tus referidos" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;

  const link = inTelegram && config?.telegram ? `${config.telegram.url}?startapp=r_${data.code}` : `${window.location.origin}/register?ref=${data.code}`;
  const text = 'Juega conmigo en WorldPuzz: completa puzzles y gana CoinsPuzz.';
  const { config: c, stats: s } = data;
  const onPlan = c.registrationRelease === 'on_first_plan';

  return (
    <>
      <PageHead title="Referidos">Comparte tu enlace o tu código. Tu invitado es válido cuando verifica su cuenta con Google y completa todos sus puzzles de un día.</PageHead>

      <section className="card invite">
        <div><small>Tu código</small><strong className="code">{data.code}</strong></div>
        <div className="grow"><small>Tu enlace</small><p className="link-box">{link}</p></div>
        <div className="actions">
          <CopyButton text={link} label="Copiar enlace" />
          <CopyButton text={data.code} label="Copiar código" />
          <a className="btn btn-primary" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`}><Icon name="whatsapp" size={17} filled /> WhatsApp</a>
          {navigator.share && <Button variant="soft" onClick={() => navigator.share({ title: 'WorldPuzz', text, url: link }).catch(() => {})}><Icon name="share" size={16} /> Compartir</Button>}
        </div>
      </section>

      <section>
        <h2 className="section-title">Qué ganas</h2>
        <dl className="figures card">
          {c.approvedCoins > 0 && <div><dt>Por cada invitado válido</dt><dd>+{cpz(c.approvedCoins)} <i>{coin.symbol}</i></dd></div>}
          <div><dt>{onPlan ? 'Cuando tu invitado compra su primer plan' : 'Cuando tu invitado se registra'}</dt><dd>+{cpz(c.registrationBonus)} <i>{coin.symbol}</i></dd></div>
          <div><dt>Por cada invitado válido</dt><dd>+1 <i>en el ranking</i></dd></div>
          <div><dt>Del precio de su primer plan</dt><dd>{c.firstPlanPct} %</dd></div>
          {c.validSpins > 0 && <div><dt>Cuando resuelve puzzles {c.validDays} {c.validDays === 1 ? 'día' : 'días distintos'}</dt><dd>+{c.validSpins} <i>{c.validSpins === 1 ? 'giro de ruleta' : 'giros de ruleta'}</i></dd></div>}
          <div><dt>De lo que gana en cada puzzle con su plan</dt><dd>{c.commissionPct} %</dd></div>
        </dl>
      </section>

      <section>
        <h2 className="section-title">Tus resultados</h2>
        <dl className="figures card">
          <div><dt>Registrados</dt><dd>{s.total}</dd></div>
          <div><dt>Invitados válidos</dt><dd>{s.approved}</dd></div>
          <div><dt>Suman en el ranking</dt><dd>{s.ranked}</dd></div>
          <div><dt>Con plan</dt><dd>{s.withPlan}</dd></div>
          <div><dt>Ganado</dt><dd>{cpz(s.bonusesCredited)} <i>{coin.symbol}</i></dd></div>
          <div><dt>Pendiente</dt><dd>{cpz(s.bonusesPending)} <i>{coin.symbol}</i></dd></div>
        </dl>
      </section>

      <div className="two-cols">
        <section className="card">
          <h2>Tus invitados</h2>
          {data.guests.length === 0 ? <Empty icon="users" title="Aún no tienes invitados" hint="Comparte tu enlace para empezar." /> : (
            <ul className="rows">
              {data.guests.map(g => (
                <li key={g.id}>
                  <span className="grow"><b>{g.username}</b><small>Desde el {dateShort(g.joinedAt)}, {g.puzzles} {g.puzzles === 1 ? 'puzzle' : 'puzzles'}{g.ranked ? ', suma en el ranking' : ''}{g.hasPlan ? ', con plan' : ''}</small></span>
                  <span className={`badge ${g.approved ? 'ok' : ''}`}>{!g.approved ? MISSING(g.missing) : c.validSpins <= 0 ? 'Válido' : g.valid ? 'Giro ganado' : `Válido, ${Math.min(g.days, c.validDays)} de ${c.validDays} días`}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Bonos</h2>
          {data.history.length === 0 ? <Empty icon="gift" title="Aún no hay bonos" hint="Aparecerán cuando tus invitados jueguen o compren un plan." /> : (
            <ul className="rows">
              {data.history.map(b => (
                <li key={b.id}>
                  <span className="grow"><b>{KIND[b.kind] || b.kind}</b><small>{b.refereeName}, {dateShort(b.createdAt)}</small></span>
                  <span className="right"><b className="plus">{signed(b.amount, b.currency)}</b><small>{b.status === 'credited' ? 'Cobrado' : 'Pendiente'}</small></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
