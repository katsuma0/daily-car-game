// The page itself. It wires the rules to the DOM and nothing more:
// anything worth testing lives in rules.js, game.js and storage.js.

import { GAME_NAME, DIFFICULTIES, HINT_AFTER_MISSES, SIZES, STORAGE_KEY, TILES } from './config.js';
import {
  parseCars,
  poolFor,
  compareCars,
  describeTile,
  dayNumber,
  msUntilNextDay,
  dailyCarId,
  pickPracticeId,
  searchCars,
  exactMatches,
  HINT_KINDS,
  hintsOffered,
  missesUntilNextHint,
  hintValue,
  buildShareText,
  computeStats,
} from './rules.js';
import { restoreGame, toRecord, missesOf, guess, giveUp, useHint } from './game.js';
import { openStore, browserStorage, compactData } from './storage.js';
import { carArt, coverArt, stageArt, pennantsArt } from './art.js';
import { createCombobox } from './combobox.js';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

/** Build an element. Text always goes in as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : (word.endsWith('s') ? 'es' : 's')}`;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const touchFirst = () => window.matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const ui = {
  sign: $('sign'),
  stage: $('stage'),
  plate: $('plate'),
  pennants: $('pennants'),
  play: $('play'),
  modeInputs: [...document.querySelectorAll('input[name="mode"]')],
  difficultyInputs: [...document.querySelectorAll('input[name="difficulty"]')],
  entry: $('entry'),
  form: $('guess-form'),
  input: $('guess-input'),
  popup: $('guess-pop'),
  list: $('guess-list'),
  note: $('guess-note'),
  guessButton: $('guess-button'),
  message: $('message'),
  announcer: $('announcer'),
  result: $('result'),
  resultTitle: $('result-title'),
  resultText: $('result-text'),
  resultNext: $('result-next'),
  copyButton: $('copy-button'),
  againButton: $('again-button'),
  practiceButton: $('practice-button'),
  shareFallback: $('share-fallback'),
  aids: $('aids'),
  hints: $('hints'),
  count: $('count'),
  giveUp: $('give-up'),
  giveUpConfirm: $('give-up-confirm'),
  giveUpYes: $('give-up-yes'),
  giveUpNo: $('give-up-no'),
  board: $('board'),
  columns: $('columns'),
  guesses: $('guesses'),
  helpButton: $('help-button'),
  statsButton: $('stats-button'),
  themeButton: $('theme-button'),
  helpDialog: $('help-dialog'),
  statsDialog: $('stats-dialog'),
  statsBody: $('stats-body'),
  statsNote: $('stats-note'),
  storageNote: $('storage-note'),
  sourceLink: $('source-link'),
};

const store = openStore(browserStorage());
const settings = () => store.data.settings;

let cars = [];
let byId = new Map();
const pools = {}; // difficulty id -> ids of the cars that can be the answer
let today = dayNumber();
let game = null;
let combobox = null;
let midnightTimer = 0;
let countdownTimer = 0;
let announceTimer = 0;
let copiedTimer = 0;
let sceneKey = ''; // what the stage is showing, so it's only redrawn when that changes

const difficultyLabel = (id = settings().difficulty) => DIFFICULTIES.find((d) => d.id === id).label;
const answerCar = () => byId.get(game.answerId);
const isDaily = () => settings().mode === 'daily';

// ---------------------------------------------------------------------------
// Talking to the player
// ---------------------------------------------------------------------------

/** Say something to screen readers without changing what's on screen. */
function announce(text) {
  clearTimeout(announceTimer);
  ui.announcer.textContent = '';
  announceTimer = setTimeout(() => {
    ui.announcer.textContent = text;
  }, 80);
}

/** Put a line under the guess box. */
function say(text, { tone = 'plain', spoken = text } = {}) {
  ui.message.textContent = text;
  ui.message.classList.toggle('is-warning', tone === 'warning');
  if (spoken) announce(spoken);
}

function openingLine() {
  const count = game.guesses.length;
  if (count > 0) return `You're ${plural(count, 'guess')} in. Keep going.`;
  if (!isDaily()) return "Practice car. Same game, but it doesn't count toward your stats.";
  return "There's a car under there. Guess one and I'll tell you how close you got.";
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

const THEMES = ['auto', 'light', 'dark'];
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const setting = settings().theme;
  const dark = setting === 'dark' || (setting === 'auto' && darkQuery.matches);
  const root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-setting', setting);
  const label = `Theme: ${setting}`;
  ui.themeButton.setAttribute('aria-label', label);
  ui.themeButton.title = label;
  // Match the browser's own bars to the wall.
  const wall = getComputedStyle(root).getPropertyValue('--wall').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && wall) meta.setAttribute('content', wall);
}

// ---------------------------------------------------------------------------
// Starting and saving games
// ---------------------------------------------------------------------------

/** Cars a practice round shouldn't hand out: today's and tomorrow's daily answers. */
function dailySpoilers() {
  const ids = [];
  for (const { id } of DIFFICULTIES) {
    ids.push(dailyCarId(pools[id], id, today), dailyCarId(pools[id], id, today + 1));
  }
  return ids;
}

function saveGame() {
  const { mode, difficulty } = settings();
  if (mode === 'daily') store.data.daily[difficulty][today] = toRecord(game);
  else store.data.practice[difficulty] = toRecord(game);
  store.save();
}

function newPracticeGame(previousId) {
  const { difficulty } = settings();
  const avoid = [...dailySpoilers(), previousId].filter(Boolean);
  game = restoreGame(null, byId, pickPracticeId(pools[difficulty], avoid));
  saveGame();
}

/** Load the game for the current mode and difficulty, from the save if there is one. */
function loadGame() {
  const { mode, difficulty } = settings();
  if (mode === 'daily') {
    const record = store.data.daily[difficulty][today];
    game = restoreGame(record, byId, dailyCarId(pools[difficulty], difficulty, today));
  } else {
    game = restoreGame(store.data.practice[difficulty], byId, null);
    if (!game.answerId) newPracticeGame();
  }
}

/**
 * Show the game for the current mode and difficulty.
 * `freshPractice` swaps a finished practice car for a new one, for when the player has just switched to it.
 */
function startGame({ freshPractice = false } = {}) {
  loadGame();
  if (freshPractice && !isDaily() && game.status !== 'playing') newPracticeGame(game.answerId);
  combobox.clear();
  showGiveUpConfirm(false);
  ui.shareFallback.hidden = true;
  render();
  say(game.status === 'playing' ? openingLine() : '', { spoken: '' });
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function renderSwitches() {
  const { mode, difficulty } = settings();
  for (const input of ui.modeInputs) input.checked = input.value === mode;
  for (const input of ui.difficultyInputs) {
    input.checked = input.value === difficulty;
    // In daily mode, show which of today's three are done.
    const mark = document.querySelector(`[data-mark="${input.value}"]`);
    const status = mode === 'daily' ? store.data.daily[input.value][today]?.s : null;
    mark.replaceChildren();
    if (status === 'won') {
      mark.append(h('span', { 'aria-hidden': 'true' }, ' \u2713'), h('span', { class: 'sr-only' }, ', solved today'));
    } else if (status === 'gaveup') {
      mark.append(h('span', { 'aria-hidden': 'true' }, ' \u00d7'), h('span', { class: 'sr-only' }, ', gave up today'));
    }
  }
}

function renderScene({ reveal = false } = {}) {
  const label = difficultyLabel();
  ui.sign.textContent = isDaily() ? `Day ${today} \u00b7 ${label}` : `Practice \u00b7 ${label}`;

  const key = game.status === 'playing' ? 'covered' : game.answerId;
  if (key === sceneKey && !reveal) return;
  sceneKey = key;
  ui.stage.classList.remove('is-revealing');

  if (game.status === 'playing') {
    ui.stage.innerHTML = stageArt(coverArt());
    ui.stage.setAttribute('aria-label', 'A car under a silver cover');
    ui.plate.textContent = 'Mystery car';
    return;
  }

  // The car only goes into the page once the game is over.
  const car = answerCar();
  const animate = reveal && !reducedMotion();
  ui.stage.innerHTML = stageArt(carArt(car.body[0]) + (animate ? coverArt() : ''));
  ui.stage.setAttribute('aria-label', `The cover is off: the ${car.name}, drawn as a generic red ${car.body[0].toLowerCase()}`);
  ui.plate.textContent = car.name;
  if (animate) {
    // Two frames, so the browser paints the cover in place before it starts to lift.
    requestAnimationFrame(() => requestAnimationFrame(() => ui.stage.classList.add('is-revealing')));
  }
}

function renderHints() {
  ui.hints.replaceChildren();
  if (game.status !== 'playing') return;
  const misses = missesOf(game);
  const offered = hintsOffered(misses);
  const sentences = {
    decade: (value) => `It first went on sale in the ${value}.`,
    firstLetter: (value) => `The model name starts with ${value}.`,
  };
  const buttons = {
    decade: 'Hint: the decade it first sold',
    firstLetter: 'Hint: first character of the model',
  };
  for (const kind of HINT_KINDS) {
    if (game.hints.includes(kind)) {
      ui.hints.append(h('p', { class: 'hint-shown' }, sentences[kind](hintValue(kind, answerCar()))));
    } else if (offered.includes(kind)) {
      ui.hints.append(h('button', { type: 'button', class: 'button button-secondary', 'data-hint': kind }, buttons[kind]));
    }
  }
  const wait = missesUntilNextHint(misses);
  if (wait !== null && misses > 0) {
    const more = offered.length ? 'Another hint' : 'A hint';
    ui.hints.append(h('p', { class: 'hint-wait' }, `${more} unlocks after ${plural(wait, 'more miss')}.`));
  }
}

function showGiveUpConfirm(show) {
  ui.giveUp.hidden = show;
  ui.giveUpConfirm.hidden = !show;
}

function renderAids() {
  const playing = game.status === 'playing';
  ui.aids.hidden = !playing;
  if (!playing) return;
  renderHints();
  const count = game.guesses.length;
  ui.count.textContent = count === 0 ? 'No guesses yet.' : `${plural(count, 'guess')} so far.`;
}

// Where a long word may break if a tile is too narrow for it. \u00ad is a soft hyphen: invisible unless used.
const SOFT_BREAKS = {
  Convertible: 'Convert\u00adible',
  Hatchback: 'Hatch\u00adback',
  Subcompact: 'Sub\u00adcompact',
  Chevrolet: 'Chev\u00adrolet',
  Lamborghini: 'Lambor\u00adghini',
  Mitsubishi: 'Mitsu\u00adbishi',
  Oldsmobile: 'Olds\u00admobile',
  Volkswagen: 'Volks\u00adwagen',
};

function tileNode(tile, index) {
  return h(
    'li',
    { class: `tile is-${tile.status}`, style: `--i:${index}` },
    h('span', { class: 'tile-label', 'aria-hidden': 'true' }, tile.label),
    h(
      'span',
      { class: 'tile-value', 'aria-hidden': 'true' },
      tile.value.split(', ').map((value) => h('span', {}, SOFT_BREAKS[value] ?? value)),
    ),
    h('span', { class: 'tile-mark', 'aria-hidden': 'true' }, tile.mark),
    h('span', { class: 'sr-only' }, describeTile(tile)),
  );
}

function guessNode(car, answer, { number = null, isNew = false } = {}) {
  const result = compareCars(car, answer);
  const classes = ['guess'];
  if (isNew) classes.push('is-new');
  if (result.correct) classes.push('is-answer');
  return h(
    'li',
    { class: classes.join(' ') },
    h(
      'h3',
      { class: 'guess-name' },
      h('span', { class: 'guess-number' }, number === null ? 'The answer' : `#${number}`),
      ' ',
      car.name,
    ),
    h('ul', { class: 'tiles', role: 'list' }, result.tiles.map(tileNode)),
  );
}

function renderBoard({ animateNewest = false } = {}) {
  const answer = answerCar();
  const rows = [];
  // After giving up, the answer goes on top so the other rows make sense.
  if (game.status === 'gaveup') rows.push(guessNode(answer, answer));
  for (let i = game.guesses.length - 1; i >= 0; i--) {
    const isNewest = i === game.guesses.length - 1;
    rows.push(guessNode(byId.get(game.guesses[i]), answer, { number: i + 1, isNew: animateNewest && isNewest }));
  }
  ui.guesses.replaceChildren(...rows);
  ui.board.hidden = rows.length === 0;
}

function hintsSentence() {
  const used = HINT_KINDS.filter((kind) => game.hints.includes(kind));
  if (used.length === 0) return 'No hints.';
  if (used.length === HINT_KINDS.length) return 'You used both hints.';
  return used[0] === 'decade' ? 'You used the decade hint.' : 'You used the first-character hint.';
}

function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

function renderCountdown() {
  const waiting = DIFFICULTIES.filter((d) => {
    const status = store.data.daily[d.id][today]?.s;
    return d.id !== settings().difficulty && status !== 'won' && status !== 'gaveup';
  }).map((d) => d.label);
  const still = waiting.length ? ` ${waiting.join(' and ')} ${waiting.length === 1 ? 'is' : 'are'} still under cover today.` : '';
  ui.resultNext.replaceChildren(
    'Next car in ',
    h('span', { class: 'countdown' }, formatCountdown(msUntilNextDay())),
    `.${still}`,
  );
}

function renderResult() {
  clearInterval(countdownTimer);
  const over = game.status !== 'playing';
  if (over) {
    // Not every browser fires "blur" when a focused box is hidden, so tidy up by hand.
    ui.input.blur();
    document.body.classList.remove('is-typing');
  }
  ui.entry.hidden = over;
  ui.result.hidden = !over;
  if (!over) return;

  const car = answerCar();
  const count = game.guesses.length;
  if (game.status === 'won') {
    ui.resultTitle.textContent = count === 1 ? 'First guess. Show-off.' : `Got it in ${count}.`;
    ui.resultText.textContent = `It's the ${car.name}. ${hintsSentence()}`;
  } else {
    ui.resultTitle.textContent = 'Not this time.';
    const tried = count === 0 ? "You didn't guess." : `You made ${plural(count, 'guess')}.`;
    ui.resultText.textContent = `It was the ${car.name}. ${tried} ${hintsSentence()}`;
  }

  const daily = isDaily();
  ui.againButton.hidden = daily;
  ui.practiceButton.hidden = !daily;
  ui.resultNext.hidden = !daily;
  if (daily) {
    renderCountdown();
    countdownTimer = setInterval(renderCountdown, 1000);
  }
}

function render(options = {}) {
  renderSwitches();
  renderScene(options);
  renderResult();
  renderAids();
  renderBoard(options);
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

/** True if the date changed while the page was open, in which case the new car is loaded. */
function rolledOver() {
  const now = dayNumber();
  if (now === today) return false;
  today = now;
  compactData(store.data, today);
  scheduleMidnight();
  if (isDaily()) {
    startGame();
    say("It's past midnight. New car.");
    return true;
  }
  renderSwitches();
  return false;
}

function scheduleMidnight() {
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(() => {
    rolledOver();
    scheduleMidnight();
  }, msUntilNextDay() + 500);
}

function readOut(car, result, number) {
  return `Guess ${number}: ${car.name}. ${result.tiles.map(describeTile).join('. ')}.`;
}

function finish() {
  render({ reveal: true, animateNewest: game.status === 'won' });
  // The cover comes off at the top of the page. Make sure that's on screen.
  window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  ui.result.focus({ preventScroll: true });
}

function tryGuess(car) {
  if (rolledOver()) return;
  const outcome = guess(game, car.id);
  if (outcome === 'over') return;
  if (outcome === 'duplicate') {
    say(`You already tried the ${car.name}.`, { tone: 'warning' });
    return;
  }
  saveGame();

  const result = compareCars(car, answerCar());
  const number = game.guesses.length;
  if (outcome === 'won') {
    finish();
    announce(`${readOut(car, result, number)} That's the one. ${ui.resultTitle.textContent}`);
    return;
  }

  const greens = result.tiles.filter((tile) => tile.status === 'green').length;
  const line = result.allGreen
    ? "Every tile matches, but that's not it. Some cars are twins on paper."
    : `Not the ${car.name}. ${greens} of ${result.tiles.length} tiles match.`;
  render({ animateNewest: true });
  say(line, { spoken: `${readOut(car, result, number)} ${line}` });

  if (touchFirst()) {
    // Put the keyboard away so the new row can be seen.
    ui.input.blur();
    ui.guesses.firstElementChild?.scrollIntoView({ block: 'nearest' });
  } else {
    ui.input.focus();
  }
}

/** The player pressed Enter or the Guess button without picking from the list. */
function submitTyped() {
  const text = ui.input.value.trim();
  if (!text) {
    say('Type a car first.', { tone: 'warning' });
    ui.input.focus();
    return;
  }
  const matches = searchCars(cars, text);
  if (matches.length === 0) {
    say("I don't have that one, sorry. It didn't count as a guess.", { tone: 'warning' });
    ui.input.focus();
    return;
  }
  const exact = exactMatches(cars, text);
  const pick = matches.length === 1 ? matches[0] : exact.length === 1 ? exact[0] : null;
  if (pick) {
    combobox.clear();
    tryGuess(pick);
    return;
  }
  ui.input.focus();
  combobox.highlightFirst();
  say('More than one car fits that. Pick one from the list.', { tone: 'warning' });
}

function onGiveUp() {
  if (rolledOver()) return;
  if (!giveUp(game)) return;
  saveGame();
  finish();
  announce(`${ui.resultTitle.textContent} ${ui.resultText.textContent}`);
}

function onHint(kind) {
  if (rolledOver()) return;
  if (!useHint(game, kind)) return;
  saveGame();
  renderHints();
  announce([...ui.hints.querySelectorAll('.hint-shown')].map((node) => node.textContent).join(' '));
  // The button that was tapped is gone, so put the keyboard focus somewhere useful.
  if (!touchFirst()) ui.input.focus();
}

// ---------------------------------------------------------------------------
// Sharing
// ---------------------------------------------------------------------------

function shareText() {
  const answer = answerCar();
  const onTheWeb = location.protocol === 'http:' || location.protocol === 'https:';
  return buildShareText({
    mode: settings().mode,
    day: today,
    difficultyLabel: difficultyLabel(),
    status: game.status,
    rows: game.guesses.map((id) => compareCars(byId.get(id), answer).tiles),
    hints: game.hints,
    url: onTheWeb ? location.origin + location.pathname.replace(/index\.html$/, '') : '',
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page that isn't allowed to use the clipboard.
  }
  try {
    const box = h('textarea', { class: 'sr-only', readonly: true, 'aria-hidden': 'true', tabindex: '-1' });
    box.value = text;
    document.body.append(box);
    box.select();
    const copied = document.execCommand('copy');
    box.remove();
    return copied;
  } catch {
    return false;
  }
}

async function onCopy() {
  const text = shareText();
  if (await copyText(text)) {
    ui.copyButton.textContent = 'Copied';
    announce('Copied. Paste it wherever you like.');
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      ui.copyButton.textContent = 'Copy result';
    }, 2000);
    return;
  }
  // Last resort: show the text so it can be copied by hand.
  ui.shareFallback.hidden = false;
  ui.shareFallback.value = text;
  ui.shareFallback.focus();
  ui.shareFallback.select();
  announce("I couldn't reach your clipboard. The result is in the box, ready to copy.");
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

function showDialog(dialog) {
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function openStats() {
  ui.statsBody.replaceChildren(
    ...DIFFICULTIES.map((difficulty) => {
      const stats = computeStats(store.data.daily[difficulty.id], today);
      const cells = [
        stats.played,
        stats.solved,
        stats.streak,
        stats.best,
        stats.average === null ? '\u2013' : stats.average.toFixed(1),
      ];
      return h('tr', {}, h('th', { scope: 'row' }, difficulty.label), cells.map((value) => h('td', {}, String(value))));
    }),
  );
  ui.statsNote.textContent = store.persistent
    ? "Daily games only. Practice doesn't count. A missed day or giving up ends a streak."
    : "This browser won't let me save anything, so these start over when you close the page.";
  showDialog(ui.statsDialog);
}

function fillHelp() {
  $('help-sizes').textContent = SIZES.join(', ');
  $('help-hint-1').textContent = HINT_AFTER_MISSES.decade;
  $('help-hint-2').textContent = HINT_AFTER_MISSES.firstLetter;
  for (const { id } of DIFFICULTIES) $(`help-${id}`).textContent = pools[id].length;
  $('help-total').textContent = cars.length;
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function fillOption(car, node) {
  node.append(h('span', { class: 'option-make' }, car.make), ' ', h('span', { class: 'option-model' }, car.model));
  if (game && game.guesses.includes(car.id)) {
    node.classList.add('is-guessed');
    node.append(h('span', { class: 'option-note' }, ' already guessed'));
  }
}

function bind() {
  combobox = createCombobox({
    input: ui.input,
    popup: ui.popup,
    list: ui.list,
    note: ui.note,
    search: (text) => searchCars(cars, text),
    fill: fillOption,
    onCount: announce,
    onPick(car) {
      combobox.clear();
      tryGuess(car);
    },
  });

  ui.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const active = combobox.activeItem();
    if (active) {
      combobox.clear();
      tryGuess(active);
    } else {
      submitTyped();
    }
  });

  // On a phone, park the guess box at the top so the list isn't under the keyboard.
  ui.input.addEventListener('focus', () => {
    if (!touchFirst()) return;
    document.body.classList.add('is-typing');
    ui.entry.scrollIntoView({ block: 'start' });
  });
  ui.input.addEventListener('blur', () => document.body.classList.remove('is-typing'));

  const onSwitch = (key) => (event) => {
    if (!event.target.checked) return;
    settings()[key] = event.target.value;
    store.save();
    if (!rolledOver()) startGame({ freshPractice: true });
  };
  for (const input of ui.modeInputs) input.addEventListener('change', onSwitch('mode'));
  for (const input of ui.difficultyInputs) input.addEventListener('change', onSwitch('difficulty'));

  ui.hints.addEventListener('click', (event) => {
    const button = event.target.closest('[data-hint]');
    if (button) onHint(button.dataset.hint);
  });

  ui.giveUp.addEventListener('click', () => {
    showGiveUpConfirm(true);
    ui.giveUpNo.focus();
  });
  ui.giveUpNo.addEventListener('click', () => {
    showGiveUpConfirm(false);
    ui.giveUp.focus();
  });
  ui.giveUpYes.addEventListener('click', onGiveUp);

  ui.copyButton.addEventListener('click', onCopy);
  ui.againButton.addEventListener('click', () => {
    newPracticeGame(game.answerId);
    startGame();
    if (!touchFirst()) ui.input.focus();
    else ui.play.focus({ preventScroll: true });
  });
  ui.practiceButton.addEventListener('click', () => {
    settings().mode = 'practice';
    store.save();
    startGame({ freshPractice: true });
    if (!touchFirst()) ui.input.focus();
    else ui.play.focus({ preventScroll: true });
  });

  ui.helpButton.addEventListener('click', () => showDialog(ui.helpDialog));
  ui.statsButton.addEventListener('click', openStats);
  ui.themeButton.addEventListener('click', () => {
    const next = THEMES[(THEMES.indexOf(settings().theme) + 1) % THEMES.length];
    settings().theme = next;
    store.save();
    applyTheme();
    announce(`Theme: ${next}.`);
  });
  darkQuery.addEventListener('change', applyTheme);

  // A click on the dimmed area around a dialog closes it.
  for (const dialog of [ui.helpDialog, ui.statsDialog]) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  // Coming back to the tab after midnight should show the new car.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game) rolledOver();
  });
  window.addEventListener('pageshow', () => game && rolledOver());
  window.addEventListener('focus', () => game && rolledOver());

  // Another tab saved something. Use its version so the two don't overwrite each other.
  window.addEventListener('storage', (event) => {
    if (!game || (event.key !== null && event.key !== STORAGE_KEY)) return;
    if (!store.reload()) return;
    applyTheme();
    startGame();
  });

  // Keep the list of matches inside what's left of the screen when a phone keyboard is up.
  if (window.visualViewport) {
    const measure = () => document.documentElement.style.setProperty('--vvh', `${window.visualViewport.height}px`);
    window.visualViewport.addEventListener('resize', measure);
    measure();
  }
}

function drawFixtures() {
  ui.pennants.innerHTML = pennantsArt();
  ui.stage.innerHTML = stageArt(coverArt());
  ui.columns.replaceChildren(...TILES.map((tile) => h('span', {}, tile.label)));
  ui.storageNote.hidden = store.persistent;

  // On GitHub Pages the address says where the source is: user.github.io/repo -> github.com/user/repo.
  const host = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  if (host && ui.sourceLink) {
    const first = location.pathname.split('/').filter(Boolean)[0];
    const repo = first && !first.includes('.') ? first : `${host[1]}.github.io`;
    ui.sourceLink.href = `https://github.com/${host[1]}/${repo}/issues`;
    ui.sourceLink.hidden = false;
  }
}

async function loadCars() {
  const response = await fetch('data/cars.csv');
  if (!response.ok) throw new Error(`data/cars.csv answered ${response.status}`);
  // No upper limit on years here: a player with a wrong clock shouldn't lose cars.
  const { cars: list, problems } = parseCars(await response.text(), { maxYear: 9999 });
  if (problems.length) console.warn(`Problems in data/cars.csv:\n${problems.join('\n')}`);
  if (list.length === 0) throw new Error('data/cars.csv has no usable cars');
  return list;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // No offline copy, then. The game still works.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

async function boot() {
  document.title = GAME_NAME;
  applyTheme();
  drawFixtures();
  bind();
  registerServiceWorker();

  try {
    cars = await loadCars();
  } catch (error) {
    console.error(error);
    const asFile = location.protocol === 'file:';
    ui.message.replaceChildren(
      asFile
        ? "I can't read the car list when the page is opened as a file. Run it from a web server instead (npm start). "
        : "I couldn't load the car list. Check your connection. ",
      asFile ? '' : h('button', { type: 'button', class: 'button button-secondary', id: 'retry-button' }, 'Try again'),
    );
    $('retry-button')?.addEventListener('click', () => location.reload());
    return;
  }

  byId = new Map(cars.map((car) => [car.id, car]));
  for (const { id } of DIFFICULTIES) pools[id] = poolFor(cars, id).map((car) => car.id);
  fillHelp();

  compactData(store.data, today);
  ui.input.disabled = false;
  ui.guessButton.disabled = false;
  startGame();
  scheduleMidnight();
  document.documentElement.classList.add('is-ready');
}

boot();
