import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODY_TYPES, CONTINENT_OF, DIFFICULTIES, POWERTRAINS, SIZES } from '../js/config.js';
import { carId, findLookalikes, parseCars, parseCsv, poolFor } from '../js/rules.js';
import { loadCars, readText } from './helpers.js';

// The plan for the answer pools. If you grow a pool on purpose, change the number here.
const POOL_PLAN = { easy: 100, medium: 300, hard: 500 };

const HEADER = 'tier,make,model,parent,country,body,size,powertrain,first_year,still_sold,note';
const GOOD = 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas|Hybrid|Diesel,1975,yes,';

function problemsFor(...lines) {
  return parseCars([HEADER, ...lines].join('\n')).problems;
}

// --- The CSV reader ------------------------------------------------------------

test('CSV: quotes, commas inside quotes, doubled quotes, Windows line endings', () => {
  const rows = parseCsv('a,b,c\r\n1,"two, with comma",3\n4,"say ""hi""",6\n');
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['1', 'two, with comma', '3'],
    ['4', 'say "hi"', '6'],
  ]);
});

test('CSV: empty fields, blank lines, missing final newline, byte order mark', () => {
  assert.deepEqual(parseCsv('\uFEFFa,,c\n\n,,\nx,y,z'), [
    ['a', '', 'c'],
    ['', '', ''],
    ['x', 'y', 'z'],
  ]);
  assert.deepEqual(parseCsv(''), []);
});

test('a note with a comma in it survives', () => {
  const { cars } = loadCars();
  const trax = cars.find((car) => car.name === 'Chevrolet Trax');
  assert.ok(trax.note.includes(','), 'the Trax note is the one with a comma in it');
});

// --- The checker itself ----------------------------------------------------------

test('a good row passes', () => {
  assert.deepEqual(problemsFor(GOOD), []);
});

test('the check fails on duplicate cars', () => {
  const problems = problemsFor(GOOD, GOOD);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /duplicate/);
  // Same car spelled a little differently is still the same id.
  assert.match(problemsFor(GOOD, ',ford,f 150,Ford,USA,Truck,Full-size,Gas,1975,yes,')[0], /duplicate/);
});

test('the check fails on unknown values', () => {
  const bad = {
    tier: 'extreme,Ford,F-150,Ford,USA,Truck,Full-size,Gas,1975,yes,',
    country: 'easy,Ford,F-150,Ford,Atlantis,Truck,Full-size,Gas,1975,yes,',
    body: 'easy,Ford,F-150,Ford,USA,Spaceship,Full-size,Gas,1975,yes,',
    'second body': 'easy,Ford,F-150,Ford,USA,Truck|Boat,Full-size,Gas,1975,yes,',
    size: 'easy,Ford,F-150,Ford,USA,Truck,Enormous,Gas,1975,yes,',
    powertrain: 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Steam,1975,yes,',
    'year text': 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,nineteen75,yes,',
    'year too old': 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,1492,yes,',
    'year too new': 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,2999,yes,',
    sold: 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,1975,maybe,',
    'sold capitalised': 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,1975,Yes,',
    'repeated body': 'easy,Ford,F-150,Ford,USA,Truck|Truck,Full-size,Gas,1975,yes,',
    'repeated powertrain': 'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas|Gas,1975,yes,',
    'wrong case': 'easy,Ford,F-150,Ford,USA,truck,Full-size,Gas,1975,yes,',
  };
  for (const [what, line] of Object.entries(bad)) {
    assert.equal(problemsFor(line).length, 1, `should reject a bad ${what}`);
  }
});

test('the check fails on missing fields', () => {
  const fields = GOOD.split(',');
  const required = ['make', 'model', 'parent', 'country', 'body', 'size', 'powertrain', 'first_year', 'still_sold'];
  const names = HEADER.split(',');
  for (const name of required) {
    const copy = [...fields];
    copy[names.indexOf(name)] = '';
    const problems = problemsFor(copy.join(','));
    assert.equal(problems.length, 1, `should reject a missing ${name}`);
    assert.match(problems[0], /missing/);
  }
  // Too few or too many fields on a line.
  assert.equal(problemsFor('easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas,1975').length, 1);
  assert.equal(problemsFor(`${GOOD},extra`).length, 1);
  // A missing column in the header.
  assert.match(parseCars('tier,make,model\neasy,Ford,F-150').problems[0], /Missing column/);
  assert.match(parseCars('').problems[0], /empty/);
});

test('tier and note may be blank', () => {
  assert.deepEqual(problemsFor(',Ford,F-150,Ford,USA,Truck,Full-size,Gas,1975,yes,'), []);
});

test('the check fails on stray spaces', () => {
  assert.equal(problemsFor('easy,Ford, F-150,Ford,USA,Truck,Full-size,Gas,1975,yes,').length, 1);
});

test('the check fails when one make has two parents or two countries', () => {
  assert.match(
    problemsFor(GOOD, 'easy,Ford,Focus,General Motors,USA,Sedan,Compact,Gas,2000,no,')[0],
    /parent/,
  );
  assert.match(problemsFor(GOOD, 'easy,Ford,Focus,Ford,Germany,Sedan,Compact,Gas,2000,no,')[0], /country/);
});

test('one row with the wrong parent or country is the row that goes, wherever it sits', () => {
  const wrong = 'easy,Ford,Focus,General Motors,Germany,Sedan,Compact,Gas,2000,no,';
  const others = [GOOD, GOOD.replace('F-150', 'F-250'), GOOD.replace('F-150', 'F-350')];
  for (const lines of [[wrong, ...others], [...others, wrong], [others[0], wrong, others[1], others[2]]]) {
    const { cars, problems } = parseCars([HEADER, ...lines].join('\n'));
    assert.deepEqual(cars.map((car) => car.model).sort(), ['F-150', 'F-250', 'F-350']);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Focus/);
    assert.match(problems[0], /parent "General Motors" differs/);
    assert.match(problems[0], /country "Germany" differs/);
  }
  // One against one: the row that comes first in the file is kept.
  const tie = parseCars([HEADER, wrong, GOOD].join('\n'));
  assert.deepEqual(tie.cars.map((car) => car.model), ['Focus']);
  assert.equal(tie.problems.length, 1);
  // A row that's already broken doesn't get a vote.
  const broken = 'easy,Ford,Fiesta,General Motors,Germany,Spaceship,Compact,Gas,2000,no,';
  const voted = parseCars([HEADER, broken, broken.replace('Fiesta', 'Flex'), GOOD].join('\n'));
  assert.deepEqual(voted.cars.map((car) => car.model), ['F-150']);
});

test('a bad row is left out instead of breaking the rest', () => {
  const { cars, problems } = parseCars([HEADER, GOOD, 'easy,Broken,,,,,,,,,', GOOD.replace('F-150', 'F-250')].join('\n'));
  assert.equal(problems.length, 1);
  assert.deepEqual(
    cars.map((car) => car.model),
    ['F-150', 'F-250'],
  );
});

test('the lookalike check finds answers that match on all 7 tiles', () => {
  const { cars } = parseCars(
    [
      HEADER,
      'easy,Ford,F-250,Ford,USA,Truck,Heavy-duty,Gas|Diesel,1953,yes,',
      'easy,Ford,F-350,Ford,USA,Truck,Heavy-duty,Diesel|Gas,1953,yes,',
      'easy,Ford,F-150,Ford,USA,Truck,Full-size,Gas|Hybrid|Diesel,1975,yes,',
    ].join('\n'),
  );
  const groups = findLookalikes(cars);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map((car) => car.model).sort(), ['F-250', 'F-350']);
  // One different tile is enough to tell them apart.
  assert.deepEqual(findLookalikes(cars.filter((car) => car.model !== 'F-350')), []);
});

// --- The real data ---------------------------------------------------------------

test('data/cars.csv has no problems', () => {
  const { problems, cars } = loadCars();
  assert.deepEqual(problems, []);
  assert.ok(cars.length >= 375);
});

test('data/cars.csv has exactly the expected columns', () => {
  const header = readText('data/cars.csv').split(/\r?\n/)[0];
  assert.equal(header, HEADER);
});

test('every car has a unique id made from make and model', () => {
  const { cars } = loadCars();
  const ids = new Set(cars.map((car) => car.id));
  assert.equal(ids.size, cars.length);
  for (const car of cars) {
    assert.equal(car.id, carId(car.make, car.model));
    assert.match(car.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  }
});

test('every value is one the game knows', () => {
  const { cars } = loadCars();
  for (const car of cars) {
    assert.ok(car.country in CONTINENT_OF, `${car.name}: country`);
    assert.ok(SIZES.includes(car.size), `${car.name}: size`);
    assert.ok(car.body.length >= 1 && car.body.every((b) => BODY_TYPES.includes(b)), `${car.name}: body`);
    assert.ok(
      car.powertrain.length >= 1 && car.powertrain.every((p) => POWERTRAINS.includes(p)),
      `${car.name}: powertrain`,
    );
    assert.ok(Number.isInteger(car.firstYear), `${car.name}: first year`);
    assert.equal(typeof car.stillSold, 'boolean');
    assert.ok(car.parent.length > 0, `${car.name}: parent`);
  }
});

test('heavy-duty is only for trucks and truck-based SUVs', () => {
  const { cars } = loadCars();
  for (const car of cars.filter((c) => c.size === 'Heavy-duty')) {
    assert.ok(
      car.body.includes('Truck') || car.body.includes('SUV'),
      `${car.name} is heavy-duty but is a ${car.body.join('/')}`,
    );
  }
});

test('pools are nested and the sizes match the plan', () => {
  const { cars } = loadCars();
  const pools = Object.fromEntries(DIFFICULTIES.map(({ id }) => [id, poolFor(cars, id)]));
  for (const [id, expected] of Object.entries(POOL_PLAN)) {
    assert.equal(
      pools[id].length,
      expected,
      `${id} has ${pools[id].length} possible answers, the plan is ${expected}. ` +
        'If that is on purpose, update POOL_PLAN in test/data.test.js.',
    );
  }
  const idsOf = (pool) => new Set(pool.map((car) => car.id));
  const medium = idsOf(pools.medium);
  const hard = idsOf(pools.hard);
  for (const car of pools.easy) assert.ok(medium.has(car.id), `${car.name} is easy but not in medium`);
  for (const car of pools.medium) assert.ok(hard.has(car.id), `${car.name} is medium but not in hard`);
});

test('every car can be guessed, whatever its tier', () => {
  const { cars } = loadCars();
  const guessOnly = cars.filter((car) => car.tier === '');
  assert.ok(guessOnly.length > 0, 'expected some guess-only cars');
  assert.ok(cars.length > POOL_PLAN.hard);
});

test('no two possible answers match on all 7 tiles, in any pool', () => {
  const { cars } = loadCars();
  for (const { id } of DIFFICULTIES) {
    const groups = findLookalikes(poolFor(cars, id));
    const text = groups.map((group) => group.map((car) => car.name).join(' = ')).join('; ');
    assert.equal(groups.length, 0, `${id} pool has lookalike answers: ${text}`);
  }
});

test('open questions in the notes are written the same way', () => {
  // "Confirm:" marks something a human should check. Keep the spelling consistent so it's easy to list.
  const { cars } = loadCars();
  for (const car of cars) {
    if (/confirm/i.test(car.note)) {
      assert.match(car.note, /Confirm[: ]/, `${car.name}: write open questions as "Confirm: ..."`);
    }
  }
});
