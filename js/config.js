// Everything you might want to tweak lives here. No DOM code, so tests can import it.

export const GAME_NAME = 'Daily Car Game';

// Day 1 of the daily game, as a local calendar date.
export const DAY_ONE = { year: 2026, month: 12, day: 17 };

// How many misses before each hint is offered.
export const HINT_AFTER_MISSES = {
  decade: 4,
  firstLetter: 7,
};

// Pools are nested: each difficulty also includes the tiers before it.
export const DIFFICULTIES = [
  { id: 'easy', label: 'Easy', tiers: ['easy'] },
  { id: 'medium', label: 'Medium', tiers: ['easy', 'medium'] },
  { id: 'hard', label: 'Hard', tiers: ['easy', 'medium', 'hard'] },
];

export const TIERS = ['easy', 'medium', 'hard'];

// Smallest to biggest. The Size tile is orange when a guess is one step away.
export const SIZES = ['Subcompact', 'Compact', 'Midsize', 'Full-size', 'Heavy-duty'];

// The first body type listed for a car decides which drawing shows at the end.
export const BODY_TYPES = ['Sedan', 'Coupe', 'Convertible', 'Hatchback', 'Wagon', 'SUV', 'Truck', 'Van'];

export const POWERTRAINS = ['Gas', 'Hybrid', 'Plug-in', 'Electric', 'Diesel'];

// Where the brand is from, and which continent that is.
export const CONTINENT_OF = {
  USA: 'North America',
  Japan: 'Asia',
  'South Korea': 'Asia',
  Germany: 'Europe',
  UK: 'Europe',
  Italy: 'Europe',
  Sweden: 'Europe',
  France: 'Europe',
};

// The seven tiles, in the order they show up.
export const TILES = [
  { key: 'make', label: 'Make' },
  { key: 'country', label: 'Country' },
  { key: 'body', label: 'Body' },
  { key: 'size', label: 'Size' },
  { key: 'powertrain', label: 'Powertrain' },
  { key: 'year', label: 'First year' },
  { key: 'sold', label: 'Still sold' },
];

// Nicknames people type that aren't in the data. Each one replaces a whole word.
// Search: a word people type -> the word in my data.
export const SEARCH_ALIASES = {
  chevy: 'chevrolet',
  vw: 'volkswagen',
  beemer: 'bmw',
  bimmer: 'bmw',
  caddy: 'cadillac',
  subie: 'subaru',
};

// Search: a phrase at the start of what was typed -> what I call it.
export const SEARCH_PHRASES = {
  'dodge ram': 'ram',
};

// Search: other names for a car. Keys are car ids (make and model, lowercase, dashes).
export const ALSO_KNOWN_AS = {
  'audi-allroad': ['A4 allroad', 'A6 allroad'],
  'chevrolet-corvette': ['Vette', 'Stingray'],
  'chevrolet-silverado-1500': ['Silverado'],
  'chrysler-town-country': ['Town and Country'],
  'ford-e-series': ['Econoline'],
  'ford-f-250': ['Super Duty'],
  'ford-f-350': ['Super Duty'],
  'ford-thunderbird': ['T-Bird'],
  'gmc-sierra-1500': ['Sierra'],
  'hummer-h1': ['Humvee'],
  'mazda-mx-5-miata': ['Miata'],
  'mercedes-benz-g-class': ['G-Wagon', 'G-Wagen'],
  'mercedes-benz-m-class': ['ML'],
  'mitsubishi-lancer-evolution': ['Evo', 'Lancer Evo'],
  'pontiac-firebird': ['Trans Am'],
  'porsche-911': ['Carrera'],
  'porsche-boxster': ['718', '718 Boxster'],
  'porsche-cayman': ['718', '718 Cayman'],
  'subaru-crosstrek': ['XV Crosstrek'],
  'subaru-wrx-sti': ['STI'],
  'toyota-supra': ['GR Supra'],
  'volkswagen-beetle': ['Bug', 'New Beetle'],
};

export const SHARE_MAX_ROWS = 12;

// Bump this if the saved-game format ever changes shape.
export const STORAGE_KEY = 'daily-car-game:v1';

// Full guess lists are kept for this many days. Older days keep the score only.
export const KEEP_GUESSES_DAYS = 7;
