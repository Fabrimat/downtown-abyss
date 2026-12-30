# Contributing

Thanks for helping the hole grow.

## Setup

You need Node 22.12 or newer.

```sh
npm ci
npm run dev
```

## Before opening a pull request

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium   # once
npm run e2e
```

For changes to the city, the streaming or the renderer, also run `npm run e2e:long`. It takes several minutes and plays two long runs far from the start, looking for errors, gaps in the ground and growing memory.

For anything visible, run `npm run shots` and look at the pictures in `shots/`. Compare several districts, day and night, portrait and landscape. `PROPS=lamp,tree npm run shots -- props` draws contact sheets of single objects in front of the hole, before and after a change to a model. `LIFE=bus,freight npm run shots -- life` takes a series of pictures of a bus stop, a freight train and so on. `npm run shots -- map` shows the city map on three screens, and takes `SEED`, `AT` and `MASS`.

## Guidelines

- `src/sim` stays free of drawing, DOM and wall clock time. The same seed must always give the same city: take random numbers from `src/core/rng.ts` in the city generator, never from `Math.random`.
- The hole can eat anything at any moment. Whatever waits in the simulation needs a limit or a condition that expires by itself.
- No allocations in code that runs every frame for every object.
- Whatever decides where something stands takes sine, cosine, angle and distance from `src/core/exact.ts` and not from `Math`, because browsers do not agree about the last digit. The linter knows the files. `npm run engines` compares whole cities.
- Everything you see is drawn and modelled in code. Please do not add images, models or fonts. The only asset files are the three sound packs in `src/audio/packs`, written by the scripts in `tools/sound`; do not add others or change them by hand.
- Everything the game needs is in the offline copy. Do not load anything from elsewhere, or anything the build does not know about.
- No accounts, tracking, adverts or network requests.
- Meaning must never depend on colour alone, and motion must respect the reduced motion setting.
- Texts are short, dry and polite. The Department of Subsidence is overworked, not evil. They all live in `src/lang`, never in the code: [docs/languages.md](docs/languages.md) says how, and how to add a language.
- Names, characters, sounds and layouts must be your own work, not taken from other games. Recordings may also be CC0, and nothing else: list them with author, page and licence in `tools/sound/sources.json`, and run `tools/sound/credits.py`. A recording whose licence you cannot confirm does not go in.
- Keep commits small, with a subject line that says what changes.

[docs/architecture.md](docs/architecture.md) explains how the code fits together and [docs/tuning.md](docs/tuning.md) where the numbers are.
