import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreGame, toRecord, guess, giveUp, useHint, missesOf } from '../js/game.js';
import { openStore, cleanData, compactData } from '../js/storage.js';
import { STORAGE_KEY, KEEP_GUESSES_DAYS, HINT_AFTER_MISSES } from '../js/config.js';

const byId = new Map(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id) => [id, { id }]));

function fakeBackend(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
  };
}

// --- A game ---------------------------------------------------------------------------

test('a new game starts empty with the car it was given', () => {
  assert.deepEqual(restoreGame(undefined, byId, 'c'), { answerId: 'c', guesses: [], hints: [], status: 'playing' });
});

test('a saved game keeps its own car, even if today would now pick another', () => {
  const game = restoreGame({ a: 'b', g: ['a'], h: [], s: 'playing' }, byId, 'c');
  assert.equal(game.answerId, 'b');
  assert.deepEqual(game.guesses, ['a']);
});

test('a save whose car has left the data starts over', () => {
  const game = restoreGame({ a: 'gone', g: ['a'], h: [], s: 'playing' }, byId, 'c');
  assert.deepEqual(game, { answerId: 'c', guesses: [], hints: [], status: 'playing' });
});

test('guesses that have left the data are dropped, the rest stay in order', () => {
  const game = restoreGame({ a: 'b', g: ['a', 'gone', 'c', 'a'], h: ['decade', 'decade'], s: 'playing' }, byId, 'c');
  assert.deepEqual(game.guesses, ['a', 'c']);
  assert.deepEqual(game.hints, ['decade']);
});

test('a restored game is won exactly when the car is among the guesses', () => {
  assert.equal(restoreGame({ a: 'b', g: ['a', 'b'], h: [], s: 'playing' }, byId, 'c').status, 'won');
  assert.equal(restoreGame({ a: 'b', g: ['a'], h: [], s: 'won' }, byId, 'c').status, 'playing');
  assert.equal(restoreGame({ a: 'b', g: ['a'], h: [], s: 'gaveup' }, byId, 'c').status, 'gaveup');
});

test('guessing: misses, duplicates, the win, and nothing after the end', () => {
  const game = restoreGame(undefined, byId, 'c');
  assert.equal(guess(game, 'a'), 'miss');
  assert.equal(guess(game, 'a'), 'duplicate');
  assert.equal(game.guesses.length, 1);
  assert.equal(guess(game, 'c'), 'won');
  assert.equal(game.status, 'won');
  assert.equal(guess(game, 'b'), 'over');
  assert.deepEqual(game.guesses, ['a', 'c']);
  assert.equal(missesOf(game), 1);
});

test('giving up ends the game once', () => {
  const game = restoreGame(undefined, byId, 'c');
  assert.equal(giveUp(game), true);
  assert.equal(game.status, 'gaveup');
  assert.equal(giveUp(game), false);
  assert.equal(guess(game, 'a'), 'over');
});

test('hints unlock at the configured number of misses, and count once', () => {
  const game = restoreGame(undefined, byId, 'i');
  const others = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let i = 0; i < HINT_AFTER_MISSES.decade - 1; i++) guess(game, others[i]);
  assert.equal(useHint(game, 'decade'), false, 'too early');
  guess(game, others[HINT_AFTER_MISSES.decade - 1]);
  assert.equal(useHint(game, 'firstLetter'), false, 'second hint still locked');
  assert.equal(useHint(game, 'decade'), true);
  assert.equal(useHint(game, 'decade'), false, 'already used');
  for (let i = HINT_AFTER_MISSES.decade; i < HINT_AFTER_MISSES.firstLetter; i++) guess(game, others[i]);
  assert.equal(useHint(game, 'firstLetter'), true);
  assert.deepEqual(game.hints, ['decade', 'firstLetter']);
});

test('a game survives a round trip through its saved form', () => {
  const game = restoreGame(undefined, byId, 'c');
  guess(game, 'a');
  guess(game, 'b');
  const record = JSON.parse(JSON.stringify(toRecord(game)));
  assert.deepEqual(record, { a: 'c', g: ['a', 'b'], h: [], s: 'playing', n: 2 });
  assert.deepEqual(restoreGame(record, byId, 'zzz'), game);
});

// --- Storage --------------------------------------------------------------------------

test('first visit: sensible defaults, and it can save', () => {
  const backend = fakeBackend();
  const store = openStore(backend);
  assert.equal(store.persistent, true);
  assert.deepEqual(store.data.settings, { difficulty: 'easy', mode: 'daily', theme: 'auto' });
  store.data.daily.easy[2] = { a: 'c', g: ['a'], h: [], s: 'playing', n: 1 };
  assert.equal(store.save(), true);
  const again = openStore(backend);
  assert.deepEqual(again.data.daily.easy[2], { a: 'c', g: ['a'], h: [], s: 'playing', n: 1 });
});

test('storage that is missing or throws: the game still runs, just without saving', () => {
  const none = openStore(null);
  assert.equal(none.persistent, false);
  assert.equal(none.data.settings.difficulty, 'easy');
  assert.equal(none.save(), false);

  const blocked = openStore({
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
  });
  assert.equal(blocked.persistent, false);
  blocked.data.daily.easy[1] = { a: 'c', g: [], h: [], s: 'playing', n: 0 };
  assert.equal(blocked.save(), false);
});

test('reload picks up what another tab saved, without swapping the data object', () => {
  const backend = fakeBackend();
  const here = openStore(backend);
  const there = openStore(backend);
  there.data.settings.difficulty = 'hard';
  there.data.daily.easy[2] = { a: 'c', g: ['a', 'c'], h: [], s: 'won', n: 2 };
  there.save();

  const data = here.data;
  assert.equal(here.reload(), true);
  assert.equal(here.data, data);
  assert.equal(here.data.settings.difficulty, 'hard');
  assert.deepEqual(here.data.daily.easy[2], { a: 'c', g: ['a', 'c'], h: [], s: 'won', n: 2 });
  assert.equal(openStore(null).reload(), false);
});

test('storage that fills up later stops saving but does not throw', () => {
  let full = false;
  const backend = fakeBackend();
  const store = openStore({
    getItem: backend.getItem,
    setItem(key, value) {
      if (full) throw new Error('QuotaExceededError');
      backend.setItem(key, value);
    },
  });
  assert.equal(store.save(), true);
  full = true;
  assert.equal(store.save(), false);
  assert.equal(store.persistent, false);
});

test('a broken save file is replaced with a fresh one', () => {
  const backend = fakeBackend({ [STORAGE_KEY]: '{not json' });
  const store = openStore(backend);
  assert.equal(store.persistent, true);
  assert.deepEqual(store.data.daily, { easy: {}, medium: {}, hard: {} });
  assert.doesNotThrow(() => JSON.parse(backend.items.get(STORAGE_KEY)));
});

test('odd values in a save are cleaned up, good ones kept', () => {
  const data = cleanData({
    settings: { difficulty: 'impossible', mode: 'practice', theme: 'neon', extra: 'yes' },
    daily: {
      easy: { 3: { a: 'c', g: ['a', 7, null], h: 'nope', s: 'weird', n: -2 }, soon: { s: 'won' }, 4: 'junk' },
      hard: 'junk',
    },
    practice: { medium: { a: 'b', g: ['a'], h: [], s: 'won' }, easy: { g: [] } },
  });
  assert.deepEqual(data.settings, { difficulty: 'easy', mode: 'practice', theme: 'auto' });
  assert.deepEqual(data.daily.easy, { 3: { a: 'c', g: ['a'], h: [], s: 'playing', n: 1 } });
  assert.deepEqual(data.daily.hard, {});
  assert.equal(data.practice.easy, null);
  assert.deepEqual(data.practice.medium, { a: 'b', g: ['a'], h: [], s: 'won', n: 1 });
  assert.deepEqual(cleanData(null).daily, { easy: {}, medium: {}, hard: {} });
  assert.deepEqual(cleanData([1, 2]).practice, { easy: null, medium: null, hard: null });
});

test('old days keep their result but drop their guess lists', () => {
  const today = 40;
  const data = cleanData({
    daily: {
      easy: {
        [today]: { a: 'c', g: ['a'], h: [], s: 'playing', n: 1 },
        [today - KEEP_GUESSES_DAYS]: { a: 'c', g: ['a', 'c'], h: [], s: 'won', n: 2 },
        [today - KEEP_GUESSES_DAYS - 1]: { a: 'c', g: ['a', 'b', 'c'], h: ['decade'], s: 'won', n: 3 },
      },
    },
  });
  compactData(data, today);
  assert.deepEqual(data.daily.easy[today].g, ['a']);
  assert.deepEqual(data.daily.easy[today - KEEP_GUESSES_DAYS].g, ['a', 'c']);
  assert.deepEqual(data.daily.easy[today - KEEP_GUESSES_DAYS - 1], { s: 'won', n: 3, h: ['decade'] });
  // And a compacted day survives the next load with its count intact.
  assert.deepEqual(cleanData(JSON.parse(JSON.stringify(data))).daily.easy[today - KEEP_GUESSES_DAYS - 1], { s: 'won', n: 3, h: ['decade'] });
});
