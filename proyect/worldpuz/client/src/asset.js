// Resuelve URLs de recursos según el despliegue.
// - Mismo origen (producción recomendada): el backend sirve todo → URLs tal cual.
// - Despliegue dividido (VITE_API_URL definido): /puzzles/* son locales del frontend;
//   el resto (/uploads/*, /api/*) pertenece al backend.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function assetUrl(p) {
  const path = String(p || '');
  if (!API_BASE || !path.startsWith('/')) return path;
  if (path.startsWith('/puzzles/')) return path; // arte local incluido en el frontend
  return `${API_BASE}${path}`;
}
