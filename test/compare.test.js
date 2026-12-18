import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareCars, describeTile, shareRow } from '../js/rules.js';
import { carByName, fakeCar } from './helpers.js';

function tile(guess, answer, key) {
  return compareCars(guess, answer).tiles.find((t) => t.key === key);
}

test('seven tiles, in the documented order', () => {
  const { tiles } = compareCars(fakeCar(), fakeCar());
  assert.deepEqual(
    tiles.map((t) => t.key),
    ['make', 'country', 'body', 'size', 'powertrain', 'year', 'sold'],
  );
  assert.deepEqual(
    tiles.map((t) => t.label),
    ['Make', 'Country', 'Body', 'Size', 'Powertrain', 'First year', 'Still sold'],
  );
});

test('the example from the brief: F-150 guessed, Tacoma is the answer', () => {
  const result = compareCars(carByName('Ford F-150'), carByName('Toyota Tacoma'));
  assert.deepEqual(
    result.tiles.map((t) => t.status),
    ['red', 'red', 'green', 'orange', 'orange', 'red', 'green'],
  );
  assert.equal(result.tiles[5].arrow, 'up');
  assert.equal(result.correct, false);
  assert.equal(result.allGreen, false);
  assert.equal(shareRow(result.tiles), '🟥🟥🟩🟧🟧⬆️🟩');
});

test('every tile shows the guessed car, not the answer', () => {
  const guess = fakeCar({
    make: 'Guessmobile',
    parent: 'Guess Corp',
    country: 'Japan',
    body: 'Sedan|Hatchback',
    size: 'Compact',
    powertrain: 'Gas|Hybrid',
    first_year: '1999',
    still_sold: 'no',
  });
  const { tiles } = compareCars(guess, fakeCar());
  assert.deepEqual(
    tiles.map((t) => t.value),
    ['Guessmobile', 'Japan', 'Sedan, Hatchback', 'Compact', 'Gas, Hybrid', '1999', 'No'],
  );
});

test('every tile carries a mark, so colour is never the only signal', () => {
  const guess = fakeCar({ make: 'Other', parent: 'Acme', size: 'Compact', first_year: '1990' });
  const { tiles } = compareCars(guess, fakeCar());
  const marks = Object.fromEntries(tiles.map((t) => [t.key, t.mark]));
  assert.equal(marks.make, '~'); // orange
  assert.equal(marks.country, '='); // green
  assert.equal(marks.size, '~');
  assert.equal(marks.year, '↑');
  const miss = compareCars(fakeCar({ still_sold: 'no' }), fakeCar());
  assert.equal(miss.tiles.find((t) => t.key === 'sold').mark, '×');
  for (const t of tiles) assert.ok(['=', '~', '×', '↑', '↓'].includes(t.mark));
});

test('Make: green for the same make', () => {
  const a = fakeCar({ make: 'Ford', parent: 'Ford', model: 'One' });
  const b = fakeCar({ make: 'Ford', parent: 'Ford', model: 'Two' });
  assert.equal(tile(a, b, 'make').status, 'green');
});

test('Make: orange for a different make with the same parent', () => {
  const a = fakeCar({ make: 'Lincoln', parent: 'Ford' });
  const b = fakeCar({ make: 'Ford', parent: 'Ford' });
  assert.equal(tile(a, b, 'make').status, 'orange');
  assert.equal(tile(carByName('GMC Yukon'), carByName('Chevrolet Tahoe'), 'make').status, 'orange');
});

test('Make: red otherwise', () => {
  const a = fakeCar({ make: 'Ford', parent: 'Ford' });
  const b = fakeCar({ make: 'Toyota', parent: 'Toyota' });
  assert.equal(tile(a, b, 'make').status, 'red');
});

test('Country: green for the same brand country', () => {
  assert.equal(tile(fakeCar({ country: 'Japan' }), fakeCar({ country: 'Japan' }), 'country').status, 'green');
});

test('Country: orange for the same continent', () => {
  const cases = [
    ['Japan', 'South Korea'],
    ['Germany', 'UK'],
    ['Italy', 'Sweden'],
    ['UK', 'Italy'],
  ];
  for (const [a, b] of cases) {
    assert.equal(tile(fakeCar({ country: a }), fakeCar({ country: b }), 'country').status, 'orange', `${a} vs ${b}`);
    assert.equal(tile(fakeCar({ country: b }), fakeCar({ country: a }), 'country').status, 'orange', `${b} vs ${a}`);
  }
});

test('Country: red across continents', () => {
  const cases = [
    ['USA', 'Japan'],
    ['USA', 'Germany'],
    ['South Korea', 'Sweden'],
  ];
  for (const [a, b] of cases) {
    assert.equal(tile(fakeCar({ country: a }), fakeCar({ country: b }), 'country').status, 'red', `${a} vs ${b}`);
  }
});

test('Body: green only for exactly the same set, in any order', () => {
  assert.equal(tile(fakeCar({ body: 'Sedan' }), fakeCar({ body: 'Sedan' }), 'body').status, 'green');
  assert.equal(
    tile(fakeCar({ body: 'Sedan|Hatchback' }), fakeCar({ body: 'Hatchback|Sedan' }), 'body').status,
    'green',
  );
});

test('Body: orange when at least one type is shared', () => {
  assert.equal(tile(fakeCar({ body: 'Sedan' }), fakeCar({ body: 'Sedan|Coupe' }), 'body').status, 'orange');
  assert.equal(tile(fakeCar({ body: 'Sedan|Coupe' }), fakeCar({ body: 'Sedan' }), 'body').status, 'orange');
  assert.equal(
    tile(fakeCar({ body: 'Sedan|Wagon' }), fakeCar({ body: 'Wagon|SUV' }), 'body').status,
    'orange',
  );
});

test('Body: red when nothing is shared', () => {
  assert.equal(tile(fakeCar({ body: 'Truck' }), fakeCar({ body: 'Sedan|Coupe' }), 'body').status, 'red');
});

test('Size: green, one step away is orange, two or more is red', () => {
  const sizes = ['Subcompact', 'Compact', 'Midsize', 'Full-size', 'Heavy-duty'];
  for (let i = 0; i < sizes.length; i++) {
    for (let j = 0; j < sizes.length; j++) {
      const expected = i === j ? 'green' : Math.abs(i - j) === 1 ? 'orange' : 'red';
      const got = tile(fakeCar({ size: sizes[i] }), fakeCar({ size: sizes[j] }), 'size').status;
      assert.equal(got, expected, `${sizes[i]} vs ${sizes[j]}`);
    }
  }
});

test('Powertrain: same set is green, overlap is orange, nothing shared is red', () => {
  const pt = (a, b) => tile(fakeCar({ powertrain: a }), fakeCar({ powertrain: b }), 'powertrain').status;
  assert.equal(pt('Gas|Hybrid', 'Hybrid|Gas'), 'green');
  assert.equal(pt('Electric', 'Electric'), 'green');
  assert.equal(pt('Gas|Hybrid|Diesel', 'Gas|Hybrid'), 'orange');
  assert.equal(pt('Gas', 'Gas|Plug-in'), 'orange');
  assert.equal(pt('Electric', 'Gas|Hybrid|Plug-in|Diesel'), 'red');
});

test('First year: green when equal, never orange', () => {
  assert.equal(tile(fakeCar({ first_year: '2001' }), fakeCar({ first_year: '2001' }), 'year').status, 'green');
  assert.equal(tile(fakeCar({ first_year: '2001' }), fakeCar({ first_year: '2001' }), 'year').arrow, null);
  for (const [guess, answer] of [
    ['2000', '2001'],
    ['2001', '2000'],
    ['1950', '2025'],
  ]) {
    const t = tile(fakeCar({ first_year: guess }), fakeCar({ first_year: answer }), 'year');
    assert.equal(t.status, 'red');
  }
});

test('First year: the arrow points up when the answer is newer, down when older', () => {
  const newer = tile(fakeCar({ first_year: '1975' }), fakeCar({ first_year: '1995' }), 'year');
  assert.equal(newer.arrow, 'up');
  assert.equal(newer.mark, '↑');
  const older = tile(fakeCar({ first_year: '1995' }), fakeCar({ first_year: '1975' }), 'year');
  assert.equal(older.arrow, 'down');
  assert.equal(older.mark, '↓');
});

test('Still sold: green when the same, red when different, never orange', () => {
  const sold = (a, b) => tile(fakeCar({ still_sold: a }), fakeCar({ still_sold: b }), 'sold').status;
  assert.equal(sold('yes', 'yes'), 'green');
  assert.equal(sold('no', 'no'), 'green');
  assert.equal(sold('yes', 'no'), 'red');
  assert.equal(sold('no', 'yes'), 'red');
});

test('guessing the answer is all green and correct', () => {
  const car = carByName('Honda Civic');
  const result = compareCars(car, car);
  assert.equal(result.correct, true);
  assert.equal(result.allGreen, true);
  assert.equal(shareRow(result.tiles), '🟩🟩🟩🟩🟩🟩🟩');
});

test('a lookalike can be all green without being the answer', () => {
  const a = fakeCar({ model: 'Twin A' });
  const b = fakeCar({ model: 'Twin B' });
  const result = compareCars(a, b);
  assert.equal(result.allGreen, true);
  assert.equal(result.correct, false);
});

test('tiles read out loud sensibly', () => {
  const { tiles } = compareCars(carByName('Ford F-150'), carByName('Toyota Tacoma'));
  assert.deepEqual(tiles.map(describeTile), [
    'Make: Ford, no match',
    'Country: USA, no match',
    'Body: Truck, match',
    'Size: Full-size, close',
    'Powertrain: Gas, Hybrid, Diesel, close',
    'First year: 1975, the answer is newer',
    'Still sold: Yes, match',
  ]);
});
