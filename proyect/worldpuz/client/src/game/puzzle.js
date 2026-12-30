// Geometría de las piezas. Cada celda mide 100 unidades y las piezas se dibujan
// en SVG, así se ven nítidas a cualquier tamaño.
export const GRID = 3;
export const CELL = 100;
export const PAD = 27; // lo que sobresale una pestaña

export const slotCol = (slot) => slot % GRID;
export const slotRow = (slot) => Math.floor(slot / GRID);
export const slotName = (slot) => `fila ${slotRow(slot) + 1}, columna ${slotCol(slot) + 1}`;

// Perfil de una pestaña [avance, altura]. Es simétrico: las dos piezas vecinas
// recorren la misma curva en sentidos opuestos y encajan sin huecos.
const TAB = [[.2, 0], [.5, -.1], [.4, .1], [.3, .3], [.7, .3], [.6, .1], [.5, -.1], [.8, 0], [1, 0]];

const sideways = (row, col) => ((row + col) % 2 ? 1 : -1);   // arista entre (row, col-1) y (row, col)
const upright = (row, col) => ((row * 2 + col) % 2 ? -1 : 1); // arista entre (row-1, col) y (row, col)

// Contorno de una pieza con su esquina superior izquierda en (x, y).
export function piecePath(slot, x = slotCol(slot) * CELL, y = slotRow(slot) * CELL) {
  const row = slotRow(slot), col = slotCol(slot);
  const last = GRID - 1;
  // [inicio, dirección, normal hacia fuera, sentido: 1 sale, -1 entra, 0 recta]
  const sides = [
    [[0, 0], [1, 0], [0, -1], row === 0 ? 0 : upright(row, col)],
    [[1, 0], [0, 1], [1, 0], col === last ? 0 : -sideways(row, col + 1)],
    [[1, 1], [-1, 0], [0, 1], row === last ? 0 : -upright(row + 1, col)],
    [[0, 1], [0, -1], [-1, 0], col === 0 ? 0 : sideways(row, col)]
  ];
  const at = ([sx, sy], [dx, dy], [nx, ny], t, h) =>
    `${+(x + (sx + dx * t + nx * h) * CELL).toFixed(2)} ${+(y + (sy + dy * t + ny * h) * CELL).toFixed(2)}`;
  let d = `M${x} ${y}`;
  for (const [s, dir, n, sign] of sides) {
    if (!sign) { d += `L${at(s, dir, n, 1, 0)}`; continue; }
    const p = TAB.map(([t, h]) => at(s, dir, n, t, h * sign));
    for (let i = 0; i < 9; i += 3) d += `C${p[i]},${p[i + 1]},${p[i + 2]}`;
  }
  return `${d}Z`;
}

// Hueco más cercano a un punto de la página, o null si queda lejos del tablero.
export function nearestSlot(boardRect, px, py) {
  const cell = boardRect.width / GRID;
  let best = null;
  for (let slot = 0; slot < GRID * GRID; slot++) {
    const dist = Math.hypot(px - boardRect.left - (slotCol(slot) + .5) * cell, py - boardRect.top - (slotRow(slot) + .5) * cell);
    if (dist < cell * .62 && (!best || dist < best.dist)) best = { slot, dist };
  }
  return best ? best.slot : null;
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = () => reject(new Error('No se pudo cargar la imagen del puzzle. Inténtalo de nuevo.'));
    img.src = url;
  });
}
