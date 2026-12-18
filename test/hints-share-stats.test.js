import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_NAME, HINT_AFTER_MISSES, SHARE_MAX_ROWS } from '../js/config.js';
import {
  buildShareText,
  compareCars,
  computeStats,
  hintValue,
  hintsOffered,
  missesUntilNextHint,
} from '../js/rules.js';
import { carByName, fakeCar, loadCars } from './helpers.js';

// --- Hints ---------------------------------------------------------------------

test('hint thresholds come from one config', () => {
  assert.deepEqual(HINT_AFTER_MISSES, { decade: 4, firstLetter: 7 });
});

test('the decade hint is offered after 4 misses, the first letter after 7', () => {
  assert.deepEqual(hintsOffered(0), []);
  assert.deepEqual(hintsOffered(3), []);
  assert.deepEqual(hintsOffered(4), ['decade']);
  assert.deepEqual(hintsOffered(6), ['decade']);
  assert.deepEqual(hintsOffered(7), ['decade', 'firstLetter']);
  assert.deepEqual(hintsOffered(40), ['decade', 'firstLetter']);
});

test('it knows how long until the next hint', () => {
  assert.equal(missesUntilNextHint(0), 4);
  assert.equal(missesUntilNextHint(3), 1);
  assert.equal(missesUntilNextHint(4), 3);
  assert.equal(missesUntilNextHint(6), 1);
  assert.equal(missesUntilNextHint(7), null);
});

test('the decade hint', () => {
  assert.equal(hintValue('decade', fakeCar({ first_year: '1995' })), '1990s');
  assert.equal(hintValue('decade', fakeCar({ first_year: '2000' })), '2000s');
  assert.equal(hintValue('decade', fakeCar({ first_year: '2019' })), '2010s');
  assert.equal(hintValue('decade', carByName('Chevrolet Suburban')), '1930s');
});

test('the first character hint uses the model, not the make', () => {
  assert.equal(hintValue('firstLetter', carByName('Toyota Tacoma')), 'T');
  assert.equal(hintValue('firstLetter', carByName('Ford F-150')), 'F');
  assert.equal(hintValue('firstLetter', carByName('Toyota 4Runner')), '4');
  assert.equal(hintValue('firstLetter', carByName('Porsche 911')), '9');
  assert.equal(hintValue('firstLetter', carByName('Toyota bZ4X')), 'B');
});

// --- Share text ------------------------------------------------------------------

function rowsFor(guessNames, answerName) {
  const answer = carByName(answerName);
  return guessNames.map((name) => compareCars(carByName(name), answer).tiles);
}

test('share text: game name, day, difficulty, guess count, hints, then one row per guess', () => {
  const rows = rowsFor(['Ford F-150', 'Toyota Tundra', 'Toyota Tacoma'], 'Toyota Tacoma');
  const text = buildShareText({
    mode: 'daily',
    day: 12,
    difficultyLabel: 'Easy',
    status: 'won',
    rows,
    hints: [],
    url: 'https://example.test/game/',
  });
  const lines = text.split('\n');
  assert.equal(lines[0], `${GAME_NAME} #12 (Easy)`);
  assert.equal(lines[1], 'Got it in 3 guesses. No hints.');
  assert.equal(lines[2], '🟥🟥🟩🟧🟧⬆️🟩');
  assert.equal(lines[4], '🟩🟩🟩🟩🟩🟩🟩');
  assert.equal(lines[5], 'https://example.test/game/');
  assert.equal(lines.length, 6);
});

test('share text: hints used are named', () => {
  const rows = rowsFor(['Toyota Tacoma'], 'Toyota Tacoma');
  const base = { mode: 'daily', day: 3, difficultyLabel: 'Hard', status: 'won', rows };
  assert.match(buildShareText({ ...base, hints: ['decade'] }), /Got it in 1 guess\. Hints: decade\./);
  assert.match(
    buildShareText({ ...base, hints: ['firstLetter', 'decade'] }),
    /Hints: decade, first letter\./,
  );
  assert.match(buildShareText({ ...base, hints: [] }), /No hints\./);
});

test('share text: giving up says so', () => {
  const rows = rowsFor(['Ford F-150', 'Honda Civic'], 'Toyota Tacoma');
  const text = buildShareText({ mode: 'daily', day: 9, difficultyLabel: 'Medium', status: 'gaveup', rows, hints: ['decade'] });
  assert.match(text, /Gave up after 2 guesses\. Hints: decade\./);
  assert.match(buildShareText({ mode: 'daily', day: 9, difficultyLabel: 'Medium', status: 'gaveup', rows: [] }), /Gave up after 0 guesses/);
});

test('share text: practice games have no day number', () => {
  const rows = rowsFor(['Toyota Tacoma'], 'Toyota Tacoma');
  const text = buildShareText({ mode: 'practice', difficultyLabel: 'Easy', status: 'won', rows });
  assert.equal(text.split('\n')[0], `${GAME_NAME} practice (Easy)`);
  assert.ok(!text.includes('#'));
});

test('share text never gives the car away', () => {
  const { cars } = loadCars();
  const answer = carByName('Toyota Tacoma');
  const guesses = ['Ford F-150', 'Toyota Tundra', 'Nissan Frontier', 'Toyota Tacoma'];
  const text = buildShareText({
    mode: 'daily',
    day: 5,
    difficultyLabel: 'Easy',
    status: 'won',
    rows: rowsFor(guesses, answer.name),
    hints: ['decade', 'firstLetter'],
    url: 'https://example.test/',
  }).toLowerCase();
  for (const car of cars) {
    // Model names that are only a number ("4", "911") can't be told apart from a guess count.
    if (/[a-z]{2}/i.test(car.model)) {
      assert.ok(!text.includes(car.model.toLowerCase() + ' '), `mentions ${car.model}`);
    }
    assert.ok(!text.includes(car.make.toLowerCase()), `mentions ${car.make}`);
  }
  assert.ok(!text.includes(String(answer.firstYear)));
  assert.ok(!text.includes('1990s'));
});

test('share text: a game whose rows are no longer kept still says how many guesses it took', () => {
  const text = buildShareText({ day: 2, difficultyLabel: 'Easy', status: 'won', rows: [], guesses: 3 });
  assert.equal(text, `${GAME_NAME} #2 (Easy)\nGot it in 3 guesses. No hints.`);
});

test('share text: very long games are trimmed to the last rows', () => {
  const one = rowsFor(['Ford F-150'], 'Toyota Tacoma')[0];
  const rows = Array.from({ length: SHARE_MAX_ROWS + 9 }, () => one);
  const lines = buildShareText({ mode: 'daily', day: 1, difficultyLabel: 'Easy', status: 'gaveup', rows }).split('\n');
  assert.equal(lines[2], '(9 earlier guesses not shown)');
  assert.equal(lines.length, 3 + SHARE_MAX_ROWS);
  assert.match(lines[1], new RegExp(`after ${SHARE_MAX_ROWS + 9} guesses`));
});

// --- Stats -----------------------------------------------------------------------

const won = (n) => ({ s: 'won', n });
const gaveUp = (n) => ({ s: 'gaveup', n });
const playing = (n) => ({ s: 'playing', n });

test('stats: nothing played yet', () => {
  assert.deepEqual(computeStats({}, 10), { played: 0, solved: 0, streak: 0, best: 0, average: null });
  assert.deepEqual(computeStats(undefined, 10), { played: 0, solved: 0, streak: 0, best: 0, average: null });
});

test('stats: played, solved and average guesses', () => {
  const stats = computeStats({ 1: won(3), 2: won(6), 3: gaveUp(9), 4: won(3) }, 4);
  assert.equal(stats.played, 4);
  assert.equal(stats.solved, 3);
  assert.equal(stats.average, 4);
});

test('stats: the average only counts solved games', () => {
  assert.equal(computeStats({ 1: won(2), 2: gaveUp(30) }, 2).average, 2);
  assert.equal(computeStats({ 1: gaveUp(30) }, 1).average, null);
});

test('stats: a streak is solved days in a row, ending today', () => {
  assert.equal(computeStats({ 1: won(3), 2: won(3), 3: won(3) }, 3).streak, 3);
  assert.equal(computeStats({ 3: won(3) }, 3).streak, 1);
});

test('stats: the streak survives until today is over', () => {
  // Solved yesterday, haven't played today yet.
  assert.equal(computeStats({ 1: won(3), 2: won(3) }, 3).streak, 2);
  // Solved yesterday, in the middle of today.
  assert.equal(computeStats({ 1: won(3), 2: won(3), 3: playing(2) }, 3).streak, 2);
});

test('stats: a missed day ends the streak', () => {
  assert.equal(computeStats({ 1: won(3), 2: won(3) }, 4).streak, 0);
  assert.equal(computeStats({ 1: won(3), 2: won(3), 4: won(2) }, 4).streak, 1);
  assert.equal(computeStats({ 1: won(3), 3: won(3) }, 3).streak, 1);
});

test('stats: giving up ends the streak', () => {
  assert.equal(computeStats({ 1: won(3), 2: won(3), 3: gaveUp(5) }, 3).streak, 0);
  assert.equal(computeStats({ 1: won(3), 2: gaveUp(5), 3: won(1) }, 3).streak, 1);
  assert.equal(computeStats({ 1: won(3), 2: gaveUp(5) }, 3).streak, 0);
});

test('stats: starting a day and never finishing it also ends the streak', () => {
  assert.equal(computeStats({ 1: won(3), 2: playing(4), 3: won(2) }, 3).streak, 1);
  assert.equal(computeStats({ 1: won(3), 2: playing(4) }, 3).streak, 0);
});

test('stats: the best streak is remembered', () => {
  const stats = computeStats({ 1: won(1), 2: won(1), 3: won(1), 5: won(1), 6: won(1) }, 6);
  assert.equal(stats.best, 3);
  assert.equal(stats.streak, 2);
});

test('stats: an unfinished game counts as played only once the day is over', () => {
  assert.equal(computeStats({ 5: playing(3) }, 5).played, 0);
  assert.equal(computeStats({ 5: playing(3) }, 6).played, 1);
  assert.equal(computeStats({ 5: playing(0) }, 6).played, 0);
  assert.equal(computeStats({ 5: gaveUp(0) }, 5).played, 1);
});

test('stats: a damaged save never trips the count', () => {
  const won = { s: 'won', n: 3 };
  const records = { 5: won, '06': won, '-0': won, '1e1': won, junk: won, 7: null, 8: 'won', 9: 4 };
  assert.doesNotThrow(() => computeStats(records, 10));
  assert.deepEqual(computeStats(records, 10), { played: 1, solved: 1, streak: 0, best: 1, average: 3 });
  assert.deepEqual(computeStats(null, 10), { played: 0, solved: 0, streak: 0, best: 0, average: null });
});

test('stats: days in the future are ignored', () => {
  assert.deepEqual(computeStats({ 9: won(2) }, 3), { played: 0, solved: 0, streak: 0, best: 0, average: null });
});
