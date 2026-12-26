import React, { useCallback, useEffect, useRef, useState } from 'react';
import { assetUrl } from '../asset';
import { useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api';
import { useApp } from '../context/AppContext';
import TopBar from '../components/TopBar';
import { Button, Loader, Progress, Empty, Card } from '../components/UI';
import Icon from '../components/Icons';
import { clock, usdt } from '../format';
import { GRID, edgesFor, buildPieceCanvas, drawInitialBoard } from '../game/puzzle';

// Jugar: pantalla del puzzle 3×3 — la imagen aparece CASI COMPLETA (6 piezas
// ya colocadas) y solo se arrastran las 3 piezas faltantes desde la bandeja,
// situada debajo del tablero, una al lado de la otra. El puzzle sale aleatorio
// de la biblioteca (no hay niveles) y la recompensa es la del plan activo.
export default function Game() {
  const { puzzleId } = useParams();
  const { toast, refreshWallet, setGameStatus } = useApp();
  const nav = useNavigate();

  const [phase, setPhase] = useState('loading'); // loading | ready | playing | done
  const [catalog, setCatalog] = useState(null);
  const [meta, setMeta] = useState(null);        // puzzle mostrado en la pantalla previa
  const [remaining, setRemaining] = useState(null);
  const [session, setSession] = useState(null);
  const [error, setError] = useState(null);
  const [placedCount, setPlacedCount] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [outcome, setOutcome] = useState(null);
  const [busyFinishing, setBusyFinishing] = useState(false);

  const boardRef = useRef(null);
  const boardCanvasRef = useRef(null);
  const piecesRef = useRef([]);      // [{value, trayIndex, wrapperRef, canvas, pad, placed}]
  const ghostRef = useRef(null);
  const dragRef = useRef(null);
  const timerRef = useRef(null);
  const sessionRef = useRef(null);
  const startedAtRef = useRef(0);
  const finishedRef = useRef(false);
  const placementsRef = useRef([]);

  useEffect(() => {
    let alive = true;
    get('/game/puzzles').then(data => {
      if (!alive) return;
      setCatalog(data);
      setRemaining(data.remaining);
      const wanted = Number(puzzleId);
      const target = wanted ? (data.puzzles.find(p => p.id === wanted) || null) : null;
      setMeta({
        mode: target ? 'chosen' : 'random',
        puzzle: target || data.puzzles[Math.floor(Math.random() * Math.max(1, data.puzzles.length))] || null,
        reward: data.reward,
        bonus: data.bonus,
        timeSeconds: data.timeSeconds,
        piecesToDrag: data.piecesToDrag,
        rewardSource: data.rewardSource,
        plan: data.plan
      });
      setPhase('ready');
    }).catch(e => { setError(e.message); setPhase('ready'); });
    return () => { alive = false; };
  }, [puzzleId]);

  const stopTimer = () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };

  const finish = useCallback(async (timedOut, placements) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    stopTimer();
    setBusyFinishing(true);
    try {
      const s = sessionRef.current;
      const out = await post('/game/finish', {
        sessionId: s.sessionId,
        token: s.token,
        timedOut,
        placements: placements || placementsRef.current
      });
      setGameStatus && setGameStatus(null);
      refreshWallet();
      get('/game/status').then(st => setRemaining(st.remaining)).catch(() => {});
      if (out.timedOut) {
        setOutcome({ win: false, timedOut: true });
      } else {
        setOutcome({ win: true, ...out.result });
      }
    } catch (err) {
      toast(err.message, 'err');
      setOutcome({ win: false, error: err.message });
    } finally {
      setBusyFinishing(false);
      setPhase('done');
    }
  }, [toast, refreshWallet, setGameStatus]);

  const startGame = async () => {
    setError(null);
    setOutcome(null);
    setPlacedCount(0);
    finishedRef.current = false;
    placementsRef.current = [];
    try {
      const out = await post('/game/start', { puzzleId: Number(puzzleId) || undefined });
      const s = out.session;
      sessionRef.current = s;
      setSession(s);
      setSecondsLeft(s.timeSeconds);
      setPhase('playing');
      startedAtRef.current = Date.now();

      // Limpia el tablero de la partida anterior (piezas colocadas y marcas).
      if (boardRef.current) {
        boardRef.current.querySelectorAll('.board-slot').forEach(el => {
          el.innerHTML = '';
          delete el.dataset.filled;
        });
      }

      // Cargar imagen y construir las 3 piezas faltantes.
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const board = boardRef.current;
        if (!board) return;
        const boardW = board.clientWidth;
        const cell = boardW / GRID;
        drawInitialBoard(boardCanvasRef.current, img, cell, s.preSlots);
        const wrappers = [];
        s.trayOrder.forEach((value, idx) => {
          const col = value % GRID, row = Math.floor(value / GRID);
          const { canvas, pad } = buildPieceCanvas(img, cell, col, row, edgesFor(col, row), boardW);
          wrappers.push({ value, trayIndex: idx, canvas, pad, placed: false, el: null });
        });
        piecesRef.current = wrappers;
        setSession({ ...s, _ready: Date.now() }); // fuerza render de la bandeja
      };
      img.onerror = () => { toast('No se pudo cargar la imagen del puzzle', 'err'); };
      img.src = assetUrl(s.image);

      stopTimer();
      timerRef.current = setInterval(() => {
        const left = Math.max(0, s.timeSeconds - Math.floor((Date.now() - startedAtRef.current) / 1000));
        setSecondsLeft(left);
        if (left <= 0) finish(true);
      }, 250);
    } catch (err) {
      toast(err.message, 'err');
      nav('/play');
    }
  };

  useEffect(() => () => stopTimer(), []);

  // ---- Arrastrar y soltar con Pointer Events ----
  const onPointerDown = (e, piece) => {
    if (piece.placed || finishedRef.current || busyFinishing) return;
    const wrapper = piece.el;
    const rect = wrapper.getBoundingClientRect();
    dragRef.current = {
      piece,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top
    };
    const ghost = piece.canvas.cloneNode();
    ghost.getContext('2d').drawImage(piece.canvas, 0, 0);
    ghost.className = 'drag-ghost';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    document.body.appendChild(ghost);
    ghostRef.current = ghost;
    moveGhost(e);
    wrapper.style.opacity = '0.25';
    e.dataTransfer && (e.dataTransfer.effectAllowed = 'move');
  };

  const moveGhost = (e) => {
    const d = dragRef.current;
    if (!d || !ghostRef.current) return;
    ghostRef.current.style.left = `${e.clientX - d.offsetX}px`;
    ghostRef.current.style.top = `${e.clientY - d.offsetY}px`;
  };

  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    moveGhost(e);
    const target = findSlot(e);
    document.querySelectorAll('.board-slot').forEach((el, i) => {
      el.classList.toggle('board-slot-hot', !!target && target.slot === i);
    });
  };

  const findSlot = (e) => {
    const d = dragRef.current;
    if (!boardRef.current || !d) return null;
    const board = boardRef.current;
    const rect = board.getBoundingClientRect();
    const s = rect.width / GRID;
    const cx = e.clientX - d.offsetX + (s / 2);
    const cy = e.clientY - d.offsetY + (s / 2);
    let best = null;
    for (let i = 0; i < GRID * GRID; i++) {
      const col = i % GRID, row = Math.floor(i / GRID);
      const sx = rect.left + col * s + s / 2;
      const sy = rect.top + row * s + s / 2;
      const dist = Math.hypot(cx - sx, cy - sy);
      if (dist < s * 0.62 && (!best || dist < best.dist)) {
        best = { slot: i, dist };
      }
    }
    return best;
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (ghostRef.current) { ghostRef.current.remove(); ghostRef.current = null; }
    d.piece.el.style.opacity = d.piece.placed ? '0.12' : '1';
    document.querySelectorAll('.board-slot').forEach(el => el.classList.remove('board-slot-hot'));

    const target = findSlot(e);
    dragRef.current = null;
    if (!target) return; // fuera del tablero: vuelve a la bandeja
    const slotEl = boardRef.current.querySelectorAll('.board-slot')[target.slot];
    if (slotEl.dataset.filled) return;

    if (d.piece.value === target.slot) {
      const boardRect = boardRef.current.getBoundingClientRect();
      const s = boardRect.width / GRID;
      const col = target.slot % GRID, row = Math.floor(target.slot / GRID);
      const holder = document.createElement('div');
      holder.className = 'slot-piece pop';
      holder.style.left = `${col * s - d.piece.pad}px`;
      holder.style.top = `${row * s - d.piece.pad}px`;
      holder.appendChild(d.piece.canvas);
      slotEl.appendChild(holder);
      slotEl.dataset.filled = '1';
      d.piece.placed = true;
      d.piece.el.style.opacity = '0.12';
      d.piece.el.classList.add('tray-piece-placed');
      placementsRef.current[d.piece.trayIndex] = d.piece.value;
      const count = piecesRef.current.filter(p => p.placed).length;
      setPlacedCount(count);
      if (count === piecesRef.current.length && !finishedRef.current) {
        setTimeout(() => finish(false), 420);
      }
    } else {
      d.piece.el.style.animation = 'pulse 0.3s';
      setTimeout(() => { d.piece.el.style.animation = ''; }, 320);
    }
  };

  useEffect(() => {
    const move = (e) => onPointerMove(e);
    const up = (e) => onPointerUp(e);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const restart = () => {
    piecesRef.current = [];
    setPlacedCount(0);
    setOutcome(null);
    finishedRef.current = true;
    stopTimer();
    startGame();
  };

  const timeRatio = session ? secondsLeft / session.timeSeconds : 1;
  const danger = secondsLeft <= 10;

  return (
    <div className="app-shell game-stage">
      <TopBar />

      {phase === 'loading' && <Loader label="Preparando el puzzle…" />}

      {phase === 'ready' && (
        <PreScreen meta={meta} remaining={remaining} error={error} onStart={startGame} />
      )}

      {(phase === 'playing' || phase === 'done') && session && (
        <>
          <div className={`timer-pill ${danger ? 'timer-danger' : ''}`}>
            <span className="timer-label"><Icon name="timer" size={17} /> TIEMPO RESTANTE: {clock(secondsLeft)}</span>
            <div style={{ width: '100%' }}>
              <div className="progress"><div className={danger ? 'progress-fill progress-green' : 'progress-fill progress-orange'} style={{ width: `${timeRatio * 100}%` }} /></div>
            </div>
          </div>

          <div className="info-pill">
            {session.coin} · {GRID}×{GRID} ({GRID * GRID} piezas) · {session.missingCount} por colocar
          </div>
          <div className="reward-pill">
            <Icon name="coin" size={15} />
            Pago del puzzle: +{usdt(session.reward)} USDT{session.plan ? ` (plan ${session.plan.name})` : ''}
          </div>

          <div className="board-wrap">
            <div className="board" ref={boardRef}>
              <canvas ref={boardCanvasRef} style={{ width: '100%', height: '100%', borderRadius: 18, display: 'block' }} />
              {Array.from({ length: GRID * GRID }, (_, i) => {
                const col = i % GRID, row = Math.floor(i / GRID);
                return (
                  <div key={i} className="board-slot"
                    style={{ left: `${(col * 100) / GRID}%`, top: `${(row * 100) / GRID}%`, width: `${100 / GRID}%`, height: `${100 / GRID}%` }} />
                );
              })}
            </div>
            <div className="progress-wrap">
              <Progress value={placedCount} max={session.missingCount} />
              <span className="progress-count">{placedCount}/{session.missingCount} colocadas</span>
            </div>
          </div>

          <div className="tray">
            <div className="tray-title">PIEZAS QUE FALTAN ({session.missingCount})</div>
            <div className="tray-box">
              {piecesRef.current.map(piece => (
                <div key={piece.value}
                  ref={el => { piece.el = el; }}
                  data-value={piece.value}
                  className={`tray-piece ${piece.placed ? 'tray-piece-placed' : ''}`}
                  onPointerDown={e => onPointerDown(e, piece)}
                >
                  <PieceView canvas={piece.canvas} />
                </div>
              ))}
            </div>
          </div>

          <div className="game-actions">
            <Button variant="soft" onClick={restart} disabled={busyFinishing}>
              <Icon name="refresh" size={15} /> Reiniciar
            </Button>
            <Button variant="ghost" onClick={() => nav('/play')} disabled={busyFinishing}>
              <Icon name="arrowUp" size={15} style={{ transform: 'rotate(135deg)' }} /> Puzzles
            </Button>
          </div>
        </>
      )}

      {phase === 'done' && outcome && (
        <ResultOverlay
          outcome={outcome}
          onReplay={remaining > 0 ? restart : null}
          onNext={() => nav('/play')}
          onHome={() => nav('/')}
        />
      )}
    </div>
  );
}

function PieceView({ canvas }) {
  const ref = useRef(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || !canvas) return;
    host.replaceChildren(canvas);
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.display = 'block';
  }, [canvas]);
  return <div ref={ref} />;
}

// Pantalla previa: pago del plan, piezas y tiempo.
function PreScreen({ meta, remaining, error, onStart }) {
  const nav = useNavigate();
  if (error) return <Empty icon="info" title="No se pudo abrir el puzzle" hint={error} />;
  if (!meta) return <Loader />;
  return (
    <Card className="card-glow" style={{ textAlign: 'center' }}>
      {meta.puzzle && (
        <div style={{ maxWidth: 240, margin: '6px auto 12px', borderRadius: 18, overflow: 'hidden', border: '1px solid var(--card-border)' }}>
          <img src={assetUrl(meta.puzzle.image)} alt={meta.puzzle.name} style={{ display: 'block' }} />
        </div>
      )}
      {meta.mode === 'random' ? (
        <div className="pill pill-purple" style={{ marginBottom: 8 }}><Icon name="puzzle" size={13} /> Puzzle aleatorio de la biblioteca</div>
      ) : null}
      <h3>{meta.puzzle ? meta.puzzle.name : 'Puzzle aleatorio'}</h3>
      <div className="level-meta" style={{ justifyContent: 'center', marginBottom: 10 }}>
        <span className="pill pill-dark"><Icon name="timer" size={12} /> {meta.timeSeconds}s</span>
        <span className="pill pill-dark">9 piezas · {meta.piecesToDrag} por colocar</span>
      </div>
      <div className="result-rows">
        <div className="result-row">
          <span>{meta.rewardSource === 'plan' && meta.plan ? `Pago por puzzle (${meta.plan.name})` : 'Pago por puzzle (sin plan)'}</span>
          <b className="neon" style={{ color: 'var(--green)' }}>+{usdt(meta.reward)} USDT</b>
        </div>
        {meta.bonus > 0 && (
          <div className="result-row"><span>Bono adicional</span><b style={{ color: 'var(--orange)' }}>+{usdt(meta.bonus)} USDT</b></div>
        )}
        <div className="result-row"><span>Puzzles restantes hoy</span><b>{remaining}</b></div>
      </div>
      <Button className="btn-lg" variant="primary" onClick={onStart} disabled={remaining <= 0}>
        <Icon name="puzzle" size={17} filled /> {remaining > 0 ? 'Comenzar puzzle' : 'Sin puzzles disponibles hoy'}
      </Button>
      <div style={{ marginTop: 10 }}>
        <Button variant="ghost" onClick={() => nav('/play')}>Ver la biblioteca</Button>
      </div>
    </Card>
  );
}

// Pantalla de victoria (con animación y confeti) o de tiempo agotado.
function ResultOverlay({ outcome, onReplay, onNext, onHome }) {
  const confetti = React.useMemo(() => {
    if (!outcome.win) return [];
    const colors = ['#22e06b', '#ffb347', '#4aa8ff', '#ff5f8f', '#b07cff', '#ffd166'];
    return Array.from({ length: 26 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.7,
      dur: 2.2 + Math.random() * 1.6,
      color: colors[i % colors.length]
    }));
  }, [outcome.win]);

  return (
    <div className="result-overlay">
      {outcome.win && confetti.map((c, i) => (
        <span key={i} className="confetti-piece" style={{
          left: `${c.left}%`, background: c.color,
          animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s`
        }} />
      ))}
      <div className={`result-card ${outcome.win ? '' : 'lose'}`}>
        {outcome.win ? (
          <>
            <div className="result-emoji">🎉</div>
            <h3>¡Puzzle completado!</h3>
            <div className="result-total">+{usdt(outcome.total)} <small style={{ fontSize: 15 }}>USDT</small></div>
            <div className="result-rows">
              <div className="result-row"><span>Recompensa</span><b style={{ color: 'var(--green)' }}>+{usdt(outcome.reward)} USDT</b></div>
              {outcome.bonus > 0 && <div className="result-row"><span>Bono</span><b style={{ color: 'var(--orange)' }}>+{usdt(outcome.bonus)} USDT</b></div>}
              <div className="result-row"><span>Tiempo empleado</span><b>{clock(Math.round((outcome.durationMs || 0) / 1000))}</b></div>
              <div className="result-row"><span>Recompensa acreditada</span><b style={{ color: 'var(--green)' }}>✔ En tu saldo</b></div>
            </div>
          </>
        ) : (
          <>
            <div className="result-emoji">⏰</div>
            <h3>{outcome.timedOut ? '¡Tiempo agotado!' : 'Partida no válida'}</h3>
            <p><small>{outcome.timedOut
              ? 'El tiempo llegó a cero antes de colocar las piezas faltantes. La partida no otorga recompensa.'
              : outcome.error || 'La partida no pudo validarse en el servidor.'}</small></p>
          </>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 14 }}>
          {outcome.win && onReplay && <Button variant="primary" className="btn-block" onClick={onReplay}><Icon name="puzzle" size={16} filled /> Resolver otro puzzle</Button>}
          {!outcome.win && onReplay && <Button variant="orange" className="btn-block" onClick={onReplay}><Icon name="refresh" size={16} /> Reintentar</Button>}
          <Button variant="soft" className="btn-block" onClick={onNext}>Ver la biblioteca</Button>
          <Button variant="ghost" className="btn-block" onClick={onHome}>Ir al inicio</Button>
        </div>
      </div>
    </div>
  );
}
