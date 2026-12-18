# Daily Car Game

There's a car under a cover. Guess a make and model and seven tiles tell you how close you got.
One car a day for each difficulty, plus a practice mode.

It's a static site: plain HTML, CSS and JavaScript modules. No build step, no backend, no accounts, no tracking.
It installs as an app on a phone and works offline after the first visit.

## Run it

You need Node 20 or newer. There is nothing to install.

```bash
npm start
```

Then open http://localhost:8080.

Opening `index.html` straight from the disk doesn't work. Browsers won't load the car list from a file.

To see it the way GitHub Pages serves it, from a sub-folder:

```bash
npm start -- --base /daily-car-game/
```

## Test it

```bash
npm test
```

The tests cover every tile rule, the daily pick (no repeats inside a pool, midnight, daylight saving changes),
search, hints, the share text, stats, saved games, and the data file itself.

The data check fails on duplicates, unknown values, missing fields, pools of the wrong size,
and any two possible answers that would show seven green tiles for each other.

## Add or fix a car

Edit `data/cars.csv`. One row per car.

| Column | What goes in it |
| --- | --- |
| `tier` | `easy`, `medium`, `hard`, or blank for a car that can be guessed but is never the answer |
| `make`, `model` | The answer is make and model, never a year |
| `parent` | Parent company. Same for every car of a make |
| `country` | Where the brand is from: `USA`, `Japan`, `South Korea`, `Germany`, `UK`, `Italy`, `Sweden`, `France` |
| `body` | Main body types sold in North America, split with a bar: `Sedan\|Coupe` |
| `size` | `Subcompact`, `Compact`, `Midsize`, `Full-size` or `Heavy-duty` |
| `powertrain` | Anything offered in North America since 2000, split with a bar: `Gas\|Hybrid`. A mild hybrid is `Gas` |
| `first_year` | First model year in North America under that name |
| `still_sold` | `yes` if new ones are still offered in Canada or the US, otherwise `no` |
| `note` | Anything worth remembering. Start it with `Confirm:` when a value needs checking |

Then run `npm test`.

Things worth knowing:

- Pools are nested. Easy is the `easy` rows, Medium is `easy` plus `medium`, Hard is all three.
  The test expects 100, 300 and 500. If you mean to change that, change `POOL_PLAN` in `test/data.test.js`.
- Adding a blank-tier car never changes a daily answer.
- Adding or removing a car with a tier reshuffles the order of every pool it belongs to.
  A new `hard` car only touches Hard. A new `easy` car touches all three.
- Games are saved by car id (`ford-f-150`), not by row number, so you can sort the file any way you like.
- A make has one parent and one country. If one row disagrees with the rest of its make,
  that row is the one the check drops.
- Search nicknames ("Miata", "Vette", "G-Wagon") are in `ALSO_KNOWN_AS` in `js/config.js`.
- To list the open questions: `grep "Confirm:" data/cars.csv`

### Checking the data against government lists

```bash
node tools/crosscheck.mjs
```

This downloads the US fuel economy data (fueleconomy.gov, 1984 on) and Natural Resources Canada's
fuel consumption ratings (1995 on) into `.cache/`, compares them with `data/cars.csv`,
and prints the rows that disagree. It never edits anything. Add `--all` to see the weaker notes too.

Read the output with some salt. Both lists show trims as separate models, both skip most heavy-duty trucks,
and neither can confirm a car that was first sold before the list begins. The notes at the top of the script say more.

## Put it on GitHub Pages

1. Push this repository to GitHub.
2. Open the repository's **Settings**, then **Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Pick the branch and the `/ (root)` folder, then **Save**.

A minute or two later the game is at `https://YOUR-NAME.github.io/REPO-NAME/`.

Every path in the site is relative, so it works from that sub-folder as it is.
The empty `.nojekyll` file tells Pages to serve the files untouched.

### After you change something

Players get the new files the next time they open the game with a connection.
The service worker (`sw.js`) asks the network first and only uses its saved copy when that fails or takes too long.

A page that was left open checks for a newer car list at midnight, before it puts out the new car.
New code needs a reload.

If you add, rename or remove a file the game loads, update the `FILES` list in `sw.js` and bump `VERSION` there.
`npm test` fails if the list is out of date.

## Settings

`js/config.js` has the things you might want to tweak: day one, how many misses before each hint,
the difficulties, the search nicknames, and how long old guess lists are kept.

## Where things are

| Path | What it is |
| --- | --- |
| `data/cars.csv` | The cars |
| `js/config.js` | Settings |
| `js/rules.js` | Comparing, the daily pick, search, hints, share text, stats. No page code |
| `js/game.js`, `js/storage.js` | One game in progress, and the save file. No page code |
| `js/app.js`, `js/combobox.js` | The page |
| `js/art.js` | The drawings: one cover, eight generic cars |
| `js/theme.js` | Sets light or dark before the page paints |
| `js/failsafe.js` | Says so when the rest of the game fails to load |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and installing as an app |
| `test/` | Tests, run with `node --test` |
| `tools/serve.mjs` | The local server behind `npm start` |
| `tools/crosscheck.mjs` | Compares the data with government lists |
| `tools/make-icons.mjs` | Redraws the app icons (needs Playwright) |
| `.github/workflows/test.yml` | Runs `npm test` on GitHub after every push |

## Good to know

- Because this is a static site, anyone can find the answers in the code.
- On GitHub Pages the footer links to the repository's issues page so players can report a wrong car.
  The link is worked out from the address. To drop it, remove `source-link` from `index.html` and `js/app.js`.
- The font is [Lexend](https://github.com/googlefonts/lexend), under the SIL Open Font License (`fonts/OFL.txt`).
- The car drawings are original and generic. No logos, photos or brochure images.
