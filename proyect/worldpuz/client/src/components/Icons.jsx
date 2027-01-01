import React from 'react';

// Iconografía SVG inline (sin dependencias externas).
const P = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19" /></>,
  puzzle: <path d="M10 3a2 2 0 1 1 4 0v1h4a1 1 0 0 1 1 1v4h-1a2 2 0 1 0 0 4h1v4a1 1 0 0 1-1 1h-4v-1a2 2 0 1 0-4 0v1H6a1 1 0 0 1-1-1v-4h1a2 2 0 1 0 0-4H5V5a1 1 0 0 1 1-1h4z" />,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8s-4 0-5.5-1.5S8 3 9.5 3.5 12 8 12 8zm0 0s4 0 5.5-1.5S16 3 14.5 3.5 12 8 12 8z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  wallet: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18M16 15h2" /></>,
  deposit: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M12 10v6m0-6-2.5 2.5M12 10l2.5 2.5" /></>,
  withdraw: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M12 16v-6m0 6-2.5-2.5M12 16l2.5-2.5" /></>,
  history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  support: <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-4 4v-4H6a2 2 0 0 1-2-2z" />,
  community: <><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M2.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5M13.5 14.8c2.4.2 4.3 1.6 5 4.2" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 0 1 1-1h10" /></>,
  check: <path d="m5 13 4 4L19 7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  fire: <path d="M12 3s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-.5-3 1-6 1-7.5z" />,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5H4a3 3 0 0 0 3 5M17 5h3a3 3 0 0 1-3 5" /><path d="M12 14v4M8 21h8" /></>,
  coin: <><circle cx="12" cy="12" r="8" /><path d="M12 8v8m2.5-6.5c-.8-.7-4-1-4 1s4 1 4 3-3.2 1.7-4 1" /></>,
  arrowUp: <path d="M12 20V6m0 0-6 6m6-6 6 6" />,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  share: <><circle cx="6" cy="12" r="2.5" /><circle cx="17" cy="6" r="2.5" /><circle cx="17" cy="18" r="2.5" /><path d="m8.3 10.8 6.4-3.6M8.3 13.2l6.4 3.6" /></>,
  whatsapp: <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3zm-3 5.5c.6-.6 1.4-.3 1.7.3l.6 1.2c.2.4.1.9-.3 1.2l-.5.4c.5 1.2 1.5 2.2 2.7 2.7l.4-.5c.3-.4.8-.5 1.2-.3l1.2.6c.6.3.9 1.1.3 1.7-.9.9-2.4 1-4.2-.1a10 10 0 0 1-3.3-3.3c-1.1-1.8-1-3.3-.1-4.2z" />,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" /><circle cx="12" cy="12" r="3" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4.5 4.5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.2-1.6l2-1.5-2-3.5-2.4 1a7 7 0 0 0-2.8-1.6L13 2h-2l-.6 2.8a7 7 0 0 0-2.8 1.6l-2.4-1-2 3.5 2 1.5A7 7 0 0 0 5 12c0 .5.1 1.1.2 1.6l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 2.8 1.6L11 22h2l.6-2.8a7 7 0 0 0 2.8-1.6l2.4 1 2-3.5-2-1.5c.1-.5.2-1.1.2-1.6z" /></>,
  chart: <path d="M4 20V4m0 16h16M8 16v-5m4 5V8m4 8v-8" />,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M2.8 19.5c1-3.3 3.2-5 6.2-5s5.2 1.7 6.2 5" /><circle cx="16.5" cy="9.5" r="2.6" /><path d="M16.5 14.5c2.4 0 4 1.4 4.8 4.3" /></>,
  box: <><path d="m12 2 9 5v10l-9 5-9-5V7z" /><path d="M12 12 3 7m9 5 9-5m-9 5v10" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m3 18 6-6 4 4 3-3 5 5" /></>,
  doc: <><path d="M6 2h9l5 5v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" /><path d="M14 2v6h6M9 13h6M9 17h6" /></>,
  shield: <path d="M12 2 4.5 5v6c0 5 3.2 8.8 7.5 11 4.3-2.2 7.5-6 7.5-11V5z" />,
  star: <path d="m12 3 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z" />,
  bell: <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6zm4 9a2 2 0 0 0 4 0" />,
  crown: <path d="m3 8 4 3 5-6 5 6 4-3-2 11H5z" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 6M20 5v6h-6" />,
  send: <path d="M22 2 11 13M22 2 15 22l-4-9-9-4z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <path d="M4 20h4L20.5 7.5a2.1 2.1 0 0 0-3-3L5 17z" />,
  trash: <><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13" /><path d="M10 11v6m4-6v6" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18z" /></>,
  link: <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7L12.5 18.5" />,
  timer: <><path d="M10 2h4M12 8v5l3 2" /><circle cx="12" cy="14" r="8" /></>,
  cash: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="3" /></>,
  chevron: <path d="m9 5 7 7-7 7" />,
  swap: <path d="M4 8h14m0 0-4-4m4 4-4 4M20 16H6m0 0 4-4m-4 4 4 4" />,
  wheel: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M12 14v7M3 12h7M14 12h7" /></>,
  tasks: <><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M9 2.500h6v3H9zM8 11l1.500 1.500L12 10M14 11.500h2.500M8 16l1.500 1.500L12 15M14 16.500h2.500" /></>,
  play: <path d="M7 4.500v15l12-7.500z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8.5v.5" /></>
};

export default function Icon({ name, size = 22, filled = false, style, className }) {
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} className={className} style={style}
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      {P[name] || P.info}
    </svg>
  );
}

// Marca: pieza amarilla con la W recortada en negro (igual que public/favicon.svg).
export const LOGO_PIECE = 'M0 0C20 0 50 10 40-10C30-30 70-30 60-10C50 10 80 0 100 0C100 20 90 50 110 40C130 30 130 70 110 60C90 50 100 80 100 100H0Z';
export function LogoMark({ size = 32 }) {
  return (
    <svg viewBox="-4 -32 138 138" width={size} height={size} aria-hidden="true">
      <path d={LOGO_PIECE} fill="var(--accent)" />
      <path d="M20 30l15 42 15-30 15 30 15-42" fill="none" stroke="var(--on-accent)" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Corona de los tres primeros: oro, plata y cobre.
const CROWN = { 1: ['#ffe68a', '#ffc800', '#a87400'], 2: ['#ffffff', '#c3cad3', '#747d89'], 3: ['#f6b98d', '#c8713a', '#7b3d19'] };
export function Crown({ place, size = 40 }) {
  const [light, main, dark] = CROWN[place];
  return (
    <svg viewBox="0 0 64 48" width={size} height={size * .75} className="crown" aria-hidden="true">
      <path d="M6 14 19 25 32 5 45 25 58 14 52 40H12Z" fill={main} stroke={dark} strokeWidth="2.500" strokeLinejoin="round" />
      <path d="M12 40h40l1-6H11Z" fill={dark} />
      <path d="M32 11 23 27l9 4Z" fill={light} />
      {[[6, 13], [32, 5], [58, 13]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill={light} stroke={dark} strokeWidth="2" />)}
      <circle cx="32" cy="37" r="2.500" fill={light} />
    </svg>
  );
}

// Moneda CoinsPuzz.
export function CoinMark({ size = 18, className }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true" style={{ flex: 'none' }}>
      <circle cx="50" cy="50" r="49" fill="#8f6a00" />
      <circle cx="50" cy="47" r="47" fill="var(--accent)" />
      <circle cx="50" cy="47" r="37" fill="none" stroke="#8f6a00" strokeWidth="4" />
      <path d={LOGO_PIECE} transform="translate(29 34) scale(.36)" fill="#3a2b00" />
    </svg>
  );
}
