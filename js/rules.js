// The rules of the game. No DOM, no storage, no network, so `node --test` can run all of it.

import {
  GAME_NAME,
  DAY_ONE,
  HINT_AFTER_MISSES,
  DIFFICULTIES,
  TIERS,
  SIZES,
  BODY_TYPES,
  POWERTRAINS,
  CONTINENT_OF,
  TILES,
  SEARCH_ALIASES,
  SEARCH_PHRASES,
  ALSO_KNOWN_AS,
  SHARE_MAX_ROWS,
} from './config.js';

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function stripAccents(text) {
  return String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

/** Lowercase letters and digits only: "CR-V" and "cr v" both become "crv". */
export function normalize(text) {
  return stripAccents(text).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function slug(text) {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A stable id made from make and model, like "ford-f-150". Saves use this. */
export function carId(make, model) {
  return `${slug(make)}-${slug(model)}`;
}

function wordsOf(text) {
  return stripAccents(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Everything search needs to know about one car, worked out once. */
function searchFields(id, make, model) {
  const normalModel = normalize(model);
  const family = normalModel.replace(/(class|series)$/, '');
  const aka = (ALSO_KNOWN_AS[id] || []).map(normalize).filter(Boolean);
  // What a trim number can hang off: "C" in C-Class, "RX" in RX, "ML" for the M-Class.
  const stems = [];
  if (family !== normalModel) stems.push(family);
  else if (/[a-z]/.test(normalModel)) stems.push(normalModel);
  for (const name of aka) if (/[a-z]/.test(name)) stems.push(name);
  return {
    make: normalize(make),
    model: normalModel,
    full: normalize(make) + normalModel,
    words: [...wordsOf(make), ...wordsOf(model)],
    modelWords: wordsOf(model),
    aka,
    stems,
    sortModel: model.toLowerCase(),
    sortMake: make.toLowerCase(),
  };
}

// ---------------------------------------------------------------------------
// Reading the data
// ---------------------------------------------------------------------------

/** A small CSV reader: handles quotes, doubled quotes, and commas inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  const src = String(text).replace(/^\uFEFF/, '');

  const endField = () => {
    row.push(field);
    field = '';
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    // Skip lines that are completely empty.
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '' && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      endRow();
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

const COLUMNS = [
  'tier',
  'make',
  'model',
  'parent',
  'country',
  'body',
  'size',
  'powertrain',
  'first_year',
  'still_sold',
  'note',
];

function splitList(cell) {
  return cell
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Turn the CSV text into car objects.
 * Returns { cars, problems }. A row with a problem is left out of `cars`,
 * so one bad line can't take the whole game down.
 */
export function parseCars(csvText, { maxYear = new Date().getFullYear() + 2 } = {}) {
  const problems = [];
  const cars = [];
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    return { cars, problems: ['The file is empty.'] };
  }

  const header = rows[0].map((name) => name.trim().toLowerCase());
  const missing = COLUMNS.filter((name) => !header.includes(name));
  if (missing.length) {
    return { cars, problems: [`Missing column(s): ${missing.join(', ')}.`] };
  }
  const at = Object.fromEntries(COLUMNS.map((name) => [name, header.indexOf(name)]));
  const seen = new Map();
  const entries = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const line = r + 1;
    const rowProblems = [];

    if (row.length !== header.length) {
      rowProblems.push(`has ${row.length} fields, expected ${header.length}`);
    }
    const get = (name) => (row[at[name]] ?? '').trim();
    for (const name of COLUMNS) {
      const raw = row[at[name]] ?? '';
      if (raw !== raw.trim()) rowProblems.push(`${name} has stray spaces`);
    }

    const tier = get('tier');
    const make = get('make');
    const model = get('model');
    const parent = get('parent');
    const country = get('country');
    const body = splitList(get('body'));
    const size = get('size');
    const powertrain = splitList(get('powertrain'));
    const yearText = get('first_year');
    const soldText = get('still_sold');

    for (const name of COLUMNS) {
      if (name === 'tier' || name === 'note') continue;
      if (get(name) === '') rowProblems.push(`${name} is missing`);
    }
    if (tier !== '' && !TIERS.includes(tier)) rowProblems.push(`unknown tier "${tier}"`);
    if (country && !(country in CONTINENT_OF)) rowProblems.push(`unknown country "${country}"`);
    if (size && !SIZES.includes(size)) rowProblems.push(`unknown size "${size}"`);
    for (const value of body) {
      if (!BODY_TYPES.includes(value)) rowProblems.push(`unknown body "${value}"`);
    }
    if (new Set(body).size !== body.length) rowProblems.push('body lists a value twice');
    for (const value of powertrain) {
      if (!POWERTRAINS.includes(value)) rowProblems.push(`unknown powertrain "${value}"`);
    }
    if (new Set(powertrain).size !== powertrain.length) {
      rowProblems.push('powertrain lists a value twice');
    }
    const firstYear = Number(yearText);
    if (yearText && !(/^\d{4}$/.test(yearText) && firstYear >= 1886 && firstYear <= maxYear)) {
      rowProblems.push(`first_year "${yearText}" is not a believable year`);
    }
    if (soldText && soldText !== 'yes' && soldText !== 'no') {
      rowProblems.push(`still_sold must be yes or no, not "${soldText}"`);
    }

    const id = carId(make, model);
    if (make && model) {
      if (seen.has(id)) {
        rowProblems.push(`is a duplicate of line ${seen.get(id)} (id ${id})`);
      } else {
        seen.set(id, line);
      }
    }

    entries.push({
      label: `Line ${line} (${row[at.make] || '?'} ${row[at.model] || '?'})`,
      line,
      rowProblems,
      car: {
        id,
        tier,
        make,
        model,
        name: `${make} ${model}`,
        parent,
        country,
        continent: CONTINENT_OF[country],
        body,
        size,
        powertrain,
        firstYear,
        stillSold: soldText === 'yes',
        note: get('note'),
        search: searchFields(id, make, model),
      },
    });
  }

  // A make has one parent and one country. Otherwise the Make tile contradicts the others.
  // Most rows win, so one mistyped row is the one that gets dropped, wherever it sits in the file.
  const tallies = new Map(); // make -> { parent: Map(value -> { count, line }), country: the same }
  for (const { car, line, rowProblems } of entries) {
    if (rowProblems.length) continue;
    if (!tallies.has(car.make)) tallies.set(car.make, { parent: new Map(), country: new Map() });
    for (const field of ['parent', 'country']) {
      const counts = tallies.get(car.make)[field];
      const known = counts.get(car[field]);
      if (known) known.count += 1;
      else counts.set(car[field], { count: 1, line });
    }
  }
  // On a tie, the value that shows up first in the file wins.
  const winner = (counts) => {
    let best = null;
    for (const [value, { count, line }] of counts) {
      if (!best || count > best.count) best = { value, count, line };
    }
    return best;
  };

  for (const { label, car, rowProblems } of entries) {
    if (rowProblems.length === 0) {
      for (const field of ['parent', 'country']) {
        const usual = winner(tallies.get(car.make)[field]);
        if (car[field] !== usual.value) {
          rowProblems.push(
            `${field} "${car[field]}" differs from the other ${car.make} rows ("${usual.value}", first on line ${usual.line})`,
          );
        }
      }
    }
    if (rowProblems.length) problems.push(`${label}: ${rowProblems.join('; ')}.`);
    else cars.push(car);
  }

  return { cars, problems };
}

/** The cars that can be the answer at a difficulty. */
export function poolFor(cars, difficultyId) {
  const difficulty = DIFFICULTIES.find((d) => d.id === difficultyId);
  if (!difficulty) return [];
  return cars.filter((car) => difficulty.tiers.includes(car.tier));
}

function setKey(list) {
  return [...list].sort().join('|');
}

function tileSignature(car) {
  return [
    car.make,
    car.country,
    setKey(car.body),
    car.size,
    setKey(car.powertrain),
    car.firstYear,
    car.stillSold,
  ].join('\u0001');
}

/**
 * Groups of cars that would show seven green tiles for each other.
 * Two possible answers like that make the game unfair, so the data test fails on them.
 */
export function findLookalikes(cars) {
  const groups = new Map();
  for (const car of cars) {
    const key = tileSignature(car);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(car);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

// ---------------------------------------------------------------------------
// Comparing a guess with the answer
// ---------------------------------------------------------------------------

const MARKS = { green: '=', orange: '~', red: '\u00d7', up: '\u2191', down: '\u2193' };

function sameSet(a, b) {
  return a.length === b.length && a.every((value) => b.includes(value));
}

function overlaps(a, b) {
  return a.some((value) => b.includes(value));
}

function setStatus(guess, answer) {
  if (sameSet(guess, answer)) return 'green';
  return overlaps(guess, answer) ? 'orange' : 'red';
}

/**
 * Compare a guess with the answer. Returns seven tiles in display order.
 * Each tile has the guessed car's value, a status (green, orange or red)
 * and a mark (=, ~, x, or an arrow) so colour is never the only signal.
 */
export function compareCars(guess, answer) {
  const tiles = [];
  const add = (key, value, status, arrow = null) => {
    const label = TILES.find((tile) => tile.key === key).label;
    tiles.push({ key, label, value, status, arrow, mark: MARKS[arrow ?? status] });
  };

  // Make: same make, else same parent company.
  add(
    'make',
    guess.make,
    guess.make === answer.make ? 'green' : guess.parent === answer.parent ? 'orange' : 'red',
  );

  // Country: where the brand is from, else same continent.
  add(
    'country',
    guess.country,
    guess.country === answer.country
      ? 'green'
      : guess.continent && guess.continent === answer.continent
        ? 'orange'
        : 'red',
  );

  add('body', guess.body.join(', '), setStatus(guess.body, answer.body));

  // Size: one step away is close.
  const steps = Math.abs(SIZES.indexOf(guess.size) - SIZES.indexOf(answer.size));
  add('size', guess.size, steps === 0 ? 'green' : steps === 1 ? 'orange' : 'red');

  add('powertrain', guess.powertrain.join(', '), setStatus(guess.powertrain, answer.powertrain));

  // First year: never orange. The arrow points at the answer.
  if (guess.firstYear === answer.firstYear) {
    add('year', String(guess.firstYear), 'green');
  } else {
    add('year', String(guess.firstYear), 'red', answer.firstYear > guess.firstYear ? 'up' : 'down');
  }

  add('sold', guess.stillSold ? 'Yes' : 'No', guess.stillSold === answer.stillSold ? 'green' : 'red');

  return {
    correct: guess.id === answer.id,
    allGreen: tiles.every((tile) => tile.status === 'green'),
    tiles,
  };
}

/** How a tile reads out loud. */
export function describeTile(tile) {
  let verdict = 'no match';
  if (tile.status === 'green') verdict = 'match';
  else if (tile.status === 'orange') verdict = 'close';
  else if (tile.arrow === 'up') verdict = 'the answer is newer';
  else if (tile.arrow === 'down') verdict = 'the answer is older';
  return `${tile.label}: ${tile.value}, ${verdict}`;
}

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86400000;

function mod(n, m) {
  return ((n % m) + m) % m;
}

/**
 * The day number for a moment in time, using the player's local calendar date.
 * Day 1 is DAY_ONE. Both dates are turned into UTC midnights before subtracting,
 * so daylight saving changes can't shift the count.
 */
export function dayNumber(date = new Date()) {
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const first = Date.UTC(DAY_ONE.year, DAY_ONE.month - 1, DAY_ONE.day);
  return Math.round((today - first) / MS_PER_DAY) + 1;
}

/** The local calendar date for a day number, as { year, month, day }. */
export function dateOfDay(day) {
  const utc = new Date(Date.UTC(DAY_ONE.year, DAY_ONE.month - 1, DAY_ONE.day + day - 1));
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

/** Milliseconds from `now` until the local date changes. Always at least 1. */
export function msUntilNextDay(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1, next.getTime() - now.getTime());
}

// ---------------------------------------------------------------------------
// The daily pick
// ---------------------------------------------------------------------------

// Never change this. It would reshuffle every pool.
const SHUFFLE_SEED = 'daily-car-game';

function hashText(text) {
  // FNV-1a, 32 bit.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(sortedIds, seedText) {
  const order = [...sortedIds];
  const random = mulberry32(hashText(seedText));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * The order a pool is played in for one pass ("cycle") through it.
 * It depends only on the ids in the pool and the difficulty name, so:
 * - the order of rows in the CSV doesn't matter,
 * - guess-only cars don't matter,
 * - one pool changing doesn't disturb another.
 * Each pass gets its own shuffle, and never starts with the car the last pass ended on.
 */
export function dailyOrder(poolIds, difficultyId, cycle = 0) {
  const ids = [...new Set(poolIds)].sort();
  const seed = (n) => `${SHUFFLE_SEED}|${difficultyId}|${n}`;
  const order = seededShuffle(ids, seed(cycle));
  if (ids.length > 2) {
    const previous = seededShuffle(ids, seed(cycle - 1));
    if (order[0] === previous[previous.length - 1]) {
      [order[0], order[1]] = [order[1], order[0]];
    }
  }
  return order;
}

/** The id of the daily car for a pool on a given day. No repeats until the pool runs out. */
export function dailyCarId(poolIds, difficultyId, day) {
  const size = new Set(poolIds).size;
  if (size === 0) return null;
  const cycle = Math.floor((day - 1) / size);
  return dailyOrder(poolIds, difficultyId, cycle)[mod(day - 1, size)];
}

/** A random practice car, steering clear of `avoid` when there's any choice. */
export function pickPracticeId(poolIds, avoid = [], random = Math.random) {
  const ids = [...new Set(poolIds)];
  if (ids.length === 0) return null;
  const blocked = new Set(avoid);
  const fresh = ids.filter((id) => !blocked.has(id));
  const from = fresh.length ? fresh : ids;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

function expandAliases(query) {
  const words = stripAccents(query)
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => SEARCH_ALIASES[word.replace(/[^a-z0-9]/g, '')] ?? word);
  let text = words.join(' ');
  for (const [phrase, replacement] of Object.entries(SEARCH_PHRASES)) {
    if (text === phrase || text.startsWith(`${phrase} `)) {
      text = replacement + text.slice(phrase.length);
    }
  }
  return text;
}

// "rx350" for the RX, "c300" for the C-Class, "328i" for the 3 Series.
function matchesTrimNumber(car, query) {
  const { stems, make } = car.search;
  const rest = query.startsWith(make) && query.length > make.length ? query.slice(make.length) : query;
  return stems.some((stem) => rest.startsWith(stem) && /^\d{2,3}[a-z]{0,2}$/.test(rest.slice(stem.length)));
}

// How well a car fits when only some of the typed words match: "civic si", "mustang gt".
function partialScore(car, tokens) {
  const { make, model, modelWords, aka } = car.search;
  let score = 0;
  let hitsModel = false;
  for (const token of tokens) {
    if (token.length < 2) continue;
    if (token === model || aka.includes(token)) {
      score += token.length + 10;
      hitsModel = true;
    } else if (modelWords.some((word) => word.startsWith(token)) || (token.length >= 3 && model.includes(token))) {
      score += token.length + (modelWords.includes(token) ? 3 : 0);
      hitsModel = true;
    } else if (make.startsWith(token)) {
      score += token.length;
    }
  }
  return hitsModel ? score : 0;
}

const PARTIAL_LIMIT = 8;

/**
 * Find cars by what the player typed. Case, spaces and punctuation don't matter.
 * Order: exact model matches, then models that start with the text, then everything else.
 * A nickname from ALSO_KNOWN_AS counts as a second model name, just behind the real one.
 * A whole make ("mazda") lists that make's cars, after any model that starts with the text.
 */
export function searchCars(cars, rawQuery) {
  const expanded = expandAliases(rawQuery);
  const query = normalize(expanded);
  if (!query) return [];
  const tokens = expanded.split(/\s+/).map(normalize).filter(Boolean);

  const found = [];
  for (const car of cars) {
    const { make, model, full, words, aka } = car.search;
    let rank = null;
    if (model === query || full === query) rank = 0;
    else if (aka.includes(query)) rank = 0.5;
    else if (model.startsWith(query)) rank = 1;
    else if (query.length >= 3 && aka.some((name) => name.startsWith(query))) rank = 1.5;
    else if (full.startsWith(query)) rank = 2;
    else if (words.some((word) => word.startsWith(query))) rank = 3;
    else if (model.includes(query) || make.includes(query) || aka.some((name) => name.includes(query))) rank = 4;
    else if (tokens.length > 1 && tokens.every((token) => model.includes(token) || make.includes(token))) rank = 5;
    if (rank !== null) found.push({ car, rank, score: 0 });
  }

  // Only when nothing else fits: trim numbers like "rx350".
  if (found.length === 0) {
    for (const car of cars) {
      if (matchesTrimNumber(car, query)) found.push({ car, rank: 6, score: 0 });
    }
  }

  // Still nothing: go by the words that do match, as long as one of them is in the model name.
  let partial = false;
  if (found.length === 0 && tokens.length > 1) {
    partial = true;
    let best = 0;
    for (const car of cars) {
      const score = partialScore(car, tokens);
      if (score > 0) found.push({ car, rank: 7, score });
      best = Math.max(best, score);
    }
    const floor = Math.max(3, best - 10);
    for (let i = found.length - 1; i >= 0; i -= 1) {
      if (found[i].score < floor) found.splice(i, 1);
    }
  }

  found.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.score !== b.score) return b.score - a.score;
    const x = a.car.search;
    const y = b.car.search;
    if (x.sortModel !== y.sortModel) return x.sortModel < y.sortModel ? -1 : 1;
    if (x.sortMake !== y.sortMake) return x.sortMake < y.sortMake ? -1 : 1;
    return 0;
  });
  const result = found.map((entry) => entry.car);
  return partial ? result.slice(0, PARTIAL_LIMIT) : result;
}

/**
 * Cars that are named exactly what the player typed, by model, full name or nickname.
 * When there's just one, pressing Enter can pick it without opening the list.
 */
export function exactMatches(cars, rawQuery) {
  const query = normalize(expandAliases(rawQuery));
  if (!query) return [];
  return cars.filter((car) => {
    const { model, full, aka } = car.search;
    return model === query || full === query || aka.includes(query);
  });
}

/**
 * True when the text is made of whole words from the car's name, in order: "mach-e" or "mache"
 * for the Mustang Mach-E, "lightning" for the F-150 Lightning. Not "corsa" for the Corsair.
 * When a search finds a single car and the text passes this, Enter can pick it without asking.
 */
export function namesWholeWords(car, rawQuery) {
  const query = normalize(expandAliases(rawQuery));
  if (!query) return false;
  const { words } = car.search;
  for (let start = 0; start < words.length; start++) {
    let run = '';
    for (let end = start; end < words.length && run.length < query.length; end++) {
      run += words[end];
      if (run === query) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Hints
// ---------------------------------------------------------------------------

export const HINT_KINDS = ['decade', 'firstLetter'];

/** Which hints are on offer after this many misses. */
export function hintsOffered(misses) {
  return HINT_KINDS.filter((kind) => misses >= HINT_AFTER_MISSES[kind]);
}

/** How many more misses until the next hint unlocks, or null when they're all out. */
export function missesUntilNextHint(misses) {
  const waits = HINT_KINDS.map((kind) => HINT_AFTER_MISSES[kind] - misses).filter((n) => n > 0);
  return waits.length ? Math.min(...waits) : null;
}

export function hintValue(kind, car) {
  if (kind === 'decade') return `${Math.floor(car.firstYear / 10) * 10}s`;
  if (kind === 'firstLetter') return car.model.trim().charAt(0).toUpperCase();
  return '';
}

// ---------------------------------------------------------------------------
// Sharing
// ---------------------------------------------------------------------------

const SQUARES = { green: '\u{1F7E9}', orange: '\u{1F7E7}', red: '\u{1F7E5}' };
const ARROWS = { up: '\u2B06\uFE0F', down: '\u2B07\uFE0F' };

/** One guess as a row of squares and arrows. */
export function shareRow(tiles) {
  return tiles.map((tile) => (tile.arrow ? ARROWS[tile.arrow] : SQUARES[tile.status])).join('');
}

const HINT_NAMES = { decade: 'decade', firstLetter: 'first letter' };

/**
 * The text behind the Copy result button. Says how it went, never which car it was.
 * `rows` are compareCars(...).tiles for each guess, oldest first.
 * `guesses` is the number of guesses, for a game whose rows are no longer kept.
 */
export function buildShareText({ mode = 'daily', day, difficultyLabel, status, rows, guesses = 0, hints = [], url = '' }) {
  const title =
    mode === 'daily'
      ? `${GAME_NAME} #${day} (${difficultyLabel})`
      : `${GAME_NAME} practice (${difficultyLabel})`;
  const total = Math.max(rows.length, guesses);
  const count = `${total} ${total === 1 ? 'guess' : 'guesses'}`;
  const outcome = status === 'won' ? `Got it in ${count}` : `Gave up after ${count}`;
  const used = HINT_KINDS.filter((kind) => hints.includes(kind)).map((kind) => HINT_NAMES[kind]);
  const hintLine = used.length ? `Hints: ${used.join(', ')}` : 'No hints';

  const lines = [title, `${outcome}. ${hintLine}.`];
  const hidden = Math.max(0, rows.length - SHARE_MAX_ROWS);
  if (hidden > 0) lines.push(`(${hidden} earlier ${hidden === 1 ? 'guess' : 'guesses'} not shown)`);
  for (const tiles of rows.slice(hidden)) lines.push(shareRow(tiles));
  if (url) lines.push(url);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

/** True for a day number written the one normal way: "12", "0", "-3". Not "012", "1e3" or "-0". */
export function isDayKey(key) {
  const day = Number(key);
  return Number.isSafeInteger(day) && String(day) === String(key);
}

/**
 * Work out the stats for one difficulty from its saved daily games.
 * `records` maps a day number to { s: 'playing' | 'won' | 'gaveup', n: guessCount }.
 * A day counts as played once it's finished, or once it's over and had a guess in it.
 * The streak is solved days in a row. A missed day or giving up ends it.
 */
export function computeStats(records, today) {
  const days = Object.keys(records || {})
    .filter((key) => isDayKey(key) && records[key] !== null && typeof records[key] === 'object')
    .map(Number)
    .filter((day) => day <= today)
    .sort((a, b) => a - b);

  let played = 0;
  let solved = 0;
  let totalGuesses = 0;
  let best = 0;
  let run = 0;
  let lastSolved = null;

  for (const day of days) {
    const record = records[day];
    const guesses = Number(record.n) || 0;
    const finished = record.s === 'won' || record.s === 'gaveup';
    if (finished || (day < today && guesses > 0)) played++;
    if (record.s === 'won') {
      solved++;
      totalGuesses += guesses;
      run = lastSolved === day - 1 ? run + 1 : 1;
      lastSolved = day;
      best = Math.max(best, run);
    }
  }

  // The streak is alive if it reaches today, or reaches yesterday and today isn't over yet.
  let streak = 0;
  if (lastSolved === today) {
    streak = run;
  } else if (lastSolved === today - 1 && records[today]?.s !== 'gaveup') {
    streak = run;
  }

  return {
    played,
    solved,
    streak,
    best,
    average: solved ? totalGuesses / solved : null,
  };
}
