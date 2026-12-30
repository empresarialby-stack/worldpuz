import { API_BASE } from './api';

// Las ilustraciones de /puzzles van con el frontend; lo subido vive en la API.
export function assetUrl(p) {
  const path = String(p || '');
  return path.startsWith('/') && !path.startsWith('/puzzles/') ? API_BASE + path : path;
}
