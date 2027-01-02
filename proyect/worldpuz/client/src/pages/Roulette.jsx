import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api';
import { useChanges } from '../live';
import { useApp } from '../context/AppContext';
import AdClaim, { PendingList, usePending } from '../components/AdClaim';
import { Button, Coins, Empty, Loader, PageHead } from '../components/UI';
import Icon, { CoinMark } from '../components/Icons';

const SPIN_MS = 4600;
const pct = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

export default function Roulette() {
  const { toast, coin } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [turn, setTurn] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState(null);
  const [prize, setPrize] = useState(null);
  const [pending, reloadPending] = usePending('spin');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback((quiet) => { setError(null); get('/rewards/roulette').then(setData).catch(e => { if (quiet !== true) setError(e.message); }); }, []);
  useEffect(() => load(), [load]);
  useChanges(['me', 'day', 'roulette', 'settings'], () => { if (!spinning) load(true); }); // girando, los premios no se mueven

  const spin = async () => {
    setSpinning(true);
    setWon(null);
    try {
      const out = await post('/rewards/roulette/spin');
      const i = data.prizes.findIndex(p => p.id === out.prizeId);
      if (i >= 0) {
        const step = 360 / data.prizes.length;
        const target = 360 - (i + .5) * step + (Math.random() - .5) * step * .6; // el sector queda bajo la flecha
        setTurn(t => t + 360 * 5 + ((target - t) % 360 + 360) % 360);
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        await new Promise(r => setTimeout(r, calm ? 300 : SPIN_MS + 150));
      }
      if (!alive.current) return;
      setWon({ kind: 'spin', refId: out.spinId, coins: out.coins, label: out.label, needsAd: out.needsAd });
      setData(d => ({ ...d, spinsLeft: out.spinsLeft, dailyLeft: out.dailyLeft, bonusSpins: out.bonusSpins }));
      load(true); // por si algo cambió mientras giraba
    } catch (e) {
      toast(e.message, 'err');
      load();
    }
    setSpinning(false);
  };

  if (error) return <Empty icon="info" title="No se pudo cargar la ruleta" hint={error}><Button variant="soft" onClick={load}>Reintentar</Button></Empty>;
  if (!data) return <Loader />;
  if (!data.enabled) return <Empty icon="wheel" title="La ruleta está cerrada por ahora" hint="Vuelve más tarde." />;

  return (
    <>
      <PageHead title="Ruleta">Gira y gana {coin.symbol}. {data.needsAd ? 'Para canjear el premio completas un anuncio o una tarea.' : 'Tu premio se canjea al momento.'}</PageHead>
      <div className="two-cols roulette">
        <section className="wheel-box">
          <Wheel prizes={data.prizes} turn={turn} />
          <div className="wheel-result" role="status">
            {won ? (won.coins > 0
              ? <p className="claim-line">Te ha tocado <Coins value={won.coins} plus size={24} /></p>
              : <p>Esta vez no hubo premio.</p>)
              : <p className="muted">{spinning ? 'Girando…' : data.dailyLeft > 0 ? `Te quedan ${data.dailyLeft} de ${data.spinsTotal} tiradas hoy` : data.bonusSpins > 0 ? 'Ya usaste las tiradas de hoy, pero tienes giros gratis.' : 'Ya usaste tus tiradas de hoy. Vuelve mañana.'}</p>}
          </div>
          {won?.coins > 0 && <Button className="btn-lg btn-block" onClick={() => setPrize(won)}>{won.needsAd ? 'Ver anuncio y canjear' : 'Canjear'}</Button>}
          {(!won?.coins || data.spinsLeft > 0) && (
            <Button className="btn-lg btn-block" variant={won?.coins > 0 ? 'soft' : 'primary'} disabled={spinning || data.spinsLeft <= 0} onClick={spin}>
              {data.spinsLeft > 0 ? (won ? `Girar otra vez (${data.spinsLeft})` : 'Girar') : 'Sin tiradas'}
            </Button>
          )}
        </section>
        <section>
          <Link to="/invite" className="card linkcard bonus-spins">
            <Icon name="gift" size={22} />
            <span className="grow"><b>{data.bonusSpins === 1 ? '1 giro gratis' : `${data.bonusSpins} giros gratis`}</b><small>Ganas más con los invitados que juegan varios días. No caducan.</small></span>
            <Icon name="chevron" size={18} />
          </Link>
          <PendingList items={spinning ? [] : pending.filter(p => p.refId !== won?.refId)} onClaim={setPrize} />
          <div className="card">
            <h2>Premios y probabilidades</h2>
            <ul className="rows">
              {[...data.prizes].sort((a, b) => b.coins - a.coins).map(p => (
                <li key={p.id}><span className="grow">{p.label}</span><b>{pct.format(p.chance)} %</b></li>
              ))}
            </ul>
            <p className="muted small">Los sectores del dibujo son iguales, pero cada premio tiene la probabilidad de esta lista.</p>
          </div>
        </section>
      </div>
      <AdClaim prize={prize} onClose={() => { setPrize(null); reloadPending(); }} onDone={() => { if (prize?.refId === won?.refId) setWon(null); setPrize(null); reloadPending(); }} />
    </>
  );
}

function Wheel({ prizes, turn }) {
  const n = prizes.length;
  const step = 360 / n;
  const at = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
  // Con un número impar de premios, el último sector usa un tercer tono para no repetir color.
  const fill = (i) => (n % 2 && i === n - 1 ? 'var(--line-strong)' : i % 2 ? 'var(--surface-2)' : 'var(--accent)');
  return (
    <div className="wheel">
      <svg viewBox="-112 -112 224 224" role="img" aria-label="Ruleta de premios">
        <circle r="110" fill="var(--surface)" stroke="var(--accent)" strokeWidth="3" />
        {Array.from({ length: 24 }, (_, i) => <circle key={i} r="2.200" fill={i % 2 ? 'var(--accent)' : 'var(--line-strong)'} transform={`rotate(${i * 15}) translate(0 -104)`} />)}
        <g className="wheel-disc" style={{ transform: `rotate(${turn}deg)`, transitionDuration: `${SPIN_MS}ms` }}>
          {prizes.map((p, i) => (
            <g key={p.id}>
              <path d={`M0 0L${at(i * step, 98)}A98 98 0 0 1 ${at((i + 1) * step, 98)}Z`} fill={fill(i)} stroke="var(--bg)" strokeWidth="1.500" />
              <text transform={`rotate(${(i + .5) * step - 90}) translate(92 0)`} textAnchor="end" dominantBaseline="central"
                fontSize={Math.min(11, 150 / Math.max(8, p.label.length) + (n > 10 ? -2 : 0))} fill={fill(i) === 'var(--accent)' ? 'var(--on-accent)' : fill(i) === 'var(--line-strong)' ? '#fff' : 'var(--text)'}>{p.label}</text>
            </g>
          ))}
        </g>
        <circle r="21" fill="var(--bg)" stroke="var(--accent)" strokeWidth="3" />
        <path d="M-10-112H10L0-86z" fill="var(--text)" stroke="var(--bg)" strokeWidth="2" />
      </svg>
      <span className="wheel-hub"><CoinMark size={34} /></span>
    </div>
  );
}
