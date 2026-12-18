import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCars } from '../js/rules.js';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function readText(relativePath) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');
}

let cached = null;

/** The real data file, parsed once. */
export function loadCars() {
  if (!cached) cached = parseCars(readText('data/cars.csv'));
  return cached;
}

export function carByName(name) {
  const car = loadCars().cars.find((c) => c.name === name);
  if (!car) throw new Error(`No car called "${name}" in data/cars.csv`);
  return car;
}

const HEADER = 'tier,make,model,parent,country,body,size,powertrain,first_year,still_sold,note';

/** Build cars from short CSV lines, for tests that shouldn't depend on the real data. */
export function carsFrom(lines) {
  const { cars, problems } = parseCars([HEADER, ...lines].join('\n'));
  if (problems.length) throw new Error(problems.join('\n'));
  return cars;
}

/** One made-up car. Override whatever the test cares about. */
export function fakeCar(overrides = {}) {
  const fields = {
    tier: 'easy',
    make: 'Acme',
    model: 'Roadrunner',
    parent: 'Acme',
    country: 'USA',
    body: 'Sedan',
    size: 'Midsize',
    powertrain: 'Gas',
    first_year: '2000',
    still_sold: 'yes',
    note: '',
    ...overrides,
  };
  const line = HEADER.split(',')
    .map((name) => fields[name])
    .join(',');
  return carsFrom([line])[0];
}
