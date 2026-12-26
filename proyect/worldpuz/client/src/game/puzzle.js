// Geometría de piezas de rompecabezas (canvas 2D).
// Tablero 3×3 = 9 PIEZAS con salientes/entrantes intercalados como piezas
// reales: las aristas internas encajan entre piezas vecinas (una «out»
// siempre enfrente de una «in»). La imagen aparece CASI COMPLETA: el servidor
// pre-coloca 6 piezas y deja 3 en la bandeja.

export const GRID = 3;
export const TAB = 0.18; // radio del saliente como fracción de la celda

const flip = (mode) => (mode === 'out' ? 'in' : 'out');

// Índice determinista de cada arista interna (estable entre sesiones).
// Horizontal: separa la fila r-1 de la r en la columna c.
// Vertical: separa la columna c-1 de la c en la fila r.
function edgeH(row, col) { return ((row * GRID + col) % 2) ? 'in' : 'out'; }
function edgeV(row, col) { return ((GRID * GRID + row * GRID + col) % 2) ? 'out' : 'in'; }

// Configuración de aristas de la pieza (col,row): 'flat' | 'out' | 'in'.
export function edgesFor(col, row) {
  return {
    top: row === 0 ? 'flat' : edgeH(row, col),
    bottom: row === GRID - 1 ? 'flat' : flip(edgeH(row + 1, col)),
    left: col === 0 ? 'flat' : edgeV(row, col),
    right: col === GRID - 1 ? 'flat' : flip(edgeV(row, col + 1))
  };
}

export const ALL_EDGES = Array.from({ length: GRID * GRID }, (_, i) => edgesFor(i % GRID, Math.floor(i / GRID)));

function norm(a) { const TAU = Math.PI * 2; return ((a % TAU) + TAU) % TAU; }

function sweepContains(a0, a1, ccw, aB) {
  const span = norm(ccw ? a0 - a1 : a1 - a0);
  const rel = norm(ccw ? a0 - aB : aB - a0);
  return rel <= span + 1e-9;
}

// Dibuja un tramo de arista con saliente semicircular (out) o entrante (in).
function edgeTo(ctx, x0, y0, x1, y1, mode, nx, ny, r) {
  if (!mode || mode === 'flat') { ctx.lineTo(x1, y1); return; }
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len, ty = dy / len;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const bx = mode === 'out' ? nx : -nx;
  const by = mode === 'out' ? ny : -ny;
  const sx = mx - tx * r, sy = my - ty * r;
  const ex = mx + tx * r, ey = my + ty * r;
  ctx.lineTo(sx, sy);
  const a0 = Math.atan2(sy - my, sx - mx);
  const a1 = Math.atan2(ey - my, ex - mx);
  const aB = Math.atan2(by, bx);
  const ccw = !sweepContains(a0, a1, false, aB);
  ctx.arc(mx, my, r, a0, a1, ccw);
  ctx.lineTo(x1, y1);
}

// Trazado completo de la pieza (celda s×s con salientes que sobresalen hasta r).
export function piecePath(ctx, s, edges) {
  const r = s * TAB;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  edgeTo(ctx, 0, 0, s, 0, edges.top, 0, -1, r);
  edgeTo(ctx, s, 0, s, s, edges.right, 1, 0, r);
  edgeTo(ctx, s, s, 0, s, edges.bottom, 0, 1, r);
  edgeTo(ctx, 0, s, 0, 0, edges.left, -1, 0, r);
  ctx.closePath();
}

// Construye el canvas de una pieza recortando la imagen del tablero.
export function buildPieceCanvas(img, s, col, row, edges, boardS) {
  const pad = Math.ceil(s * TAB) + 3;
  const c = document.createElement('canvas');
  c.width = s + pad * 2;
  c.height = s + pad * 2;
  const g = c.getContext('2d');
  g.translate(pad, pad);
  piecePath(g, s, edges);
  g.save();
  g.clip();
  g.drawImage(img, -col * s, -row * s, boardS, boardS);
  // leve sombreado interior para dar volumen
  g.globalAlpha = 0.18;
  const grad = g.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.4)');
  g.fillStyle = grad;
  g.fillRect(-pad, -pad, s + pad * 2, s + pad * 2);
  g.restore();
  // contorno luminoso
  piecePath(g, s, edges);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = Math.max(1.4, s * 0.012);
  g.stroke();
  return { canvas: c, pad };
}

// Tablero inicial: imagen fantasma tenue como guía + las piezas ya colocadas
// en pleno color + siluetas punteadas en los huecos que faltan.
export function drawInitialBoard(canvas, img, s, preSlots) {
  const size = s * GRID;
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, size, size);

  // guía: imagen completa muy tenue (mantiene el reto sin dar pistas duras)
  g.save();
  g.globalAlpha = 0.12;
  g.drawImage(img, 0, 0, size, size);
  g.restore();

  // piezas ya colocadas por el servidor (la imagen casi completa)
  for (const slot of preSlots) {
    const col = slot % GRID, row = Math.floor(slot / GRID);
    g.save();
    g.translate(col * s, row * s);
    piecePath(g, s, edgesFor(col, row));
    g.clip();
    g.drawImage(img, -col * s, -row * s, size, size);
    g.restore();
  }

  // siluetas punteadas de los huecos pendientes
  g.save();
  g.setLineDash([6, 8]);
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < GRID * GRID; i++) {
    if (preSlots.includes(i)) continue;
    const col = i % GRID, row = Math.floor(i / GRID);
    g.save();
    g.translate(col * s, row * s);
    piecePath(g, s, edgesFor(col, row));
    g.stroke();
    g.restore();
  }
  g.restore();
}
