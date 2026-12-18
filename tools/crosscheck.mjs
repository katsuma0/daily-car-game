#!/usr/bin/env node
// Compare data/cars.csv with government fuel economy data, and print what disagrees.
//
//   node tools/crosscheck.mjs            read the sources from .cache/sources (download if missing)
//   node tools/crosscheck.mjs --offline  don't download anything
//   node tools/crosscheck.mjs --all      also list the weaker notes, cars that agree, and unmatched models
//   node tools/crosscheck.mjs --json     machine-readable output
//
// Sources:
//   - US fueleconomy.gov vehicles.csv, model years 1984 on.
//   - Natural Resources Canada fuel consumption ratings, model years 1995 on
//     (their electric and plug-in lists start at 2012).
//
// This only reports. It never edits the data. Read the output with these in mind:
//   - Both sources list trims as separate models, so names are matched by how they start.
//   - Both skip most heavy-duty trucks and big vans.
//   - Neither can confirm a car first sold before its own first year.
//   - The Canadian list files a few 1999-2001 cars a year early (Audi TT, BMW X5, PT Cruiser).
//   - A car can be sold in only one of the two countries. The data counts either.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { normalize, parseCars, parseCsv } from '../js/rules.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const SOURCE_DIR = path.resolve(option('--sources', path.join(ROOT, '.cache/sources')));
const CARS_FILE = path.resolve(option('--cars', path.join(ROOT, 'data/cars.csv')));

const NRCAN = 'https://open.canada.ca/data/dataset/98f1a129-f628-4ce4-b24d-6f16bf24dd64/resource';
const DOWNLOADS = [
  ['nrcan-1995-2014.csv', `${NRCAN}/42495676-28b7-40f3-b0e0-3d7fe005ca56/download/my1995-2014-fuel-consumption-ratings-5-cycle.csv`],
  ['nrcan-2015-2024.csv', `${NRCAN}/c98b9dc8-b23f-4cd8-8b19-e892da1e4688/download/my2015-2024-fuel-consumption-ratings.csv`],
  ['nrcan-2025.csv', `${NRCAN}/d589f2bc-9a85-4f65-be2f-20f17debfcb1/download/my2025-fuel-consumption-ratings.csv`],
  ['nrcan-2026.csv', `${NRCAN}/9df1b18d-d036-4783-a61c-99f1f75b3ac5/download/my2026-fuel-consumption-ratings.csv`],
  ['nrcan-electric.csv', `${NRCAN}/026e45b4-eb63-451f-b34f-d9308ea3a3d9/download/my2012-2026-battery-electric-vehicles.csv`],
  ['nrcan-plugin.csv', `${NRCAN}/8812228b-a6aa-4303-b3d0-66489225120d/download/my2012-2026-plug-in-hybrid-electric-vehicles.csv`],
  ['epa-vehicles.csv.zip', 'https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip'],
];

function fetchSources() {
  mkdirSync(SOURCE_DIR, { recursive: true });
  for (const [name, url] of DOWNLOADS) {
    const target = path.join(SOURCE_DIR, name);
    const unzipped = target.replace(/\.zip$/, '');
    if (existsSync(target) || existsSync(unzipped)) continue;
    try {
      execFileSync('curl', ['-sSfL', '--max-time', '180', '-o', target, url], { stdio: 'inherit' });
      if (name.endsWith('.zip')) {
        execFileSync('unzip', ['-o', '-q', target, '-d', SOURCE_DIR]);
        if (existsSync(path.join(SOURCE_DIR, 'vehicles.csv'))) {
          writeFileSync(unzipped, readFileSync(path.join(SOURCE_DIR, 'vehicles.csv')));
        }
      }
    } catch {
      console.error(`Could not download ${name}. Carrying on without it.`);
    }
  }
}

// --- Loading the sources ------------------------------------------------------------

/** Every source row becomes { source, year, make, model, kind } where kind is a powertrain. */
function loadSourceRows() {
  const rows = [];
  const read = (name) => {
    const file = path.join(SOURCE_DIR, name);
    return existsSync(file) ? parseCsv(readFileSync(file, 'latin1')) : null;
  };

  // The Canadian list has no hybrid column, so go by the name, plus the few that are hybrid only.
  const HYBRID_ONLY = [
    [/^(prius|insight|cr-z|crown(?! victoria)|niro|ioniq|clarity)/i, 0],
    [/^corvette e-ray/i, 0],
    [/^nsx/i, 2017],
    [/^(sienna|venza)/i, 2021],
    [/^sequoia/i, 2023],
    [/^land cruiser/i, 2024],
    [/^camry/i, 2025],
  ];
  const isHybrid = (model, year) =>
    /hybrid|\bhev\b/i.test(model) || /\d{3}h\b/i.test(model) || HYBRID_ONLY.some(([name, from]) => year >= from && name.test(model));
  // "New Compass", "All-new Q5", and GM's "C1500 Silverado": drop the prefix.
  const tidy = (make, model) => {
    const name = model.replace(/^(all-)?new\s+/i, '');
    return /^(chevrolet|gmc)$/i.test(make.trim()) ? name.replace(/^[CKGH]\d{2,4}(\/[GH]?\d{2})?\s+(?=[A-Z])/, '') : name;
  };

  for (const name of ['nrcan-1995-2014.csv', 'nrcan-2015-2024.csv', 'nrcan-2025.csv', 'nrcan-2026.csv']) {
    const table = read(name);
    if (!table) continue;
    for (const row of table.slice(1)) {
      const year = Number(row[0]);
      if (!Number.isInteger(year) || year < 1900) continue;
      const fuel = (row[7] || '').trim();
      const model = tidy(row[1], row[2]);
      const kind = fuel === 'D' ? 'Diesel' : isHybrid(model, year) ? 'Hybrid' : 'Gas';
      rows.push({ source: 'NRCan', list: 'NRCan', year, make: row[1], model, kind, vclass: row[3] });
    }
  }
  for (const [name, kind] of [
    ['nrcan-electric.csv', 'Electric'],
    ['nrcan-plugin.csv', 'Plug-in'],
  ]) {
    const table = read(name);
    if (!table) continue;
    for (const row of table.slice(1)) {
      const year = Number(row[0]);
      if (!Number.isInteger(year) || year < 1900) continue;
      rows.push({ source: 'NRCan', list: name, year, make: row[1], model: tidy(row[1], row[2]), kind, vclass: row[3] });
    }
  }

  const epa = read('epa-vehicles.csv');
  if (epa) {
    const header = epa[0];
    const col = (n) => header.indexOf(n);
    const [iYear, iMake, iModel, iAtv, iFuel, iClass] = ['year', 'make', 'model', 'atvType', 'fuelType1', 'VClass'].map(col);
    for (const row of epa.slice(1)) {
      const year = Number(row[iYear]);
      if (!Number.isInteger(year)) continue;
      const atv = (row[iAtv] || '').trim();
      const fuel = (row[iFuel] || '').trim();
      let kind = 'Gas';
      if (atv === 'EV' || fuel === 'Electricity') kind = 'Electric';
      else if (atv === 'Plug-in Hybrid') kind = 'Plug-in';
      else if (atv === 'Hybrid') kind = 'Hybrid';
      else if (atv === 'Diesel' || fuel === 'Diesel') kind = 'Diesel';
      else if (atv === 'FCV') kind = 'Fuel cell';
      rows.push({ source: 'EPA', list: 'EPA', year, make: row[iMake], model: row[iModel], kind, vclass: row[iClass] });
    }
  }
  return rows;
}

// --- Matching source models to our cars ----------------------------------------------

// Source model names that don't start with ours. Keys are our car ids.
const EXTRA_NAMES = {
  'acura-cl': ['22cl', '23cl', '30cl', '32cl'],
  'acura-el': ['16el', '17el'],
  'acura-rl': ['35rl'],
  'acura-tl': ['32tl', '25tl'],
  'aston-martin-vanquish': ['v12vanquish'],
  'aston-martin-vantage': ['v8vantage', 'v12vantage'],
  'audi-allroad': ['a4allroad', 'a6allroad', 'allroad'],
  'audi-a6-e-tron': ['a660etron', 'a6sportbacketron', 's6etron', 's6sportbacketron'],
  'audi-e-tron-gt': ['setrongt', 'rsetrongt'],
  'audi-q8-e-tron': ['q8sportbacketron', 'sq8etron', 'sq8sportbacketron'],
  'bentley-flying-spur': ['continentalflyingspur'],
  'bmw-3-series': ['activehybrid3'],
  'bmw-5-series': ['activehybrid5'],
  'bmw-7-series': ['activehybrid7', 'alpinab7'],
  'bmw-8-series': ['m850'],
  'bmw-2-series': ['m235', 'm240'],
  'bmw-x6': ['activehybridx6'],
  'chevrolet-s-10': ['s10'],
  'chevrolet-silverado-1500': ['silverado', 'silverado15'],
  'chrysler-town-country': ['townandcountry'],
  'ferrari-360': ['369modena'],
  'ferrari-458-italia': ['458'],
  'ferrari-f430': ['430scuderi'],
  'ford-e-series': ['e150', 'e250', 'e350', 'econoline', 'clubwagon'],
  'ford-f-150': ['f150'],
  'genesis-g80': ['electrifiedg80'],
  'genesis-gv70': ['electrifiedgv70'],
  'gmc-sierra-1500': ['sierra', 'sierra15'],
  'honda-crosstour': ['accordcrosstour'],
  'hyundai-xg350': ['xg350'],
  'jeep-wrangler': ['tj', 'wrangler'],
  'lamborghini-murcielago': ['murcielargo'],
  'land-rover-discovery': ['discoveryseriesii'],
  'lexus-sc': ['sc'],
  'maserati-grancabrio': ['grancabrio'],
  'mazda-b-series': ['b2300', 'b2500', 'b3000', 'b4000', 'b2000', 'b2200', 'b2600'],
  'mazda-mx-5-miata': ['mx5'],
  'mclaren-mp4-12c': ['12c'],
  'mercedes-benz-amg-gt': ['amggt', 'mercedesamggt'],
  'mercedes-benz-m-class': ['ml'],
  'mercedes-benz-sl-class': ['sl', 'amgsl'],
  'mini-clubman': ['cooperclubman', 'coopersclubman', 'johncooperworksclubman'],
  'mini-countryman': ['coopercountryman', 'cooperscountryman', 'coopersecountryman', 'johncooperworkscountryman', 'jcwcountryman'],
  'mini-paceman': ['cooperpaceman', 'cooperspaceman'],
  'nissan-armada': ['pathfinderarmada'],
  'porsche-911': ['carrera', 'targa'],
  'porsche-boxster': ['718boxster', '718spyder'],
  'porsche-cayman': ['718cayman', '718gt4'],
  'ram-1500': ['1500', 'ram1500'],
  'ram-2500': ['2500', 'ram2500'],
  'ram-3500': ['3500', 'ram3500'],
  'ram-promaster': ['promaster'],
  'saturn-l-series': ['ls', 'lw', 'l100', 'l200', 'l300'],
  'saturn-s-series': ['sl', 'sc', 'sw'],
  'smart-fortwo': ['fortwo', 'eqfortwo'],
  'subaru-crosstrek': ['xvcrosstrek'],
  'subaru-outback': ['legacyoutback'],
  'subaru-tribeca': ['b9tribeca'],
  'subaru-wrx': ['imprezawrx'],
  'subaru-wrx-sti': ['imprezawrxsti', 'wrxsti'],
  'tesla-model-3': ['model3'],
  'toyota-camry-solara': ['solara'],
  'toyota-mr2': ['mr2'],
  'toyota-supra': ['grsupra'],
  'volkswagen-beetle': ['newbeetle'],
  'volkswagen-cc': ['passatcc'],
  'volkswagen-gti': ['golfgti', 'rabbitgti'],
};

const MAKE_ALIASES = { srt: 'dodge', amgeneral: 'hummer', mercedesamg: 'mercedesbenz', mercedesmaybach: 'mercedesbenz', smarteq: 'smart' };

function buildMatcher(cars) {
  const byMake = new Map();
  for (const car of cars) {
    const make = car.search.make;
    if (!byMake.has(make)) byMake.set(make, []);
    const keys = [car.search.model, ...(EXTRA_NAMES[car.id] || [])];
    byMake.get(make).push({ car, keys, stem: car.search.stem !== car.search.model ? car.search.stem : null });
  }
  return (row) => {
    let make = normalize(row.make);
    make = MAKE_ALIASES[make] || make;
    let model = normalize(row.model);
    // "Dodge Ram 1500" is the Ram 1500.
    if (make === 'dodge' && /^ram\d/.test(model)) {
      make = 'ram';
      model = model.slice(3);
    }
    if (make === 'ram' && /^ram\d/.test(model)) model = model.slice(3);
    const entries = byMake.get(make);
    if (!entries) return null;
    let best = null;
    let bestLength = 0;
    for (const entry of entries) {
      for (const key of entry.keys) {
        if (key.length > bestLength && model.startsWith(key)) {
          best = entry.car;
          bestLength = key.length;
        }
      }
    }
    if (best) return best;
    // "C 300" for the C-Class, "328i" for the 3 Series.
    for (const entry of entries) {
      if (entry.stem && model.startsWith(entry.stem) && /\d/.test(model[entry.stem.length] || '')) {
        if (entry.stem.length > bestLength) {
          best = entry.car;
          bestLength = entry.stem.length;
        }
      }
    }
    return best;
  };
}

// --- The report ------------------------------------------------------------------------

function main() {
  if (!flag('--offline')) fetchSources();
  const { cars, problems } = parseCars(readFileSync(CARS_FILE, 'utf8'));
  if (problems.length) {
    console.error(`Fix these first:\n${problems.join('\n')}`);
    process.exit(1);
  }
  const rows = loadSourceRows();
  if (rows.length === 0) {
    console.error(`No source data in ${SOURCE_DIR}.`);
    process.exit(1);
  }
  const sources = [...new Set(rows.map((r) => r.source))];
  const yearsOf = (pick) => {
    const out = {};
    for (const row of rows) {
      const key = pick(row);
      const y = (out[key] ||= { min: row.year, max: row.year });
      y.min = Math.min(y.min, row.year);
      y.max = Math.max(y.max, row.year);
    }
    return out;
  };
  const sourceYears = yearsOf((r) => r.source);
  const listYears = yearsOf((r) => r.list);
  const horizon = Math.max(...sources.map((s) => sourceYears[s].max));

  const match = buildMatcher(cars);
  const seen = new Map(cars.map((car) => [car.id, { car, first: null, last: 0, kinds: new Set(), names: new Set() }]));
  const unmatched = new Map();
  const ourMakes = new Set(cars.map((car) => car.search.make));

  for (const row of rows) {
    const car = match(row);
    if (!car) {
      const make = MAKE_ALIASES[normalize(row.make)] || normalize(row.make);
      if (ourMakes.has(make) && row.year >= 2000) {
        const key = `${row.make} ${row.model.replace(/\s+(AWD|4WD|4X4|FWD|RWD|2WD|FFV|4MATIC|xDrive|quattro).*$/i, '')}`;
        const entry = unmatched.get(key) || { min: row.year, max: row.year };
        entry.min = Math.min(entry.min, row.year);
        entry.max = Math.max(entry.max, row.year);
        unmatched.set(key, entry);
      }
      continue;
    }
    const entry = seen.get(car.id);
    // "At the edge" means the list starts that year, so the car may well be older.
    const atEdge = row.year <= listYears[row.list].min;
    if (!entry.first || row.year < entry.first.year || (row.year === entry.first.year && !atEdge)) {
      entry.first = { year: row.year, atEdge, source: row.source, name: row.model };
    }
    entry.last = Math.max(entry.last, row.year);
    entry.names.add(row.model);
    if (row.year >= 2000) entry.kinds.add(row.kind);
  }

  const findings = [];
  for (const { car, first, last, kinds, names } of seen.values()) {
    if (!first) {
      findings.push({ car, level: 'uncovered', strong: [], weak: [] });
      continue;
    }
    const strong = [];
    const weak = [];

    if (car.firstYear > first.year) {
      strong.push(`first_year ${car.firstYear}, but the ${first.source} data has a ${first.year} "${first.name}"`);
    } else if (car.firstYear < first.year && !first.atEdge) {
      weak.push(`first_year ${car.firstYear}; first seen in ${first.year} (${first.source})`);
    }

    if (car.stillSold && last < horizon - 1) weak.push(`still_sold yes, but the newest one in the sources is ${last}`);
    else if (car.stillSold && last < horizon) weak.push(`still_sold yes; no ${horizon} model in the sources`);
    else if (!car.stillSold && last >= horizon) strong.push(`still_sold no, but there is a ${last} model in the sources`);

    const known = [...kinds].filter((k) => k !== 'Fuel cell');
    const missing = known.filter((k) => !car.powertrain.includes(k));
    const unseen = car.powertrain.filter((k) => !kinds.has(k));
    if (missing.length) strong.push(`sources also show ${missing.join(', ')}`);
    if (unseen.length) weak.push(`${unseen.join(', ')} not seen in the sources`);

    findings.push({
      car,
      level: strong.length ? 'check' : weak.length ? 'note' : 'ok',
      strong,
      weak,
      span: `${first.year}-${last}`,
      kinds: [...kinds],
      names: [...names].slice(0, 6),
    });
  }

  if (flag('--json')) {
    const out = {
      sources: sourceYears,
      findings: findings.map((f) => ({ id: f.car.id, name: f.car.name, tier: f.car.tier, level: f.level, strong: f.strong, weak: f.weak, span: f.span, kinds: f.kinds, names: f.names })),
      unmatched: [...unmatched.entries()].map(([name, e]) => ({ name, min: e.min, max: e.max })),
    };
    console.log(JSON.stringify(out, null, 1));
    return;
  }

  const of = (level) => findings.filter((f) => f.level === level);
  const title = (f) => `${f.car.name} [${f.car.tier || 'guess-only'}]  (in the sources ${f.span})`;
  console.log(`Sources: ${sources.map((s) => `${s} ${sourceYears[s].min}-${sourceYears[s].max}`).join(', ')}`);
  console.log(`${cars.length} cars: ${of('ok').length} agree, ${of('check').length} to check, ${of('note').length} with a weaker note, ${of('uncovered').length} not covered.\n`);
  console.log('To check:');
  for (const f of of('check')) {
    console.log(`${title(f)}`);
    for (const line of [...f.strong, ...f.weak]) console.log(`    ${line}`);
  }
  if (!flag('--all')) {
    console.log('\nRun with --all for the weaker notes, the cars that agree, and source models that match nothing.');
    return;
  }
  console.log('\nWeaker notes (often fine: sold in one country only, a hybrid the name does not give away, an older name):');
  for (const f of of('note')) {
    console.log(`${title(f)}`);
    for (const line of f.weak) console.log(`    ${line}`);
  }
  console.log('\nNot covered by the sources:');
  console.log(of('uncovered').map((f) => f.car.name).join(', ') || '(none)');
  console.log('\nAgree:');
  for (const f of of('ok')) console.log(`${f.car.name}  (${f.span})  ${f.kinds.join('|')}`);
  console.log('\nSource models from our makes that match no car (2000 on):');
  for (const [name, e] of [...unmatched.entries()].sort()) console.log(`${name}  ${e.min}-${e.max}`);
}

main();
