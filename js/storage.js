// Saved games and settings. One localStorage key, and a plain object when storage is blocked.
// No DOM code here; the backend is passed in so tests can use a fake one.

import { STORAGE_KEY, KEEP_GUESSES_DAYS, DIFFICULTIES } from './config.js';
import { isDayKey } from './rules.js';

const THEMES = ['auto', 'light', 'dark'];
const MODES = ['daily', 'practice'];
const STATUSES = ['playing', 'won', 'gaveup'];
const difficultyIds = DIFFICULTIES.map((d) => d.id);

function emptyData() {
  const perDifficulty = () => Object.fromEntries(difficultyIds.map((id) => [id, {}]));
  return {
    v: 1,
    settings: { difficulty: difficultyIds[0], mode: 'daily', theme: 'auto' },
    daily: perDifficulty(), // daily[difficulty][day] = { a, g, h, s, n }
    practice: Object.fromEntries(difficultyIds.map((id) => [id, null])), // { a, g, h, s }
  };
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const idList = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);

function cleanRecord(raw) {
  if (!isObject(raw)) return null;
  const record = { s: STATUSES.includes(raw.s) ? raw.s : 'playing' };
  if (typeof raw.a === 'string') record.a = raw.a;
  if (Array.isArray(raw.g)) record.g = idList(raw.g);
  record.h = idList(raw.h);
  const count = Number.isInteger(raw.n) && raw.n >= 0 ? raw.n : 0;
  record.n = Math.max(count, record.g ? record.g.length : 0);
  return record;
}

/** Turn whatever was in storage into the shape the game expects. Never throws. */
export function cleanData(raw) {
  const data = emptyData();
  if (!isObject(raw)) return data;
  if (isObject(raw.settings)) {
    const s = raw.settings;
    if (difficultyIds.includes(s.difficulty)) data.settings.difficulty = s.difficulty;
    if (MODES.includes(s.mode)) data.settings.mode = s.mode;
    if (THEMES.includes(s.theme)) data.settings.theme = s.theme;
  }
  for (const id of difficultyIds) {
    const days = isObject(raw.daily) && isObject(raw.daily[id]) ? raw.daily[id] : {};
    for (const [day, record] of Object.entries(days)) {
      // Only day numbers written the normal way. "02" would be a second copy of day 2.
      const cleaned = isDayKey(day) ? cleanRecord(record) : null;
      if (cleaned) data.daily[id][day] = cleaned;
    }
    const practice = isObject(raw.practice) ? cleanRecord(raw.practice[id]) : null;
    data.practice[id] = practice && practice.a ? practice : null;
  }
  return data;
}

/**
 * Old daily games only need their result for the stats, so drop the guess lists.
 * Keeps the last KEEP_GUESSES_DAYS days whole.
 */
export function compactData(data, today) {
  for (const id of difficultyIds) {
    for (const [day, record] of Object.entries(data.daily[id])) {
      if (Number(day) < today - KEEP_GUESSES_DAYS && (record.g || record.a)) {
        data.daily[id][day] = { s: record.s, n: record.n, h: record.h };
      }
    }
  }
  return data;
}

/**
 * Open the save file. `backend` is localStorage or anything with getItem and setItem.
 * If it is missing or throws, the game still runs and `persistent` is false.
 * `persistent` says how the last write went.
 */
export function openStore(backend) {
  let persistent = true;
  let data = emptyData();
  try {
    if (!backend) throw new Error('no storage');
    const text = backend.getItem(STORAGE_KEY);
    data = cleanData(text ? JSON.parse(text) : null);
    // Find out now whether writing works, not at the first guess.
    backend.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    try {
      // Unreadable save, but maybe storage itself is fine.
      backend.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      persistent = false;
    }
  }

  return {
    data,
    get persistent() {
      return persistent;
    },
    /** Read the save again, for when another tab has written to it. Keeps `data` the same object. */
    reload() {
      if (!persistent) return false;
      try {
        const text = backend.getItem(STORAGE_KEY);
        Object.assign(data, cleanData(text ? JSON.parse(text) : null));
        return true;
      } catch {
        return false;
      }
    },
    /** Write everything out. Tries every time, so a full disk that gets cleared starts saving again. */
    save() {
      if (!backend) return false;
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify(data));
        persistent = true;
      } catch {
        persistent = false;
      }
      return persistent;
    },
  };
}

/** localStorage, or null when the browser won't hand it over. */
export function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
