// One game in progress: which car, which guesses, which hints. No DOM code.
// Cars are always referred to by id, never by their place in the list.

import { hintsOffered } from './rules.js';

/**
 * Bring a saved game back, or start a new one.
 * `record` is { a, g, h, s } from storage (or nothing), `byId` is a Map of the cars I know,
 * `freshAnswerId` is the car to use when there's no usable save.
 */
export function restoreGame(record, byId, freshAnswerId) {
  const fresh = { answerId: freshAnswerId, guesses: [], hints: [], status: 'playing' };
  if (!record || !record.a || !byId.has(record.a) || !Array.isArray(record.g)) return fresh;

  // A car that has since left the data can't be shown, so it quietly drops out.
  const guesses = [...new Set(record.g)].filter((id) => byId.has(id));
  let status = record.s === 'won' || record.s === 'gaveup' ? record.s : 'playing';
  if (guesses.includes(record.a)) status = 'won';
  else if (status === 'won') status = 'playing';
  return {
    answerId: record.a,
    guesses,
    hints: Array.isArray(record.h) ? [...new Set(record.h)] : [],
    status,
  };
}

/** What to keep in storage for a game. */
export function toRecord(game) {
  return { a: game.answerId, g: [...game.guesses], h: [...game.hints], s: game.status, n: game.guesses.length };
}

export function missesOf(game) {
  return game.guesses.filter((id) => id !== game.answerId).length;
}

/**
 * Try a guess. Returns one of:
 *   'over'       the game is finished, nothing changes
 *   'duplicate'  that car was already guessed, nothing changes
 *   'won'        that's the car
 *   'miss'       added to the list
 */
export function guess(game, carId) {
  if (game.status !== 'playing') return 'over';
  if (game.guesses.includes(carId)) return 'duplicate';
  game.guesses.push(carId);
  if (carId === game.answerId) {
    game.status = 'won';
    return 'won';
  }
  return 'miss';
}

export function giveUp(game) {
  if (game.status !== 'playing') return false;
  game.status = 'gaveup';
  return true;
}

/** Reveal a hint if it's on offer. Returns true when it was newly revealed. */
export function useHint(game, kind) {
  if (game.status !== 'playing' || game.hints.includes(kind)) return false;
  if (!hintsOffered(missesOf(game)).includes(kind)) return false;
  game.hints.push(kind);
  return true;
}
