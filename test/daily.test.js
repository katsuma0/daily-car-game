import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTIES } from '../js/config.js';
import {
  dailyCarId,
  dailyOrder,
  dateOfDay,
  dayNumber,
  msUntilNextDay,
  pickPracticeId,
  poolFor,
} from '../js/rules.js';
import { loadCars, readText } from './helpers.js';
import { parseCars } from '../js/rules.js';

/** Run `fn` as if the computer were in another time zone. */
function inZone(zone, fn) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

const ZONES = [
  'America/Toronto',
  'America/Vancouver',
  'America/St_Johns',
  'America/Santiago',
  'Europe/London',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Lord_Howe',
  'Pacific/Auckland',
  'Pacific/Honolulu',
  'Pacific/Kiritimati',
  'UTC',
];

test('the test runner really can switch time zones', () => {
  const toronto = inZone('America/Toronto', () => new Date(2027, 0, 1, 0, 0).getTimezoneOffset());
  const tokyo = inZone('Asia/Tokyo', () => new Date(2027, 0, 1, 0, 0).getTimezoneOffset());
  assert.equal(toronto, 300);
  assert.equal(tokyo, -540);
});

test('day 1 is 17 December 2026, on the local calendar', () => {
  for (const zone of ZONES) {
    inZone(zone, () => {
      assert.equal(dayNumber(new Date(2026, 11, 17, 0, 0, 0)), 1, zone);
      assert.equal(dayNumber(new Date(2026, 11, 17, 12, 0, 0)), 1, zone);
      assert.equal(dayNumber(new Date(2026, 11, 17, 23, 59, 59, 999)), 1, zone);
      assert.equal(dayNumber(new Date(2026, 11, 16, 23, 59, 59, 999)), 0, zone);
      assert.equal(dayNumber(new Date(2026, 11, 18, 0, 0, 0)), 2, zone);
      assert.equal(dayNumber(new Date(2027, 0, 1, 0, 0, 0)), 16, zone);
      assert.equal(dayNumber(new Date(2027, 11, 17, 9, 30, 0)), 366, zone);
    });
  }
});

test('the day comes from the local date, not from UTC', () => {
  // 03:00 UTC on 18 Dec is still the evening of the 17th in Toronto.
  const moment = new Date(Date.UTC(2026, 11, 18, 3, 0, 0));
  assert.equal(inZone('America/Toronto', () => dayNumber(moment)), 1);
  assert.equal(inZone('UTC', () => dayNumber(moment)), 2);
  assert.equal(inZone('Asia/Tokyo', () => dayNumber(moment)), 2);
  // 20:00 UTC on 17 Dec is already the 18th in Auckland.
  const evening = new Date(Date.UTC(2026, 11, 17, 20, 0, 0));
  assert.equal(inZone('Pacific/Auckland', () => dayNumber(evening)), 2);
  assert.equal(inZone('Pacific/Honolulu', () => dayNumber(evening)), 1);
});

test('the car changes exactly at local midnight', () => {
  for (const zone of ZONES) {
    inZone(zone, () => {
      for (const [y, m, d] of [
        [2026, 11, 31],
        [2027, 1, 28],
        [2027, 5, 15],
        [2028, 1, 29],
      ]) {
        const lastSecond = new Date(y, m, d, 23, 59, 59, 999);
        const firstSecond = new Date(y, m, d + 1, 0, 0, 0, 0);
        // Some zones skip midnight when the clocks change, so only compare real midnights.
        if (firstSecond.getHours() !== 0) continue;
        assert.equal(dayNumber(firstSecond), dayNumber(lastSecond) + 1, `${zone} ${y}-${m + 1}-${d}`);
      }
    });
  }
});

test('daylight saving: spring forward does not skip or repeat a day (Toronto, 14 March 2027)', () => {
  inZone('America/Toronto', () => {
    const before = dayNumber(new Date(2027, 2, 13, 12, 0));
    assert.equal(dayNumber(new Date(2027, 2, 13, 23, 59, 59)), before);
    assert.equal(dayNumber(new Date(2027, 2, 14, 0, 0, 0)), before + 1);
    assert.equal(dayNumber(new Date(2027, 2, 14, 1, 59, 59)), before + 1);
    assert.equal(dayNumber(new Date(2027, 2, 14, 3, 0, 0)), before + 1);
    assert.equal(dayNumber(new Date(2027, 2, 14, 23, 59, 59)), before + 1);
    assert.equal(dayNumber(new Date(2027, 2, 15, 0, 0, 0)), before + 2);
  });
});

test('daylight saving: fall back does not skip or repeat a day (Toronto, 7 November 2027)', () => {
  inZone('America/Toronto', () => {
    const before = dayNumber(new Date(2027, 10, 6, 12, 0));
    assert.equal(dayNumber(new Date(2027, 10, 6, 23, 59, 59)), before);
    assert.equal(dayNumber(new Date(2027, 10, 7, 0, 0, 0)), before + 1);
    // 01:30 happens twice that night. Both are the same day.
    const firstPass = new Date(Date.UTC(2027, 10, 7, 5, 30));
    const secondPass = new Date(Date.UTC(2027, 10, 7, 6, 30));
    assert.equal(firstPass.getHours(), 1);
    assert.equal(secondPass.getHours(), 1);
    assert.equal(dayNumber(firstPass), before + 1);
    assert.equal(dayNumber(secondPass), before + 1);
    assert.equal(dayNumber(new Date(2027, 10, 7, 23, 59, 59)), before + 1);
    assert.equal(dayNumber(new Date(2027, 10, 8, 0, 0, 0)), before + 2);
  });
});

test('every calendar day for three years is one day after the last, in every zone', () => {
  for (const zone of ZONES) {
    inZone(zone, () => {
      let expected = dayNumber(new Date(2026, 11, 17, 12, 0));
      assert.equal(expected, 1);
      for (let i = 1; i <= 1100; i++) {
        expected += 1;
        const noon = new Date(2026, 11, 17 + i, 12, 0);
        assert.equal(dayNumber(noon), expected, `${zone} +${i} noon`);
        const early = new Date(2026, 11, 17 + i, 0, 30);
        const late = new Date(2026, 11, 17 + i, 23, 30);
        assert.equal(dayNumber(early), expected, `${zone} +${i} early`);
        assert.equal(dayNumber(late), expected, `${zone} +${i} late`);
      }
    });
  }
});

test('dateOfDay is the inverse of dayNumber', () => {
  assert.deepEqual(dateOfDay(1), { year: 2026, month: 12, day: 17 });
  assert.deepEqual(dateOfDay(2), { year: 2026, month: 12, day: 18 });
  assert.deepEqual(dateOfDay(16), { year: 2027, month: 1, day: 1 });
  for (const day of [1, 15, 16, 100, 366, 1000]) {
    const { year, month, day: d } = dateOfDay(day);
    assert.equal(dayNumber(new Date(year, month - 1, d, 12, 0)), day);
  }
});

test('msUntilNextDay lands on the next local midnight, including on clock-change days', () => {
  inZone('America/Toronto', () => {
    assert.equal(msUntilNextDay(new Date(2027, 0, 5, 23, 59, 59, 0)), 1000);
    assert.equal(msUntilNextDay(new Date(2027, 0, 5, 0, 0, 0, 0)), 24 * 3600 * 1000);
    // Spring forward: the day is 23 hours long.
    assert.equal(msUntilNextDay(new Date(2027, 2, 14, 0, 0, 0, 0)), 23 * 3600 * 1000);
    // Fall back: 25 hours.
    assert.equal(msUntilNextDay(new Date(2027, 10, 7, 0, 0, 0, 0)), 25 * 3600 * 1000);
  });
  for (const zone of ZONES) {
    inZone(zone, () => {
      const now = new Date(2027, 5, 1, 18, 45, 12);
      const wait = msUntilNextDay(now);
      assert.ok(wait > 0);
      assert.equal(dayNumber(new Date(now.getTime() + wait)), dayNumber(now) + 1, zone);
      assert.equal(dayNumber(new Date(now.getTime() + wait - 1)), dayNumber(now), zone);
    });
  }
});

// --- The shuffle ---------------------------------------------------------

const ids = (n, prefix = 'car') => Array.from({ length: n }, (_, i) => `${prefix}-${String(i).padStart(3, '0')}`);

test('no car repeats until the whole pool has been used', () => {
  for (const size of [1, 2, 3, 7, 100, 300, 500]) {
    const pool = ids(size);
    for (const cycle of [0, 1, 5]) {
      const seen = new Set();
      for (let i = 0; i < size; i++) seen.add(dailyCarId(pool, 'easy', cycle * size + i + 1));
      assert.equal(seen.size, size, `size ${size}, cycle ${cycle}`);
    }
  }
});

test('the real pools: every answer comes up exactly once per pass', () => {
  const { cars } = loadCars();
  for (const { id } of DIFFICULTIES) {
    const pool = poolFor(cars, id).map((car) => car.id);
    assert.ok(pool.length > 0, `${id} pool is empty`);
    const firstPass = [];
    for (let day = 1; day <= pool.length; day++) firstPass.push(dailyCarId(pool, id, day));
    assert.deepEqual([...firstPass].sort(), [...pool].sort(), id);
    const secondPass = [];
    for (let day = pool.length + 1; day <= pool.length * 2; day++) secondPass.push(dailyCarId(pool, id, day));
    assert.deepEqual([...secondPass].sort(), [...pool].sort(), `${id} second pass`);
  }
});

test('the daily car is the same for everyone: fixed, and blind to row order', () => {
  const pool = ids(100);
  const shuffledInput = [...pool].reverse();
  const withDuplicates = [...pool, ...pool.slice(0, 10)];
  for (let day = 1; day <= 250; day++) {
    const expected = dailyCarId(pool, 'easy', day);
    assert.equal(dailyCarId(pool, 'easy', day), expected);
    assert.equal(dailyCarId(shuffledInput, 'easy', day), expected);
    assert.equal(dailyCarId(withDuplicates, 'easy', day), expected);
  }
});

test('the shuffle is pinned: these exact answers must never change', () => {
  // If this fails, the seed or the shuffle changed and every player's daily car moved.
  const pool = ids(10);
  assert.deepEqual(dailyOrder(pool, 'easy', 0), [
    'car-004',
    'car-002',
    'car-005',
    'car-001',
    'car-009',
    'car-006',
    'car-007',
    'car-000',
    'car-008',
    'car-003',
  ]);
});

test('it actually shuffles', () => {
  const pool = ids(100);
  const order = dailyOrder(pool, 'easy', 0);
  assert.notDeepEqual(order, pool);
  assert.notDeepEqual(order, [...pool].reverse());
});

test('each difficulty has its own order, even for the same cars', () => {
  const pool = ids(100);
  assert.notDeepEqual(dailyOrder(pool, 'easy', 0), dailyOrder(pool, 'medium', 0));
  assert.notDeepEqual(dailyOrder(pool, 'medium', 0), dailyOrder(pool, 'hard', 0));
});

test('changing one pool does not change another pool’s order', () => {
  const { cars } = loadCars();
  const easy = poolFor(cars, 'easy').map((car) => car.id);
  const medium = poolFor(cars, 'medium').map((car) => car.id);
  const before = dailyOrder(easy, 'easy', 0);

  // Promote a guess-only car into medium. Easy must not move.
  const csv = readText('data/cars.csv');
  const lines = csv.split('\n');
  const index = lines.findIndex((line, i) => i > 0 && line.startsWith(','));
  assert.ok(index > 0, 'expected at least one guess-only car in the data');
  lines[index] = `medium${lines[index]}`;
  const changed = parseCars(lines.join('\n')).cars;
  const mediumAfter = poolFor(changed, 'medium').map((car) => car.id);
  assert.equal(mediumAfter.length, medium.length + 1);
  assert.deepEqual(dailyOrder(poolFor(changed, 'easy').map((car) => car.id), 'easy', 0), before);
});

test('adding guess-only cars does not change any daily answer', () => {
  const { cars } = loadCars();
  const csv = readText('data/cars.csv').trimEnd();
  const extra = [
    ',Testmake,Alpha,Testmake,USA,Sedan,Compact,Gas,2001,no,',
    ',Aaa,First In The Alphabet,Aaa,Japan,SUV,Midsize,Hybrid,2020,yes,',
    ',Zzz,Last,Zzz,Germany,Coupe,Compact,Gas,1999,no,',
  ];
  // Put them at the top, the bottom and the middle of the file.
  const lines = csv.split('\n');
  const mixed = [lines[0], extra[0], ...lines.slice(1, 50), extra[1], ...lines.slice(50), extra[2]];
  const bigger = parseCars(mixed.join('\n'));
  assert.deepEqual(bigger.problems, []);
  assert.equal(bigger.cars.length, cars.length + 3);
  for (const { id } of DIFFICULTIES) {
    const before = poolFor(cars, id).map((car) => car.id);
    const after = poolFor(bigger.cars, id).map((car) => car.id);
    for (let day = -5; day <= 1200; day++) {
      assert.equal(dailyCarId(after, id, day), dailyCarId(before, id, day), `${id} day ${day}`);
    }
  }
});

test('a new pass through the pool is reshuffled, and never opens with the car that just ran', () => {
  for (const size of [3, 4, 5, 10, 100]) {
    const pool = ids(size);
    for (const difficulty of ['easy', 'medium', 'hard']) {
      for (let cycle = -2; cycle < 60; cycle++) {
        const lastOfThis = dailyCarId(pool, difficulty, (cycle + 1) * size);
        const firstOfNext = dailyCarId(pool, difficulty, (cycle + 1) * size + 1);
        assert.notEqual(firstOfNext, lastOfThis, `size ${size} ${difficulty} cycle ${cycle}`);
      }
    }
  }
  assert.notDeepEqual(dailyOrder(ids(100), 'easy', 0), dailyOrder(ids(100), 'easy', 1));
});

test('days before day 1 still get a car', () => {
  const pool = ids(100);
  for (const day of [0, -1, -99, -100, -101]) {
    assert.ok(pool.includes(dailyCarId(pool, 'easy', day)));
  }
});

test('an empty pool gives no car', () => {
  assert.equal(dailyCarId([], 'easy', 1), null);
});

test('today’s answers come from the right pools', () => {
  const { cars } = loadCars();
  const today = dayNumber(new Date());
  for (const { id } of DIFFICULTIES) {
    const pool = poolFor(cars, id);
    const answer = dailyCarId(pool.map((car) => car.id), id, today);
    assert.ok(pool.some((car) => car.id === answer), id);
  }
});

// --- Practice --------------------------------------------------------------

test('practice picks come from the pool and avoid the cars it is told to', () => {
  const pool = ids(20);
  const avoid = pool.slice(0, 19);
  for (let i = 0; i < 50; i++) {
    assert.equal(pickPracticeId(pool, avoid), 'car-019');
  }
  const seen = new Set();
  let n = 0;
  const fakeRandom = () => (n++ % 20) / 20;
  for (let i = 0; i < 20; i++) seen.add(pickPracticeId(pool, [], fakeRandom));
  assert.equal(seen.size, 20);
  assert.equal(pickPracticeId(pool, [], () => 0.999999), 'car-019');
});

test('practice still picks something when every car is on the avoid list', () => {
  const pool = ids(3);
  assert.ok(pool.includes(pickPracticeId(pool, pool)));
  assert.equal(pickPracticeId([], []), null);
});
