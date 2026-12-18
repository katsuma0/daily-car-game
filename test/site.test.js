// Checks on the site as a whole: files that must exist, paths that must stay relative
// (GitHub Pages serves this from a sub-folder), the offline file list, and colour contrast.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BODY_TYPES, STORAGE_KEY } from '../js/config.js';
import { CAR_SHAPES, carArt, coverArt, stageArt } from '../js/art.js';
import { ROOT, readText } from './helpers.js';

const exists = (path) => existsSync(join(ROOT, path));

function filesIn(folder) {
  return readdirSync(join(ROOT, folder))
    .filter((name) => statSync(join(ROOT, folder, name)).isFile())
    .map((name) => `${folder}/${name}`);
}

const html = readText('index.html');
const css = readText('css/style.css');
const sw = readText('sw.js');
const scripts = filesIn('js');

// --- Paths -----------------------------------------------------------------------------

test('everything index.html links to exists and uses a relative path', () => {
  const links = [...html.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)].map((match) => match[1]);
  assert.ok(links.length >= 8, 'expected to find the links in index.html');
  for (const link of links) {
    assert.ok(!/^([a-z]+:)?\/\//i.test(link) && !link.startsWith('/'), `${link} should be a relative path`);
    assert.ok(exists(link), `${link} is linked from index.html but does not exist`);
  }
});

test('no file reaches for the site root', () => {
  const sources = { 'index.html': html, 'css/style.css': css, 'sw.js': sw, 'manifest.webmanifest': readText('manifest.webmanifest') };
  for (const file of scripts) sources[file] = readText(file);
  for (const [file, text] of Object.entries(sources)) {
    const rooted = text.match(/(?:url\(|fetch\(|import\(|from |register\(|href=|src=|"src": |"start_url": |"scope": )\s*['"]?\/(?!\/)[^'")\s]*/g);
    assert.equal(rooted, null, `${file} has a path that starts at the site root: ${rooted}`);
  }
});

test('every import between scripts points at a real file', () => {
  for (const file of scripts) {
    for (const [, target] of readText(file).matchAll(/from '(\.[^']+)'/g)) {
      assert.ok(exists(join('js', target)), `${file} imports ${target}, which does not exist`);
    }
  }
});

test('stylesheet files exist', () => {
  for (const [, target] of css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
    assert.ok(exists(join('css', target)), `css/style.css points at ${target}, which does not exist`);
  }
});

test('every id the page code asks for is in index.html', () => {
  const app = readText('js/app.js');
  const ids = new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((match) => match[1]));
  assert.ok(ids.size > 30);
  ids.delete('retry-button'); // made on the spot when the car list fails to load
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `index.html has no element with id "${id}"`);
  for (const [, template] of app.matchAll(/\$\(`([^`]+)`\)/g)) {
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const id = template.replace('${id}', difficulty);
      assert.ok(html.includes(`id="${id}"`), `index.html has no element with id "${id}"`);
    }
  }
});

// --- Rules stay free of page code ----------------------------------------------------------

test('the rules, game, storage, config and art modules have no DOM code', () => {
  for (const file of ['js/config.js', 'js/rules.js', 'js/game.js', 'js/storage.js', 'js/art.js']) {
    const code = readText(file).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /\b(document|window|navigator|location)\b\s*[.[]/, `${file} touches the page`);
  }
});

test('the early theme script reads the same save as the game', () => {
  assert.ok(readText('js/theme.js').includes(`'${STORAGE_KEY}'`));
});

// --- When the game's own code doesn't arrive ---------------------------------------------------

test('the fallback script runs first, and in browsers too old for the rest', () => {
  const failsafeAt = html.indexOf('<script src="js/failsafe.js"></script>');
  const appAt = html.indexOf('<script type="module" src="js/app.js"></script>');
  assert.ok(failsafeAt > 0 && failsafeAt < appAt, 'js/failsafe.js must load as a plain script before js/app.js');
  // Old-style JavaScript only: it has to work where modules, arrow functions and const do not.
  const code = readText('js/failsafe.js').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /=>|\b(const|let|import|export|class|async|await)\b|`|\?\.|\?\?/);
  // It stands down for the page's own signals, and writes into the line under the guess box.
  const app = readText('js/app.js');
  for (const flag of ['is-ready', 'is-stuck']) {
    assert.ok(code.includes(`'${flag}'`) && app.includes(`classList.add('${flag}')`), `${flag} must be set by app.js and read by failsafe.js`);
  }
  assert.ok(code.includes("getElementById('message')") && html.includes('id="message"'));
});

test('the page preloads exactly the modules the game imports', () => {
  const preloaded = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((match) => match[1]).sort();
  const imported = new Set();
  const follow = (file) => {
    for (const [, target] of readText(file).matchAll(/from '\.\/([^']+)'/g)) {
      if (!imported.has(`js/${target}`)) {
        imported.add(`js/${target}`);
        follow(`js/${target}`);
      }
    }
  };
  follow('js/app.js');
  assert.deepEqual(preloaded, [...imported].sort());
});

test('dialogs can be closed where the browser has no <dialog>', () => {
  // Without this rule such a browser shows both dialogs in the page, always.
  assert.match(css, /\.dialog:not\(\[open\]\)\s*{\s*display:\s*none;/);
  const app = readText('js/app.js');
  assert.ok(!/dialog\.close\(\)/.test(app.replace(/function closeDialog[\s\S]*?\n}\n/, '')), 'close dialogs through closeDialog()');
  assert.equal([...html.matchAll(/<form method="dialog">/g)].length, 2);
});

// --- Offline ---------------------------------------------------------------------------------

const offlineFiles = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);

test('the service worker saves every file the game needs', () => {
  const needed = [
    'index.html',
    'manifest.webmanifest',
    'data/cars.csv',
    ...filesIn('css'),
    ...scripts,
    ...filesIn('fonts').filter((file) => file.endsWith('.woff2')),
    ...filesIn('icons'),
  ];
  for (const file of needed) assert.ok(offlineFiles.includes(file), `${file} is missing from FILES in sw.js`);
  assert.ok(offlineFiles.includes('./'), 'the folder address itself should be saved too');
});

test('the service worker lists nothing that is not there', () => {
  for (const file of offlineFiles) {
    if (file !== './') assert.ok(exists(file), `sw.js lists ${file}, which does not exist`);
  }
  assert.equal(new Set(offlineFiles).size, offlineFiles.length, 'a file is listed twice');
});

test('the cache has a version', () => {
  assert.match(sw, /const VERSION = 'v\d+';/);
});

test('the manifest works from a sub-folder and its icons exist', () => {
  const manifest = JSON.parse(readText('manifest.webmanifest'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  const sizes = manifest.icons.map((icon) => `${icon.sizes}${icon.purpose ? ` ${icon.purpose}` : ''}`);
  for (const wanted of ['192x192', '512x512', '512x512 maskable']) assert.ok(sizes.includes(wanted), `no ${wanted} icon`);
  for (const icon of manifest.icons) assert.ok(exists(icon.src), `${icon.src} does not exist`);
});

test('the font comes with its licence', () => {
  assert.ok(exists('fonts/OFL.txt'));
  assert.match(readText('fonts/OFL.txt'), /SIL OPEN FONT LICENSE/);
});

// --- Drawings --------------------------------------------------------------------------------

test('every body type has its own drawing', () => {
  assert.deepEqual([...CAR_SHAPES].sort(), [...BODY_TYPES].sort());
  const drawings = BODY_TYPES.map(carArt);
  assert.equal(new Set(drawings).size, BODY_TYPES.length);
  for (const drawing of drawings) assert.match(drawing, /^<g class="car">/);
});

test('the cover is one shape that knows nothing about the car', () => {
  assert.equal(coverArt.length, 0, 'coverArt takes no arguments, so it cannot depend on the car');
  const covered = stageArt(coverArt());
  assert.ok(!covered.includes('class="car"'));
  assert.equal(coverArt(), coverArt());
});

test('the drawings carry no words, pictures or links', () => {
  const everything = [coverArt(), ...BODY_TYPES.map(carArt)].join('');
  assert.doesNotMatch(everything, /<(text|image|use|a)\b/);
  assert.doesNotMatch(everything, /https?:/);
});

// --- Contrast -------------------------------------------------------------------------------

function palette(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `no ${selector} block in the stylesheet`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((match) => [match[1], match[2]]));
}

function luminance(hex) {
  const channel = (index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const light = palette(':root');
const themes = { light, dark: { ...light, ...palette(":root[data-theme='dark']") } };

// Text needs 4.5 to 1. Edges of controls and focus rings need 3 to 1.
const TEXT_PAIRS = [
  ['--ink', '--paper'],
  ['--ink', '--paper-2'],
  ['--muted', '--paper'],
  ['--muted', '--paper-2'],
  ['--warning', '--paper'],
  ['--paper', '--ink'],
  ['--on-wall', '--wall'],
  ['--on-floor', '--floor'],
  ['--on-red', '--red'],
  ['--on-green', '--green'],
  ['--on-orange', '--orange'],
  ['--on-plate', '--plate'],
];
const EDGE_PAIRS = [
  ['--edge', '--paper'],
  ['--focus', '--paper'],
  ['--focus', '--wall'],
  ['--ink', '--paper'],
];

for (const [name, colours] of Object.entries(themes)) {
  test(`${name} theme: text is readable`, () => {
    for (const [front, back] of TEXT_PAIRS) {
      assert.ok(colours[front] && colours[back], `${front} or ${back} is not a plain hex colour`);
      const ratio = contrast(colours[front], colours[back]);
      assert.ok(ratio >= 4.5, `${front} on ${back} is ${ratio.toFixed(2)} to 1, needs 4.5`);
    }
  });

  test(`${name} theme: control edges and focus rings stand out`, () => {
    for (const [front, back] of EDGE_PAIRS) {
      const ratio = contrast(colours[front], colours[back]);
      assert.ok(ratio >= 3, `${front} on ${back} is ${ratio.toFixed(2)} to 1, needs 3`);
    }
  });
}

// --- Page basics -------------------------------------------------------------------------------

test('the page has what phones and screen readers look for', () => {
  assert.match(html, /<html lang="en"/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1"/);
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-autocomplete="list"/);
  assert.match(html, /aria-controls="guess-list"/);
  assert.match(html, /id="guess-list" role="listbox"/);
  assert.match(html, /role="status"/);
});

test('motion is switched off for people who ask for less of it', () => {
  const motion = [...css.matchAll(/(animation|transition)\s*:/g)].length;
  const guarded = css.match(/@media \(prefers-reduced-motion: no-preference\) \{/g).length;
  assert.ok(motion > 0 && guarded > 0);
  // Every animation and transition sits inside a "no-preference" block.
  const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/g, '');
  assert.doesNotMatch(outside, /(animation|transition)\s*:/);
});
