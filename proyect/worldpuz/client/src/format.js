const num = (min, max) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: 'always' });
const two = num(2, 2), four = num(2, 4), free = num(0, 2), fine = num(0, 6);

// USDT: dos decimales, o cuatro si la cantidad es menor que un céntimo exacto.
export function usdt(n) {
  const v = Number(n || 0);
  return (Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? four : two).format(v);
}
// Monedas: dos decimales, o cuatro en importes muy pequeños (el 1 % de un puzzle).
export const cpz = (n) => { const v = Number(n || 0); return (Math.abs(v) < 1 && Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? num(0, 4) : free).format(v); };
export const rate = (n) => fine.format(Number(n || 0));
export const money = (n, currency) => `${currency === 'CPZ' ? cpz(n) : usdt(n)} ${currency}`;
export const signed = (n, currency) => `${n >= 0 ? '+' : '−'}${money(Math.abs(n), currency)}`;

const parse = (iso) => new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);

export function dateShort(iso) {
  return iso ? parse(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
}
export function dateTime(iso) {
  return iso ? parse(iso).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}
export function timeAgo(iso) {
  const s = Math.max(0, Math.floor((Date.now() - parse(iso)) / 1000));
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;
export function duration(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h && `${h} ${h === 1 ? 'hora' : 'horas'}`, m && `${m} ${m === 1 ? 'minuto' : 'minutos'}`].filter(Boolean).join(' y ');
}
// Lo que dura una batalla, a partir de segundos.
export const battleTime = (s) => (s % 60 ? (s < 60 ? `${s} segundos` : `${clock(s)} minutos`) : s === 60 ? '1 minuto' : `${s / 60} minutos`);
