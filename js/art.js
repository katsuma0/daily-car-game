// The drawings: one silver cover and eight generic red cars. All original, no logos.
// Everything is drawn in a 400 x 190 box with the floor at y = 160. Cars face left.

const GROUND = 160;

function wheel(cx, r = 24) {
  const cy = GROUND - r;
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${r + 5}" style="fill:var(--car-shadow)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#1c1e20"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.76).toFixed(1)}" fill="#f3efe4"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.58).toFixed(1)}" fill="#1c1e20"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.48).toFixed(1)}" style="fill:var(--chrome)"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.16).toFixed(1)}" fill="#8d999f"/>
  </g>`;
}

const body = (d) => `<path d="${d}" style="fill:var(--car-red)"/>`;
const sill = (x1, x2, y) => `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="6" style="fill:var(--car-red-dark)"/>`;
const glass = (d) => `<path d="${d}" style="fill:var(--car-glass)"/>`;
const line = (d, w = 2) => `<path d="${d}" fill="none" style="stroke:var(--car-red-dark)" stroke-width="${w}" stroke-linecap="round"/>`;
const chrome = (d, w = 3) => `<path d="${d}" fill="none" style="stroke:var(--chrome)" stroke-width="${w}" stroke-linecap="round"/>`;
const handle = (x, y) => `<rect x="${x}" y="${y}" width="12" height="3" rx="1.5" style="fill:var(--chrome)"/>`;
const headlight = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="6" fill="#ffe9a8"/>`;
const taillight = (x, y) => `<rect x="${x}" y="${y}" width="6" height="12" rx="2" fill="#7d0a1c"/>`;
const bumpers = (front, rear, y) =>
  `<rect x="${front}" y="${y}" width="22" height="8" rx="4" style="fill:var(--chrome)"/><rect x="${rear}" y="${y}" width="22" height="8" rx="4" style="fill:var(--chrome)"/>`;

const CARS = {
  Sedan: () =>
    body('M24,140 L24,116 Q26,104 52,100 L128,94 L162,66 Q170,58 186,58 L262,58 Q278,58 288,68 L310,94 L362,98 Q378,100 380,114 L380,140 Z') +
    sill(24, 380, 134) +
    glass('M168,70 Q172,66 184,66 L214,66 L214,94 L140,94 Z') +
    glass('M222,66 L260,66 Q272,66 279,74 L296,94 L222,94 Z') +
    line('M218,96 L218,132') +
    handle(196, 102) +
    handle(274, 102) +
    headlight(30, 110) +
    taillight(374, 104) +
    bumpers(14, 364, 124) +
    wheel(104) +
    wheel(304),

  Coupe: () =>
    body('M24,140 L24,118 Q26,106 54,102 L150,96 L184,72 Q192,66 206,66 L250,66 Q268,66 284,76 L330,98 L364,100 Q378,102 380,116 L380,140 Z') +
    sill(24, 380, 134) +
    glass('M190,78 Q195,73 206,73 L246,73 Q260,73 272,81 L296,96 L160,96 Z') +
    line('M238,74 L238,96', 3) +
    line('M168,98 L168,132') +
    line('M262,98 L262,132') +
    handle(240, 104) +
    headlight(30, 112) +
    taillight(374, 106) +
    bumpers(14, 364, 126) +
    wheel(104) +
    wheel(308),

  Convertible: () =>
    glass('M160,97 L185,70 L191,97 Z') +
    chrome('M158,97 L184,70', 5) +
    `<rect x="214" y="80" width="16" height="20" rx="5" fill="#4a2f22"/><rect x="246" y="83" width="14" height="17" rx="5" fill="#4a2f22"/>` +
    `<path d="M282,98 Q300,82 334,98 Z" fill="#26282a"/>` +
    body('M24,140 L24,118 Q26,106 54,102 L150,96 L300,96 Q320,93 336,98 L364,100 Q378,102 380,116 L380,140 Z') +
    sill(24, 380, 134) +
    line('M168,98 L168,132') +
    line('M262,98 L262,132') +
    handle(240, 104) +
    headlight(30, 112) +
    taillight(374, 106) +
    bumpers(14, 364, 126) +
    wheel(104) +
    wheel(308),

  Hatchback: () =>
    body('M40,140 L40,116 Q42,104 66,100 L128,94 L160,64 Q168,56 184,56 L286,56 Q300,56 308,68 L330,100 Q346,104 348,118 L348,140 Z') +
    sill(40, 348, 134) +
    glass('M166,68 Q170,64 182,64 L214,64 L214,94 L140,94 Z') +
    glass('M222,64 L262,64 L262,94 L222,94 Z') +
    glass('M270,64 L286,64 Q294,64 299,72 L313,94 L270,94 Z') +
    line('M218,96 L218,132') +
    line('M266,96 L266,128') +
    handle(196, 102) +
    handle(244, 102) +
    headlight(46, 110) +
    taillight(340, 104) +
    bumpers(30, 332, 124) +
    wheel(104) +
    wheel(290),

  Wagon: () =>
    chrome('M190,55 L330,55') +
    body('M24,140 L24,116 Q26,104 52,100 L126,94 L158,66 Q166,58 182,58 L330,58 Q346,58 352,70 L366,98 Q380,102 380,116 L380,140 Z') +
    sill(24, 380, 134) +
    glass('M164,70 Q168,66 180,66 L210,66 L210,94 L138,94 Z') +
    glass('M218,66 L270,66 L270,94 L218,94 Z') +
    glass('M278,66 L328,66 Q338,66 342,74 L352,94 L278,94 Z') +
    line('M214,96 L214,132') +
    line('M274,96 L274,128') +
    handle(192, 102) +
    handle(252, 102) +
    headlight(30, 110) +
    taillight(374, 104) +
    bumpers(14, 364, 124) +
    wheel(104) +
    wheel(306),

  SUV: () =>
    chrome('M176,41 L330,41') +
    body('M28,136 L28,104 Q30,92 54,88 L122,84 L150,52 Q156,44 172,44 L334,44 Q350,44 354,58 L366,90 Q376,94 376,108 L376,136 Z') +
    `<rect x="28" y="124" width="348" height="12" fill="#2a2d2f"/>` +
    glass('M156,56 Q160,52 172,52 L206,52 L206,84 L134,84 Z') +
    glass('M214,52 L268,52 L268,84 L214,84 Z') +
    glass('M276,52 L330,52 Q340,52 343,61 L351,84 L276,84 Z') +
    line('M210,86 L210,122') +
    line('M272,86 L272,122') +
    handle(188, 92) +
    handle(250, 92) +
    headlight(34, 100) +
    taillight(370, 94) +
    bumpers(18, 360, 116) +
    wheel(106, 28) +
    wheel(302, 28),

  Truck: () =>
    body('M24,136 L24,104 Q26,92 50,88 L120,84 L146,52 Q152,44 168,44 L232,44 Q244,44 244,56 L244,86 L372,86 Q380,86 380,96 L380,136 Z') +
    `<rect x="24" y="124" width="356" height="12" fill="#2a2d2f"/>` +
    glass('M152,56 Q156,52 168,52 L196,52 L196,84 L130,84 Z') +
    glass('M204,52 L232,52 Q236,52 236,58 L236,84 L204,84 Z') +
    line('M200,86 L200,122') +
    line('M246,58 L246,122', 3) +
    line('M252,96 L372,96') +
    handle(178, 92) +
    handle(222, 92) +
    headlight(30, 100) +
    taillight(374, 94) +
    bumpers(14, 364, 116) +
    wheel(104, 28) +
    wheel(314, 28),

  Van: () =>
    body('M28,140 L28,112 Q30,100 50,94 L96,84 L140,46 Q148,38 166,38 L346,38 Q362,38 366,52 L374,96 Q378,104 378,116 L378,140 Z') +
    sill(28, 378, 134) +
    glass('M146,50 Q150,46 164,46 L196,46 L196,84 L110,84 Z') +
    glass('M204,46 L262,46 L262,84 L204,84 Z') +
    glass('M270,46 L342,46 Q352,46 354,56 L360,84 L270,84 Z') +
    line('M200,86 L200,132') +
    line('M266,86 L266,132') +
    chrome('M206,94 L330,94', 2) +
    handle(180, 100) +
    handle(246, 100) +
    headlight(34, 108) +
    taillight(372, 100) +
    bumpers(18, 362, 124) +
    wheel(102) +
    wheel(306),
};

export const CAR_SHAPES = Object.keys(CARS);

/** The red car for a body type. Falls back to the sedan for anything unexpected. */
export function carArt(bodyType) {
  const draw = CARS[bodyType] || CARS.Sedan;
  return `<g class="car">${draw()}</g>`;
}

/** The silver cover. One shape for every car, so it gives nothing away. */
export function coverArt() {
  // A fold is a thin sliver that tapers at both ends, the way cloth creases.
  const fold = (x1, y1, cx, cy, x2, y2, width, colour, opacity) =>
    `<path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2} Q${cx + width},${cy + 2} ${x1},${y1} Z" style="fill:var(${colour})" opacity="${opacity}"/>`;
  return `<g class="cover">
    <path d="M4,${GROUND} Q6,128 30,108 Q58,62 118,42 Q160,20 212,18 Q296,16 346,38 Q376,56 386,110 Q394,136 396,${GROUND} Q372,166 348,${GROUND} Q324,154 300,${GROUND} Q276,166 252,${GROUND} Q228,154 204,${GROUND} Q180,166 156,${GROUND} Q132,154 108,${GROUND} Q84,166 60,${GROUND} Q32,154 4,${GROUND} Z" fill="url(#cloth)"/>
    ${fold(40, 104, 28, 132, 22, 156, 5, '--cover-fold', 0.4)}
    ${fold(96, 58, 70, 110, 60, 157, 7, '--cover-fold', 0.5)}
    ${fold(150, 32, 128, 100, 118, 158, 9, '--cover-shine', 0.9)}
    ${fold(210, 19, 200, 90, 196, 158, 6, '--cover-fold', 0.45)}
    ${fold(262, 19, 276, 90, 282, 158, 8, '--cover-fold', 0.5)}
    ${fold(300, 24, 316, 96, 318, 158, 7, '--cover-shine', 0.8)}
    ${fold(344, 40, 358, 104, 354, 157, 7, '--cover-fold', 0.45)}
    <path d="M32,106 Q58,62 118,42 Q160,20 212,18 Q296,16 346,38" fill="none" style="stroke:var(--cover-shine)" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>
  </g>`;
}

/** The whole stage: turntable, shadow, and whatever is parked on it. */
export function stageArt(inner) {
  return `<svg viewBox="0 0 400 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="cloth" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style="stop-color:var(--cover-light)"/>
        <stop offset="0.55" style="stop-color:var(--cover-mid)"/>
        <stop offset="1" style="stop-color:var(--cover-dark)"/>
      </linearGradient>
    </defs>
    <ellipse cx="200" cy="166" rx="198" ry="20" style="fill:var(--turntable-rim)"/>
    <ellipse cx="200" cy="163" rx="192" ry="17" style="fill:var(--turntable)"/>
    <ellipse cx="200" cy="161" rx="176" ry="8" style="fill:var(--car-shadow)"/>
    ${inner}
  </svg>`;
}

/** A string of pennants, the kind a car lot hangs up. Wide enough for any screen; the ends get cropped. */
export function pennantsArt() {
  const colours = ['var(--red)', 'var(--pennant-white)', 'var(--pennant-gold)'];
  const width = 2400;
  const swoop = 200; // the string sags between hooks this far apart
  const step = 25;
  let string = 'M0,6';
  for (let x = 0; x < width; x += swoop) string += ` Q${x + swoop / 2},22 ${x + swoop},6`;
  const flags = [];
  for (let i = 0, x = step / 2; x < width; i++, x += step) {
    const t = (x % swoop) / swoop;
    const y = 6 + 32 * t * (1 - t);
    flags.push(
      `<path d="M${x - 9},${y.toFixed(1)} L${x + 9},${y.toFixed(1)} L${x},${(y + 20).toFixed(1)} Z" style="fill:${colours[i % colours.length]}"/>`,
    );
  }
  return `<svg viewBox="0 0 ${width} 36" preserveAspectRatio="xMidYMin slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <path d="${string}" fill="none" style="stroke:var(--pennant-string)" stroke-width="1.5"/>
    ${flags.join('')}
  </svg>`;
}
