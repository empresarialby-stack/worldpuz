// Genera las ilustraciones de los puzzles (SVG de 800×800).
// Uso: npm run art   → client/public/puzzles/*.svg
// Cada escena llena los nueve huecos del tablero con motivos distintos para que
// las piezas se reconozcan. Logotipos: tools/logos.json (cryptocurrency-icons, CC0);
// los demás emblemas están dibujados aquí. Sin textos: un SVG cargado como imagen
// no puede usar las fuentes de la página.
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';

const OUT = new URL('../client/public/puzzles/', import.meta.url);
const LOGOS = JSON.parse(readFileSync(new URL('./logos.json', import.meta.url), 'utf8'));
mkdirSync(OUT, { recursive: true });

// Emblemas propios en un lienzo de 32×32, en blanco sobre la moneda.
const OWN = {
  ton: c => `<path d="M8 10h16l-8 15z" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M16 10v14" stroke="#fff" stroke-width="2.4"/>`,
  sui: c => `<path d="M16 5c4.500 5.500 7 9 7 13a7 7 0 0 1-14 0c0-4 2.500-7.500 7-13z" fill="#fff"/><path d="M10.500 18c2 2 4 .5 5.500 0s3.500-1.500 5.500 .5a5.500 5.500 0 0 1-11 0z" fill="${c}"/>`,
  shib: c => `<path d="M7 7l5 4h8l5-4 0 12-9 8-9-8z" fill="#fff"/><path d="M12 11l4 3 4-3v5l-4 8-4-8z" fill="${c}" opacity=".35"/><circle cx="12.300" cy="16.500" r="1.300" fill="#3a1503"/><circle cx="19.700" cy="16.500" r="1.300" fill="#3a1503"/><path d="M14 20h4l-2 2.600z" fill="#3a1503"/>`,
  pepe: c => `<ellipse cx="16" cy="18.500" rx="9" ry="7" fill="#fff"/><circle cx="11.500" cy="12" r="4" fill="#fff"/><circle cx="20.500" cy="12" r="4" fill="#fff"/><circle cx="12.200" cy="12.300" r="1.800" fill="#17330f"/><circle cx="19.800" cy="12.300" r="1.800" fill="#17330f"/><path d="M9.500 19.500q6.500 5 13 0" fill="none" stroke="#17330f" stroke-width="1.300" stroke-linecap="round"/>`,
  wallet: c => `<path d="M7 11.500 21 7v4" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><rect x="6.500" y="11" width="19" height="13" rx="2.500" fill="#fff"/><rect x="18.500" y="15" width="8" height="5" rx="1.500" fill="${c}" stroke="#fff"/><circle cx="21.500" cy="17.500" r="1" fill="#fff"/>`,
  chain: c => `<g fill="none" stroke="#fff" stroke-width="2.600"><rect x="6" y="12.500" width="10" height="7" rx="3.500" transform="rotate(-35 11 16)"/><rect x="16" y="12.500" width="10" height="7" rx="3.500" transform="rotate(-35 21 16)"/><path d="M13 18.500l6-5"/></g>`,
  mining: c => `<path d="M9 25 20 10" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/><path d="M10.500 8.500c6-2.500 12 1 14 8-4-4-8-6-14-8z" fill="#fff"/><path d="M7 14l1.600 2.400L11 18l-2.400 1.600L7 22l-1.600-2.400L3.500 18l1.900-1.600z" fill="#fff"/>`,
  web3: c => `<g fill="none" stroke="#fff" stroke-width="1.900"><circle cx="16" cy="16" r="9.500"/><ellipse cx="16" cy="16" rx="4.200" ry="9.500"/><path d="M6.500 16h19M8 11h16M8 21h16"/></g>`,
  defi: c => `<path d="M6 13 16 6.500 26 13z" fill="#fff"/><g fill="#fff"><rect x="8" y="14.500" width="2.800" height="7.500"/><rect x="14.600" y="14.500" width="2.800" height="7.500"/><rect x="21.200" y="14.500" width="2.800" height="7.500"/><rect x="6" y="23" width="20" height="2.600" rx=".6"/></g>`,
  nft: c => `<path d="M16 5.500 25.500 11v10L16 26.500 6.500 21V11z" fill="none" stroke="#fff" stroke-width="2.200" stroke-linejoin="round"/><path d="M9.500 20.500 14 14l3 4 2-2.500 3.500 5z" fill="#fff"/><circle cx="20" cy="12.500" r="1.600" fill="#fff"/>`
};

// clave: [color de la moneda, color de fondo, escena, x, y] (x, y = centro de la moneda)
const ART = {
  btc: ['#f7931a', '#3b1d66', 'space', 420, 372], eth: ['#627eea', '#16285e', 'peaks', 400, 300],
  usdt: ['#26a17b', '#0c4a4f', 'island', 420, 280], bnb: ['#e0a512', '#4a2413', 'city', 400, 320],
  sol: ['#8b45e8', '#0e4e58', 'space', 385, 385], xrp: ['#3f5566', '#123a63', 'island', 390, 300],
  doge: ['#c3a634', '#26407c', 'space', 400, 362], ada: ['#0f4fd1', '#4b2a74', 'peaks', 410, 310],
  trx: ['#e01030', '#2a1a4f', 'city', 420, 310], ltc: ['#8c97a6', '#1c4a72', 'peaks', 390, 305],
  avax: ['#e84142', '#21406e', 'peaks', 400, 295], dot: ['#e6007a', '#1f2f7a', 'space', 410, 380],
  link: ['#2a5ada', '#5a2a55', 'city', 390, 315], ton: ['#0098ea', '#5c3320', 'island', 400, 290],
  xlm: ['#2c2f36', '#234a8c', 'space', 395, 375], shib: ['#f0650e', '#5a1f3a', 'garden', 400, 330],
  bch: ['#4fa82e', '#134a5a', 'market', 400, 310], xmr: ['#ff6600', '#2b2f52', 'city', 405, 325],
  sui: ['#3d95f5', '#0a4470', 'island', 410, 285], pepe: ['#4aa53e', '#1f5a3d', 'garden', 400, 325],
  wallet: ['#5b78f0', '#35205e', 'market', 400, 315], chain: ['#12a5a5', '#23305f', 'city', 400, 318],
  mining: ['#c77d1e', '#33261c', 'cave', 400, 330], web3: ['#a04be0', '#12355c', 'space', 405, 378],
  defi: ['#1f9d63', '#1d3a63', 'market', 400, 305], nft: ['#ea3f84', '#2a2466', 'cave', 400, 325]
};

// ---- Utilidades ----
let seed = 1;
const rnd = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (seed / 2147483647) * (a - b); };
const pick = list => list[Math.floor(rnd(list.length))];
const f = n => +n.toFixed(1);
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const mix = (hex, to, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + parseInt(to.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const light = (c, t) => mix(c, '#ffffff', t);
const dark = (c, t) => mix(c, '#05060c', t);
const GOLD = '#ffc800';

const stars = (n, maxY) => times(n, () => `<circle cx="${f(rnd(800))}" cy="${f(rnd(maxY))}" r="${f(rnd(3.6, 1))}" fill="#fff" opacity="${f(rnd(1, .35))}"/>`);
const spark = (x, y, r, c = '#fff') => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z" fill="${c}"/>`;
const cloud = (x, y, s, c = '#fff', o = .9) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}" opacity="${o}"><circle cx="0" cy="0" r="26"/><circle cx="34" cy="-16" r="34"/><circle cx="74" cy="0" r="28"/><rect x="-24" y="-4" width="124" height="30" rx="15"/></g>`;
const coinSide = (x, y, w = 92, c = GOLD) => `<g><rect x="${x}" y="${y}" width="${w}" height="20" rx="8" fill="${c}" stroke="${dark(c, .45)}" stroke-width="3"/>${times(6, i => `<path d="M${x + 13 + i * (w - 26) / 5} ${y + 5}v10" stroke="${dark(c, .35)}" stroke-width="3"/>`)}</g>`;
const stack = (x, base, n, w, c) => times(n, i => coinSide(x + (i % 2 ? 5 : 0), base - 21 * (i + 1), w, c));
const gem = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30-12-16-30h32L30-12 0 30z" fill="${c}"/><path d="M-30-12h60L0 30z" fill="${dark(c, .22)}"/><path d="M-16-30-8-12 0-30 8-12 16-30M-8-12 0 30 8-12" fill="none" stroke="${light(c, .6)}" stroke-width="2.500"/></g>`;
const balloon = (x, y, s, a, b) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-70c42 0 62 30 62 60 0 32-32 52-46 74h-32C-30 42-62 22-62-10c0-30 20-60 62-60z" fill="${a}"/><path d="M0-70c18 0 27 30 27 60 0 32-13 52-19 74H-8C-14 42-27 22-27-10c0-30 9-60 27-60z" fill="${b}"/><path d="M-14 64-10 88M14 64 10 88" stroke="#3b2413" stroke-width="3"/><rect x="-14" y="86" width="28" height="22" rx="4" fill="#8a5426"/></g>`;
const bird = (x, y, s, c = '#fff') => `<path d="M${x - 18 * s} ${y - 6 * s}q${9 * s}-${8 * s} ${18 * s} ${6 * s}q${9 * s}-${14 * s} ${18 * s}-${6 * s}" fill="none" stroke="${c}" stroke-width="${f(4 * s)}" stroke-linecap="round"/>`;
const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-7" y="-10" width="14" height="28" fill="#5b3a1e"/><path d="M0-120 34-62H16L44-10H-44L-16-62H-34z" fill="${c}"/><path d="M0-120 34-62H16L44-10H0z" fill="${dark(c, .28)}"/></g>`;
const rocket = (x, y, s, r, c) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M-14 62Q0 130 14 62z" fill="#ff7a1a"/><path d="M-7 62Q0 100 7 62z" fill="#ffe27a"/><path d="M-26 26-52 66-22 58zM26 26 52 66 22 58z" fill="${c}"/><path d="M0-84C34-46 34 20 22 62h-44C-34 20-34-46 0-84z" fill="#f4f1e8"/><path d="M0-84C34-46 34 20 22 62H0z" fill="#c9c4b4"/><path d="M0-84C14-68 22-52 26-36h-52C-22-52-14-68 0-84z" fill="${c}"/><circle cy="-8" r="13" fill="#1b4d78" stroke="${GOLD}" stroke-width="5"/></g>`;
const blockCube = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-40 38-20 0 0-38-20z" fill="${light(c, .35)}"/><path d="M-38-20 0 0v42l-38-20z" fill="${c}"/><path d="M38-20 0 0v42l38-20z" fill="${dark(c, .35)}"/></g>`;
const ridge = (y, amp, step, c) => { let d = `M0 800V${y}`; for (let x = 0; x < 800; x += step) d += `L${f(x + step / 2)} ${f(y - amp * rnd(1, .45))}L${x + step} ${f(y + rnd(amp * .2))}`; return `<path d="${d}V800z" fill="${c}"/>`; };

function coin(key, c, x, y, r = 172) {
  const inner = LOGOS[key] || OWN[key](c);
  const s = r * 1.42 / 32;
  return `<ellipse cx="${x}" cy="${y + r + 26}" rx="${r * .8}" ry="16" fill="#000" opacity=".28"/>
  <circle cx="${x + 9}" cy="${y + 12}" r="${r}" fill="${dark(c, .6)}"/>
  <circle cx="${x}" cy="${y}" r="${r}" fill="url(#rim)"/>
  <circle cx="${x}" cy="${y}" r="${r - 9}" fill="none" stroke="${dark(c, .5)}" stroke-width="11" stroke-dasharray="4 9.600" opacity=".55"/>
  <circle cx="${x}" cy="${y}" r="${r - 24}" fill="url(#face)" stroke="${dark(c, .45)}" stroke-width="5"/>
  <circle cx="${x}" cy="${y}" r="${r - 38}" fill="none" stroke="${light(c, .55)}" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>
  <svg x="${f(x - 16 * s)}" y="${f(y - 16 * s)}" width="${f(32 * s)}" height="${f(32 * s)}" viewBox="0 0 32 32">${inner}</svg>
  <path d="M${x - r * .8} ${y - r * .22}A${r * .83} ${r * .83} 0 0 1 ${x + r * .1} ${y - r * .82}" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".5"/>`;
}

// ---- Escenas ----
const SCENES = {
  space: (c, b) => {
    const p1 = pick(['#ff8f5a', '#5ad1c0', '#f2c14e']), p2 = pick(['#d95d9b', '#6aa8ff', '#8fd35a']);
    return `<circle cx="250" cy="180" r="300" fill="${light(b, .2)}" opacity=".35"/><circle cx="640" cy="520" r="330" fill="${c}" opacity=".18"/>
    ${stars(95, 640)}
    <g transform="translate(118 128)"><circle r="68" fill="${p1}"/><path d="M-64-22q60 26 126-6M-66 14q70 30 132 0" stroke="${dark(p1, .3)}" stroke-width="13" fill="none"/><ellipse rx="112" ry="27" transform="rotate(-18)" fill="none" stroke="${light(p1, .55)}" stroke-width="11"/><path d="M-67-8A68 68 0 0 1 67-22L62-34A68 68 0 0 0-62-30z" fill="${p1}"/></g>
    ${rocket(672, 150, 1.12, 38, c)}
    <path d="M372 60 L470 96" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".5"/><circle cx="478" cy="99" r="13" fill="#fff3c4"/>
    <g transform="translate(92 440)"><path d="M-46-10-20-42 26-36 48 2 22 38-30 32z" fill="#8c7d74"/><circle cx="-12" cy="-10" r="11" fill="#6a5c55"/><circle cx="18" cy="8" r="8" fill="#6a5c55"/></g>
    <g transform="translate(716 432)"><rect x="-22" y="-16" width="44" height="34" rx="6" fill="#dfe5ee"/><rect x="-86" y="-12" width="54" height="26" fill="#2f6fd0" stroke="#bcd4ff" stroke-width="3"/><rect x="32" y="-12" width="54" height="26" fill="#2f6fd0" stroke="#bcd4ff" stroke-width="3"/><path d="M0-16v-22" stroke="#dfe5ee" stroke-width="4"/><circle cy="-42" r="7" fill="${GOLD}"/></g>
    <path d="M0 800V640Q200 560 400 606T800 610V800z" fill="${light(b, .42)}"/><path d="M0 800V700Q240 636 460 690T800 672V800z" fill="${light(b, .25)}"/>
    <ellipse cx="150" cy="676" rx="54" ry="17" fill="${dark(b, .1)}" opacity=".6"/><ellipse cx="390" cy="742" rx="66" ry="19" fill="${dark(b, .2)}" opacity=".6"/><ellipse cx="560" cy="650" rx="34" ry="11" fill="${dark(b, .1)}" opacity=".6"/>
    <g transform="translate(120 640)"><path d="M0 40V-62" stroke="#eee" stroke-width="7"/><path d="M4-60q34-14 60 2 v40q-28-14-60 0z" fill="${GOLD}"/></g>
    <g transform="translate(655 648)"><path d="M-54 40a54 54 0 0 1 108 0z" fill="#dff1ff" opacity=".85"/><path d="M-18 40a18 26 0 0 1 36 0z" fill="${p2}"/><rect x="-62" y="38" width="124" height="16" rx="6" fill="#7e8798"/></g>
    ${stack(330, 720, 3, 80, GOLD)}${spark(560, 60, 24, GOLD)}${spark(255, 300, 15)}${spark(735, 300, 17, p2)}`;
  },
  city: (c, b) => {
    const wins = ['#ffd95c', '#ffeaa8', '#7fd8ff', '#ff9d6b'];
    const tower = (x, w, h, col) => `<g><rect x="${x}" y="${640 - h}" width="${w}" height="${h}" fill="${col}"/><rect x="${x + w * .7}" y="${640 - h}" width="${w * .3}" height="${h}" fill="#000" opacity=".2"/>${times(Math.floor((h - 24) / 34), r => times(Math.floor((w - 12) / 24), k => rnd() > .3 ? `<rect x="${x + 10 + k * 24}" y="${640 - h + 16 + r * 34}" width="13" height="18" rx="2" fill="${pick(wins)}"/>` : ''))}</g>`;
    return `${stars(55, 300)}<circle cx="400" cy="330" r="290" fill="${c}" opacity=".2"/><circle cx="400" cy="330" r="235" fill="${c}" opacity=".2"/>
    ${balloon(112, 128, .92, '#e8504a', '#ffd9a0')}${cloud(610, 128, 1.05, '#fff', .8)}${cloud(290, 84, .6, '#fff', .55)}
    <g transform="translate(560 236)"><path d="M0 0h70l16-18h14l-6 22 6 18H86L70 14H0q-16-7 0-14z" fill="#eef1f6"/><path d="M24 6 46-28h13L52 6z" fill="${GOLD}"/></g>
    ${tower(0, 96, 250, mix(b, '#6a4a9a', .5))}${tower(92, 82, 370, mix(b, '#2d8a93', .5))}${tower(170, 78, 215, mix(b, '#b1584a', .5))}
    ${tower(560, 84, 235, mix(b, '#3b78b8', .5))}${tower(640, 74, 400, mix(b, '#9a4a7e', .5))}${tower(710, 90, 290, mix(b, '#5f8f4a', .5))}
    <path d="M677 240V178" stroke="#fff" stroke-width="5"/><circle cx="677" cy="174" r="9" fill="#ff5a4f"/><path d="M92 270 133 214 174 270z" fill="${mix(b, '#2d8a93', .7)}"/>
    ${tower(252, 66, 118, mix(b, '#c08a2e', .55))}${tower(330, 90, 82, mix(b, '#4a5f9a', .6))}${tower(432, 116, 132, mix(b, '#2f7f68', .55))}
    <rect y="640" width="800" height="160" fill="${dark(b, .35)}"/><path d="M0 640H800" stroke="${GOLD}" stroke-width="7"/>
    ${times(26, () => { const x = rnd(780), y = rnd(780, 660); return `<path d="M${f(x)} ${f(y)}h${f(rnd(70, 20))}" stroke="${pick([...wins, c])}" stroke-width="6" stroke-linecap="round" opacity=".6"/>`; })}
    <g transform="translate(180 716)"><path d="M-78 0H78L54 38H-54z" fill="#d9483b"/><rect x="-34" y="-30" width="58" height="30" fill="#f3efe2"/><rect x="-24" y="-22" width="12" height="12" fill="#2b6ca3"/><rect x="0" y="-22" width="12" height="12" fill="#2b6ca3"/><rect x="28" y="-46" width="14" height="46" fill="${GOLD}"/></g>
    <g transform="translate(606 722)"><path d="M0-84V0M0-84Q58-44 62 0H0zM0-70Q-34-34-38 0H0" fill="#f7f2e2" stroke="#6b4a2a" stroke-width="4"/><path d="M-62 6H74L52 36H-44z" fill="#7b4a24"/></g>
    ${bird(420, 60, 1.1)}${bird(480, 92, .8)}`;
  },
  peaks: (c, b) => `<circle cx="400" cy="300" r="330" fill="${light(b, .28)}" opacity=".55"/><circle cx="400" cy="300" r="245" fill="${light(c, .3)}" opacity=".3"/>${stars(40, 260)}
    ${balloon(118, 142, .95, '#ff9f45', '#fff0cf')}${cloud(604, 98, 1, '#fff', .85)}${cloud(238, 70, .55, '#fff', .6)}${bird(590, 206, 1.1)}${bird(650, 240, .8)}
    <path d="M-40 640 150 296 330 640z" fill="${mix(b, '#8a92c8', .55)}"/><path d="M150 296 92 402l34-14 24 26 30-30 26 16z" fill="#fff"/><path d="M150 296 330 640H170z" fill="#000" opacity=".16"/>
    <path d="M480 640 676 262 860 640z" fill="${mix(b, '#7a6fb5', .6)}"/><path d="M676 262 612 386l38-16 28 30 30-34 28 16z" fill="#fff"/><path d="M676 262 860 640H700z" fill="#000" opacity=".16"/>
    ${ridge(600, 90, 160, mix(b, '#2f7a6d', .5))}${ridge(650, 60, 100, mix(b, '#1f5a4a', .65))}
    <path d="M0 800V690Q200 640 420 690T800 676V800z" fill="#2f6b46"/><path d="M250 800Q300 706 430 704T700 800z" fill="#4db2e0"/><path d="M360 742h70M420 768h96M340 782h50" stroke="#d6f2ff" stroke-width="6" stroke-linecap="round"/>
    ${tree(58, 740, 1.15, '#2f9a58')}${tree(128, 762, .85, '#57b56a')}${tree(748, 744, 1.2, '#2f8f6a')}
    <g transform="translate(622 664)"><path d="M-54 0V-46H54V0z" fill="#a5652f"/><path d="M-68-42 0-98 68-42z" fill="#d8453a"/><rect x="-14" y="-32" width="26" height="32" fill="#5a3214"/><rect x="24" y="-32" width="18" height="16" fill="${GOLD}"/><rect x="28" y="-108" width="14" height="34" fill="#7b7468"/></g>
    <g transform="translate(210 700)"><path d="M-34 24 0-36 34 24z" fill="${GOLD}"/><path d="M-9 24 0-6 9 24z" fill="#6b4a10"/></g>${spark(330, 40, 16)}${spark(740, 60, 20, GOLD)}`,
  island: (c, b) => `<circle cx="400" cy="290" r="360" fill="${light(b, .25)}" opacity=".6"/><circle cx="400" cy="290" r="262" fill="#ffd98a" opacity=".32"/>
    ${times(16, i => `<path d="M400 290 ${f(400 + 620 * Math.cos(i * Math.PI / 8 - .07))} ${f(290 + 620 * Math.sin(i * Math.PI / 8 - .07))} ${f(400 + 620 * Math.cos(i * Math.PI / 8 + .07))} ${f(290 + 620 * Math.sin(i * Math.PI / 8 + .07))}z" fill="#ffe7ad" opacity=".13"/>`)}
    ${cloud(66, 96, 1.05, '#fff', .92)}${cloud(610, 84, .9, '#ffe9d6', .9)}${bird(330, 66, 1.1)}${bird(396, 92, .75)}${bird(250, 170, .8)}
    <rect y="520" width="800" height="280" fill="#1784a8"/><path d="M0 540q50-26 100 0t100 0 100 0 100 0 100 0 100 0 100 0 100 0V800H0z" fill="#1c9cc0"/><path d="M0 620q50-26 100 0t100 0 100 0 100 0 100 0 100 0 100 0 100 0V800H0z" fill="#1580a4"/>
    <g transform="translate(118 520)"><path d="M0-190V0" stroke="#6b4322" stroke-width="9"/><path d="M6-184Q92-120 96-24H6zM-6-160Q-66-98-70-24H-6z" fill="#fff4dc"/><path d="M6-184Q92-120 96-24H52Q56-120 6-184z" fill="#e2503f"/><path d="M0-190l44 12-44 14z" fill="${GOLD}"/><path d="M-92-10H112L84 40H-66z" fill="#8a4d25"/><path d="M-86 4H104" stroke="${GOLD}" stroke-width="6"/></g>
    <path d="M430 800Q470 660 640 648T800 676V800z" fill="#f2cf86"/><path d="M520 800Q560 706 680 700T800 720V800z" fill="#ffe2a4"/>
    <path d="M712 690Q742 560 690 452" stroke="#8a5a2c" stroke-width="22" fill="none"/><g fill="#2e9e57"><path d="M690 452Q612 392 548 440 630 420 690 452z"/><path d="M690 452Q640 356 566 354 654 384 690 452z"/><path d="M690 452Q716 344 796 344 712 384 690 452z"/><path d="M690 452Q774 404 820 470 750 436 690 452z"/><path d="M690 452Q620 460 594 530 640 476 690 452z"/><path d="M690 452Q764 466 776 540 742 480 690 452z"/></g><circle cx="684" cy="466" r="13" fill="#6b3d1a"/><circle cx="706" cy="470" r="13" fill="#7d4a22"/>
    <g transform="translate(588 712)"><rect x="-56" y="-26" width="112" height="60" rx="6" fill="#8f4f22" stroke="#4a2509" stroke-width="5"/><path d="M-56-26q0-46 56-46t56 46z" fill="#a9632f" stroke="#4a2509" stroke-width="5"/><path d="M-46-26q46-26 92 0z" fill="${GOLD}"/><rect x="-10" y="-34" width="20" height="26" rx="4" fill="${GOLD}" stroke="#4a2509" stroke-width="4"/></g>
    <g transform="translate(300 690)"><path d="M-52 0q40-44 84 0 l30-22v44L32 0q-44 44-84 0z" fill="#ff8a3d"/><circle cx="-24" cy="-5" r="5" fill="#222"/><path d="M0-20q12 20 0 40" stroke="#fff" stroke-width="7" fill="none"/></g>
    <g transform="translate(120 726)"><path d="M-40 0q28-34 62 0l24-18v36L22 0q-34 34-62 0z" fill="${light(c, .25)}"/><circle cx="-20" cy="-4" r="4" fill="#111"/></g>
    ${times(10, () => `<circle cx="${f(rnd(420, 20))}" cy="${f(rnd(790, 650))}" r="${f(rnd(8, 3))}" fill="none" stroke="#d6f5ff" stroke-width="2.500"/>`)}`,
  market: (c, b) => {
    let y = 520; const candles = times(15, i => { const up = i % 4 !== 2; const h = rnd(86, 40); const top = up ? y - h : y; y = up ? y - h * .72 : y + h * .5; y = Math.max(150, y); const col = up ? '#3fd07f' : '#f0564a'; return `<path d="M${34 + i * 52} ${f(top - 22)}v${f(h + 44)}" stroke="${col}" stroke-width="5"/><rect x="${20 + i * 52}" y="${f(top)}" width="28" height="${f(h)}" rx="4" fill="${col}"/>`; });
    return `${times(9, i => `<path d="M0 ${70 + i * 66}H800" stroke="#fff" stroke-width="2" opacity=".12"/>`)}${times(9, i => `<path d="M${50 + i * 88} 0V640" stroke="#fff" stroke-width="2" opacity=".12"/>`)}
    ${candles}<path d="M20 330Q140 250 260 300T500 190 780 80" fill="none" stroke="${GOLD}" stroke-width="7" stroke-dasharray="16 12"/>
    <g transform="translate(112 128)"><circle r="76" fill="#fff"/><path d="M0 0V-76A76 76 0 0 1 72 24z" fill="${c}"/><path d="M0 0 72 24A76 76 0 0 1-44 62z" fill="${GOLD}"/><path d="M0 0-44 62A76 76 0 0 1 0-76z" fill="#7a4ad0"/><circle r="30" fill="${dark(b, .2)}"/></g>
    <g transform="translate(690 118)"><path d="M0 70V-20M-46 22 0-28 46 22" fill="none" stroke="#3fd07f" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/></g>
    <rect y="636" width="800" height="164" fill="#5a371f"/><path d="M0 636H800" stroke="#a86c3a" stroke-width="12"/><path d="M0 700H800M0 756H800M210 642v58M560 700v56M380 756v44" stroke="#3f2411" stroke-width="5"/>
    ${stack(26, 636, 5, 96)}${stack(128, 636, 3, 88, light(c, .15))}
    <g transform="translate(662 552)"><rect x="-86" y="-86" width="172" height="172" rx="14" fill="#7d8796" stroke="#434b58" stroke-width="8"/><rect x="-66" y="-66" width="132" height="132" rx="8" fill="#a8b2c0"/><circle r="40" fill="#5c6675" stroke="#323945" stroke-width="7"/><path d="M0-52V52M-52 0H52" stroke="#e8edf5" stroke-width="9" stroke-linecap="round"/><circle r="12" fill="${GOLD}"/></g>
    ${gem(286, 604, .95, '#4fd1ff')}${gem(488, 608, .85, '#ff6fa5')}${stack(356, 640, 2, 84)}
    <g transform="translate(110 742)"><rect x="-70" y="-24" width="140" height="58" rx="7" fill="#3f9d5d" stroke="#1d5c33" stroke-width="5"/><circle cy="5" r="18" fill="#c9f0d3"/></g><g transform="translate(676 744) rotate(-8)"><rect x="-74" y="-30" width="148" height="62" rx="9" fill="${c}"/><rect x="-74" y="-14" width="148" height="13" fill="#15161c"/><rect x="-58" y="10" width="50" height="9" rx="4" fill="#fff"/></g>${coinSide(330, 736, 100)}${coinSide(452, 762, 90, light(c, .2))}`;
  },
  garden: (c, b) => `<circle cx="400" cy="300" r="350" fill="${light(b, .3)}" opacity=".55"/>${cloud(74, 92, 1, '#fff', .9)}${cloud(600, 118, .85, '#fff', .8)}${bird(310, 60, 1)}
    <g transform="translate(676 74)"><circle r="44" fill="${GOLD}"/>${times(10, i => `<path d="M0-56V-76" stroke="${GOLD}" stroke-width="9" stroke-linecap="round" transform="rotate(${i * 36})"/>`)}</g>
    <path d="M0 800V560Q200 470 420 552T800 520V800z" fill="#2f8f55"/><path d="M0 800V660Q240 590 460 660T800 640V800z" fill="#46ad5f"/>
    <g transform="translate(104 560)"><rect x="-17" y="-120" width="34" height="150" fill="#7a4a24"/><circle cx="-44" cy="-150" r="58" fill="#2f9d4f"/><circle cx="42" cy="-160" r="64" fill="#3cb35e"/><circle cx="0" cy="-214" r="62" fill="#57c873"/>${[[-50, -160], [30, -190], [58, -138], [-8, -232], [-4, -150]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="${GOLD}" stroke="#a97400" stroke-width="4"/>`).join('')}</g>
    <g transform="translate(690 560)"><path d="M-70 40V-60H70V40z" fill="#f0dcb4"/><path d="M-90-54 0-134 90-54z" fill="${dark(c, .1)}"/><path d="M-22 40V-6a22 22 0 0 1 44 0V40z" fill="#5a3216"/><circle cy="-82" r="14" fill="#6bc5f0" stroke="#fff" stroke-width="5"/><rect x="36" y="-34" width="22" height="24" fill="#6bc5f0" stroke="#fff" stroke-width="4"/></g>
    <path d="M330 800Q350 700 500 664 T690 604" fill="none" stroke="#e8c98d" stroke-width="42" stroke-linecap="round"/>
    ${times(13, i => { const x = 30 + i * 62 + rnd(20), y = rnd(780, 700), col = pick(['#ff6f91', '#ffd23f', '#fff', '#b07cff']); return `<path d="M${f(x)} ${f(y)}v34" stroke="#1f6b38" stroke-width="5"/>${times(5, k => `<circle cx="${f(x + 10 * Math.cos(k * 1.257))}" cy="${f(y + 10 * Math.sin(k * 1.257))}" r="8" fill="${col}"/>`)}<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="#e07b00"/>`; })}
    <g transform="translate(232 656)"><ellipse cx="0" cy="8" rx="44" ry="26" fill="#c9772f"/><circle cx="42" cy="-14" r="22" fill="#d98a42"/><path d="M34-32 40-54 52-34z" fill="#8a4a16"/><circle cx="49" cy="-17" r="4" fill="#1a0d04"/><path d="M-40 0Q-72-20-62-44" stroke="#c9772f" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M-24 28v16M20 28v16" stroke="#8a4a16" stroke-width="10" stroke-linecap="round"/></g>
    <g transform="translate(560 214) rotate(-14)"><path d="M0 0Q-34-44-46-8T0 8Q34-44 46-8T0 8" fill="#ff8a5c"/><path d="M0-12V18" stroke="#38200f" stroke-width="5" stroke-linecap="round"/></g>`,
  cave: (c, b) => `<circle cx="400" cy="330" r="330" fill="${light(b, .25)}" opacity=".5"/><circle cx="400" cy="330" r="240" fill="${c}" opacity=".25"/>
    <path d="M0 0H800V150L742 96 690 190 628 84 560 146 500 62 420 118 340 56 276 138 206 78 140 196 78 104 0 210z" fill="${light(b, .14)}"/><path d="M0 0H800V86L700 60 640 112 560 48 460 80 360 30 250 84 150 52 70 118 0 80z" fill="${dark(b, .3)}"/>
    <g transform="translate(120 268)"><path d="M0-96V-34" stroke="#2a1a0c" stroke-width="7"/><path d="M-26-34H26L34 34H-34z" fill="#ffe08a" stroke="#3b2a14" stroke-width="7"/><path d="M0 24q-20-22 0-46 20 24 0 46z" fill="#ff8a1f"/><circle r="92" fill="#ffd45c" opacity=".16"/></g>
    <g transform="translate(686 276)"><path d="M-60 70-34-50 0 50z" fill="#4fd8ff"/><path d="M-20 70 22-84 60 70z" fill="#8b6bff"/><path d="M22-84 60 70H20z" fill="#6446d8"/><path d="M-34-50 0 50-34 60z" fill="#2ca7d0"/></g>
    <path d="M0 800V604Q120 560 250 612T540 604 800 590V800z" fill="${light(b, .2)}"/><path d="M0 800V704H800V800z" fill="${dark(b, .25)}"/>
    <path d="M0 716H800M0 764H800" stroke="#a9b2be" stroke-width="10"/>${times(11, i => `<rect x="${12 + i * 74}" y="702" width="24" height="78" fill="#74451f"/>`)}
    <g transform="translate(600 640)"><path d="M-92-66H92L70 48H-70z" fill="#59636f" stroke="#2b323a" stroke-width="8"/><path d="M-84-66Q-50-124 0-108T84-66z" fill="${GOLD}"/>${gem(-34, -92, .62, '#ff5f7e')}${gem(26, -100, .7, '#4fd1ff')}<path d="M-80-20H80" stroke="#2b323a" stroke-width="7"/><circle cx="-42" cy="58" r="24" fill="#2b323a"/><circle cx="42" cy="58" r="24" fill="#2b323a"/><circle cx="-42" cy="58" r="9" fill="#cfd6de"/><circle cx="42" cy="58" r="9" fill="#cfd6de"/></g>
    <g transform="translate(150 640)"><path d="M-54 44 42-56" stroke="#9a6230" stroke-width="15" stroke-linecap="round"/><path d="M-22-78Q44-92 78-6 40-44-22-78z" fill="#ccd4dd" stroke="#4b545e" stroke-width="5"/></g>
    ${gem(60, 520, .9, '#ff9f45')}${gem(244, 566, .7, '#58e08a')}${gem(742, 520, .8, '#ffd23f')}${stack(292, 700, 3, 84)}${gem(420, 640, .8, '#c77dff')}
    ${times(22, () => spark(f(rnd(790, 10)), f(rnd(620, 90)), f(rnd(12, 5)), pick(['#fff', GOLD, light(c, .4)])))}`
};

for (const [key, [c, b, scene, x, y]] of Object.entries(ART)) {
  seed = [...key].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) % 2147483646 + 1;
  const body = SCENES[scene](c, b);
  writeFileSync(new URL(`${key}.svg`, OUT), `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="800" height="800" viewBox="0 0 800 800">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${dark(b, .25)}"/><stop offset="1" stop-color="${light(b, .22)}"/></linearGradient>
<linearGradient id="rim" x2="1" y2="1"><stop stop-color="${light(c, .75)}"/><stop offset=".5" stop-color="${light(c, .2)}"/><stop offset="1" stop-color="${dark(c, .3)}"/></linearGradient>
<radialGradient id="face" cx=".35" cy=".3" r=".9"><stop stop-color="${light(c, .18)}"/><stop offset="1" stop-color="${dark(c, .22)}"/></radialGradient></defs>
<rect width="800" height="800" fill="url(#sky)"/>
${body}
${coin(key, c, x, y)}
</svg>`.replace(/(\.\d*?)0+(?=[^\d])/g, (m, d) => d === '.' ? '' : d));
}
console.log(`${Object.keys(ART).length} ilustraciones`);
