#!/usr/bin/env node
// Draws the app icons: the covered car on its turntable.
//
//   node tools/make-icons.mjs
//
// It writes icons/icon.svg, then uses Playwright to turn it into the PNG sizes phones ask for.
// Playwright isn't a dependency of the game, so install it first if you want to run this:
//   npm install --no-save playwright && npx playwright install chromium

import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { coverArt } from '../js/art.js';

const ICONS = fileURLToPath(new URL('../icons/', import.meta.url));

// The light theme's colours, spelled out, because an icon can't read the page's CSS.
const COLOURS = {
  '--cover-light': '#fbfcfc',
  '--cover-mid': '#cfd6da',
  '--cover-dark': '#98a3a9',
  '--cover-fold': '#88949a',
  '--cover-shine': '#ffffff',
};
const WALL = '#35c4c2';
const FLOOR = '#0f7f86';
const BASEBOARD = '#e6f7f6';
const RED = '#c8102e';
const GOLD = '#f6c744';

const cover = coverArt().replace(/var\((--[a-z-]+)\)/g, (_, name) => COLOURS[name]);

/**
 * The icon as SVG text.
 * `corner` rounds the square. `inset` shrinks the drawing toward the middle,
 * for "maskable" icons where the phone crops the edges into its own shape.
 */
function iconSvg({ corner = 0, inset = 1 } = {}) {
  const flags = [RED, '#ffffff', GOLD, RED, '#ffffff', GOLD, RED]
    .map((colour, i) => {
      const x = 40 + i * 72;
      const t = x / 512;
      const y = 44 + 120 * t * (1 - t);
      return `<path d="M${x - 26},${y.toFixed(1)} L${x + 26},${y.toFixed(1)} L${x},${(y + 58).toFixed(1)} Z" fill="${colour}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <clipPath id="shape"><rect width="512" height="512" rx="${corner}"/></clipPath>
    <linearGradient id="cloth" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${COLOURS['--cover-light']}"/>
      <stop offset="0.55" stop-color="${COLOURS['--cover-mid']}"/>
      <stop offset="1" stop-color="${COLOURS['--cover-dark']}"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#shape)">
    <rect width="512" height="512" fill="${WALL}"/>
    <path d="M70,0 L150,0 L60,512 L-20,512 Z" fill="#ffffff" opacity="0.13"/>
    <rect y="346" width="512" height="166" fill="${FLOOR}"/>
    <rect y="340" width="512" height="8" fill="${BASEBOARD}"/>
    <g transform="translate(256 256) scale(${inset}) translate(-256 -256)">
      <path d="M-20,44 Q256,104 532,44" fill="none" stroke="#14282b" stroke-width="5"/>
      ${flags}
      <ellipse cx="256" cy="404" rx="236" ry="34" fill="#b4c4c6"/>
      <ellipse cx="256" cy="398" rx="228" ry="29" fill="#f2f6f6"/>
      <ellipse cx="256" cy="394" rx="208" ry="14" fill="#000000" opacity="0.2"/>
      <g transform="translate(26 216) scale(1.15)">${cover}</g>
    </g>
  </g>
</svg>
`;
}

await writeFile(`${ICONS}icon.svg`, iconSvg({ corner: 112 }));
console.log('icons/icon.svg');

let chromium;
try {
  // require() finds a global install as well as a local one.
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('Playwright is not installed, so the PNG files were left as they are.');
  process.exit(0);
}

const browser = await chromium.launch();
const shoot = async (file, size, svg) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({ path: `${ICONS}${file}`, omitBackground: true });
  await page.close();
  console.log(`icons/${file}`);
};

await shoot('icon-192.png', 192, iconSvg({ corner: 112 }));
await shoot('icon-512.png', 512, iconSvg({ corner: 112 }));
// Square, with the drawing pulled in: the phone cuts its own shape out of these.
await shoot('icon-maskable-512.png', 512, iconSvg({ inset: 0.78 }));
await shoot('apple-touch-icon.png', 180, iconSvg({ inset: 0.9 }));
await browser.close();
