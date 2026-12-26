// Genera la biblioteca de imágenes de puzzles de Worldpuz (SVG, temática cripto).
// Uso: node tools/generate-art.mjs   → client/public/puzzles/*.svg
// Los administradores pueden subir más imágenes desde el panel (biblioteca de puzzles).
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'public', 'puzzles');
mkdirSync(OUT, { recursive: true });

// [clave, símbolo, color base, color claro, contenido SVG del logo (lienzo 800x800, moneda en 400,360 r=225)]
const ART = [
  ['btc', 'BTC', '#f7931a', '#ffb84d', `
    <rect x="338" y="222" width="44" height="26" rx="7" fill="#fff"/>
    <rect x="338" y="472" width="44" height="26" rx="7" fill="#fff"/>
    <text x="404" y="470" font-family="Arial, Helvetica, sans-serif" font-size="250" font-weight="900" fill="#fff" text-anchor="middle">B</text>`],
  ['eth', 'ETH', '#627eea', '#9aa8ff', `
    <polygon points="400,175 508,355 400,428 292,355" fill="#fff"/>
    <polygon points="400,175 508,355 400,428" fill="#fff" opacity="0.75"/>
    <polygon points="400,462 508,392 400,548 292,392" fill="#fff" opacity="0.85"/>
    <polygon points="400,462 400,548 292,392" fill="#fff" opacity="0.6"/>`],
  ['usdt', 'USDT', '#26a17b', '#4cc39a', `
    <rect x="318" y="232" width="164" height="36" rx="12" fill="#fff"/>
    <rect x="374" y="268" width="52" height="176" rx="12" fill="#fff"/>
    <rect x="268" y="470" width="264" height="36" rx="12" fill="#fff"/>`],
  ['bnb', 'BNB', '#f3ba2f', '#ffd977', `
    <g fill="#fff">
      <rect x="374" y="224" width="52" height="52" transform="rotate(45 400 250)"/>
      <rect x="284" y="314" width="52" height="52" transform="rotate(45 310 340)"/>
      <rect x="464" y="314" width="52" height="52" transform="rotate(45 490 340)"/>
      <rect x="374" y="404" width="52" height="52" transform="rotate(45 400 430)"/>
      <rect x="374" y="314" width="52" height="52" transform="rotate(45 400 340)"/>
    </g>`],
  ['sol', 'SOL', '#9945ff', '#14f195', `
    <g stroke-linejoin="round">
      <polygon points="318,286 448,286 482,242 352,242" fill="url(#solG1)"/>
      <polygon points="352,340 482,340 448,384 318,384" fill="url(#solG2)"/>
      <polygon points="318,454 448,454 482,498 352,498" fill="url(#solG1)"/>
    </g>`],
  ['xrp', 'XRP', '#5b6c78', '#9fb2bd', `
    <path d="M295 262 Q400 370 295 478" stroke="#fff" stroke-width="54" fill="none" stroke-linecap="round"/>
    <path d="M505 262 Q400 370 505 478" stroke="#fff" stroke-width="54" fill="none" stroke-linecap="round"/>`],
  ['doge', 'DOGE', '#c2a633', '#e3c766', `
    <text x="400" y="478" font-family="Arial, Helvetica, sans-serif" font-size="260" font-weight="900" fill="#fff" text-anchor="middle">D</text>
    <rect x="330" y="342" width="140" height="30" rx="10" fill="#c2a633"/>`],
  ['ada', 'ADA', '#0033ad', '#3468d1', `
    <g fill="#fff">
      <circle cx="400" cy="350" r="34"/>
      ${[0,60,120,180,240,300].map(a => `<circle cx="${400 + 92 * Math.cos(a * Math.PI / 180).toFixed(1)}" cy="${350 + 92 * Math.sin(a * Math.PI / 180).toFixed(1)}" r="21"/>`).join('')}
      ${[15,45,75,105,135,165,195,225,255,285,315,345].map(a => `<circle cx="${400 + 158 * Math.cos(a * Math.PI / 180).toFixed(1)}" cy="${350 + 158 * Math.sin(a * Math.PI / 180).toFixed(1)}" r="11"/>`).join('')}
    </g>`],
  ['trx', 'TRX', '#eb0029', '#ff5a70', `
    <polygon points="282,242 528,330 342,392" fill="#fff"/>
    <polygon points="342,392 452,508 478,368" fill="#fff" opacity="0.8"/>`],
  ['ltc', 'LTC', '#345d9d', '#7f9fd0', `
    <text x="400" y="478" font-family="Arial, Helvetica, sans-serif" font-size="260" font-weight="900" fill="#fff" text-anchor="middle">L</text>
    <rect x="330" y="330" width="34" height="150" rx="10" fill="#fff" transform="rotate(38 347 405)"/>`],
  ['avax', 'AVAX', '#e84142', '#ff7a7b', `
    <path d="M400 228 L532 468 Q544 492 516 492 L284 492 Q256 492 268 468 Z" fill="#fff"/>
    <polygon points="400,392 472,492 328,492" fill="#e84142"/>`],
  ['dot', 'DOT', '#e6007a', '#ff5aa8', `
    <g fill="#fff">
      <ellipse cx="400" cy="348" rx="36" ry="46"/>
      ${[30,90,150,210,270,330].map(a => `<ellipse cx="${400 + 112 * Math.cos(a * Math.PI / 180).toFixed(1)}" cy="${350 + 112 * Math.sin(a * Math.PI / 180).toFixed(1)}" rx="26" ry="33"/>`).join('')}
    </g>`],
  ['link', 'LINK', '#2a5ada', '#6f93f2', `
    <polygon points="400,212 508,276 508,404 400,468 292,404 292,276" fill="none" stroke="#fff" stroke-width="48" stroke-linejoin="round"/>`],
  ['ton', 'TON', '#0098ea', '#4fc0ff', `
    <path d="M400 218 L524 342 Q536 354 524 366 L414 506 Q400 520 386 506 L276 366 Q264 354 276 342 Z" fill="#fff"/>
    <polygon points="400,218 524,342 400,342" fill="#0098ea" opacity="0.35"/>
    <polygon points="400,218 276,342 400,342" fill="#0098ea" opacity="0.2"/>`],
  ['xlm', 'XLM', '#14b6e7', '#63d3f7', `
    <path d="M296 468 L544 282" stroke="#fff" stroke-width="46" stroke-linecap="round"/>
    <path d="M256 372 L504 186" stroke="#fff" stroke-width="46" stroke-linecap="round"/>
    <path d="M544 282 Q588 252 570 200" stroke="#fff" stroke-width="30" fill="none" stroke-linecap="round"/>`],
  ['shib', 'SHIB', '#ff5e0e', '#ffa409', `
    <polygon points="298,288 352,344 306,182" fill="#fff"/>
    <polygon points="502,288 448,344 494,182" fill="#fff"/>
    <circle cx="400" cy="408" r="128" fill="#fff"/>
    <circle cx="356" cy="384" r="13" fill="#7a2d0d"/>
    <circle cx="444" cy="384" r="13" fill="#7a2d0d"/>
    <ellipse cx="400" cy="446" rx="44" ry="30" fill="#ffd9a8"/>
    <ellipse cx="400" cy="436" rx="16" ry="11" fill="#7a2d0d"/>
    <path d="M400 447 L400 470 M400 470 Q384 484 368 474 M400 470 Q416 484 432 474" stroke="#7a2d0d" stroke-width="7" fill="none" stroke-linecap="round"/>`],
  ['bch', 'BCH', '#0ac18e', '#4fe0b4', `
    <g transform="rotate(12 400 360)">
      <rect x="338" y="226" width="44" height="26" rx="7" fill="#fff"/>
      <rect x="338" y="470" width="44" height="26" rx="7" fill="#fff"/>
      <text x="404" y="468" font-family="Arial, Helvetica, sans-serif" font-size="246" font-weight="900" fill="#fff" text-anchor="middle">B</text>
    </g>`],
  ['xmr', 'XMR', '#ff6600', '#ff9440', `
    <circle cx="400" cy="360" r="158" fill="none" stroke="#fff" stroke-width="30"/>
    <path d="M282 470 L282 320 L356 404 L400 348 L444 404 L518 320 L518 470" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>`],
  ['sui', 'SUI', '#4da2ff', '#8cc6ff', `
    <path d="M400 208 C468 298 508 352 508 410 A108 108 0 0 1 292 410 C292 352 332 298 400 208 Z" fill="#fff"/>`],
  ['pepe', 'PEPE', '#61c454', '#9be08f', `
    <ellipse cx="400" cy="410" rx="152" ry="112" fill="#fff"/>
    <circle cx="322" cy="300" r="50" fill="#fff"/>
    <circle cx="478" cy="300" r="50" fill="#fff"/>
    <circle cx="326" cy="306" r="20" fill="#1c3a18"/>
    <circle cx="474" cy="306" r="20" fill="#1c3a18"/>
    <path d="M288 440 Q400 512 512 440" stroke="#1c3a18" stroke-width="18" fill="none" stroke-linecap="round"/>
    <path d="M340 382 Q400 404 460 382" stroke="#1c3a18" stroke-width="10" fill="none" stroke-linecap="round" opacity="0.6"/>`],
  ['wallet', 'WALLET', '#6c8cff', '#a5b8ff', `
    <rect x="272" y="252" width="256" height="216" rx="28" fill="#fff"/>
    <rect x="272" y="300" width="256" height="26" fill="#6c8cff" opacity="0.35"/>
    <circle cx="500" cy="368" r="30" fill="#6c8cff"/>
    <circle cx="532" cy="266" r="40" fill="#fff" opacity="0.9"/>
    <circle cx="532" cy="266" r="24" fill="#6c8cff" opacity="0.6"/>`],
  ['chain', 'CHAIN', '#3ee6c1', '#8df2dd', `
    <line x1="295" y1="352" x2="505" y2="322" stroke="#fff" stroke-width="16" stroke-dasharray="4 18" stroke-linecap="round"/>
    <rect x="250" y="306" width="94" height="94" rx="20" fill="#fff"/>
    <rect x="356" y="262" width="94" height="94" rx="20" fill="#fff" opacity="0.95"/>
    <rect x="462" y="306" width="94" height="94" rx="20" fill="#fff"/>
    <rect x="278" y="334" width="38" height="38" rx="8" fill="#3ee6c1" opacity="0.7"/>
    <rect x="384" y="290" width="38" height="38" rx="8" fill="#3ee6c1" opacity="0.7"/>
    <rect x="490" y="334" width="38" height="38" rx="8" fill="#3ee6c1" opacity="0.7"/>`],
  ['mining', 'MINING', '#ffb347', '#ffd9a0', `
    <path d="M304 330 Q420 226 532 348" stroke="#fff" stroke-width="28" fill="none" stroke-linecap="round"/>
    <line x1="330" y1="486" x2="492" y2="322" stroke="#fff" stroke-width="24" stroke-linecap="round"/>
    <circle cx="524" cy="452" r="62" fill="#fff"/>
    <circle cx="524" cy="452" r="40" fill="#ffb347"/>
    <text x="524" y="470" font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="900" fill="#fff" text-anchor="middle">B</text>`],
  ['web3', 'WEB3', '#b07cff', '#d4b0ff', `
    <circle cx="400" cy="372" r="148" fill="none" stroke="#fff" stroke-width="16"/>
    <ellipse cx="400" cy="372" rx="62" ry="148" fill="none" stroke="#fff" stroke-width="10" opacity="0.8"/>
    <line x1="252" y1="372" x2="548" y2="372" stroke="#fff" stroke-width="10" opacity="0.8"/>
    <ellipse cx="400" cy="372" rx="212" ry="74" fill="none" stroke="#b07cff" stroke-width="8" opacity="0.75" transform="rotate(-18 400 372)"/>
    <circle cx="588" cy="318" r="18" fill="#fff"/>
    <circle cx="216" cy="428" r="18" fill="#fff"/>
    <circle cx="312" cy="486" r="14" fill="#b07cff"/>`],
  ['defi', 'DEFI', '#35d0c8', '#7fe6e0', `
    <rect x="292" y="392" width="56" height="108" rx="12" fill="#fff" opacity="0.85"/>
    <rect x="372" y="342" width="56" height="158" rx="12" fill="#fff" opacity="0.95"/>
    <rect x="452" y="286" width="56" height="214" rx="12" fill="#fff"/>
    <path d="M292 336 L516 232" stroke="#7fe6e0" stroke-width="16" stroke-linecap="round"/>
    <polygon points="516,232 468,240 508,278" fill="#7fe6e0"/>`],
  ['nft', 'NFT', '#ff5f8f', '#ffa3bf', `
    <rect x="292" y="242" width="216" height="256" rx="24" fill="none" stroke="#fff" stroke-width="18"/>
    <circle cx="352" cy="316" r="26" fill="#fff"/>
    <polygon points="312,474 396,368 444,424 478,380 500,474" fill="#fff"/>
    <path d="M540 220 L552 258 L590 270 L552 282 L540 320 L528 282 L490 270 L528 258 Z" fill="#fff" opacity="0.9"/>`]
];

const TILES = Object.fromEntries(ART.map(([key, sym, base, light]) => [key, { sym, base, light }]));

function svg(key, body) {
  const { sym, base, light } = TILES[key];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="bg" cx="50%" cy="34%" r="80%">
      <stop offset="0%" stop-color="${base}" stop-opacity="0.35"/>
      <stop offset="55%" stop-color="#0b1026"/>
      <stop offset="100%" stop-color="#05070f"/>
    </radialGradient>
    <linearGradient id="coin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${light}"/>
      <stop offset="100%" stop-color="${base}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${base}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${base}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="solG1" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#9945ff"/><stop offset="100%" stop-color="#14f195"/>
    </linearGradient>
    <linearGradient id="solG2" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#14f195"/><stop offset="100%" stop-color="#9945ff"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <circle cx="146" cy="128" r="52" fill="${base}" opacity="0.14"/>
  <circle cx="688" cy="672" r="76" fill="${base}" opacity="0.12"/>
  <circle cx="648" cy="120" r="26" fill="${light}" opacity="0.18"/>
  <circle cx="400" cy="368" r="330" fill="url(#glow)"/>
  <circle cx="400" cy="360" r="252" fill="none" stroke="${light}" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="14 18"/>
  <circle cx="400" cy="360" r="228" fill="url(#coin)" stroke="rgba(255,255,255,0.35)" stroke-width="7"/>
  <circle cx="400" cy="360" r="186" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3"/>
  <ellipse cx="400" cy="640" rx="190" ry="30" fill="#000" opacity="0.35"/>
  <g>${body}</g>
  <text x="762" y="768" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="700" fill="#ffffff" opacity="0.22" letter-spacing="4">${sym}</text>
</svg>`;
}

let count = 0;
for (const [key, , , , body] of ART) {
  writeFileSync(path.join(OUT, `${key}.svg`), svg(key, body));
  count++;
}
console.log(`[worldpuz] ${count} imágenes de puzzles generadas en client/public/puzzles/`);
