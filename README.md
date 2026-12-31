# Downtown Abyss

A game by [Fabrizio La Rosa](https://larosa.work).

You are a very young hole under a very large city. Eat, grow, and stay hungry for as long as you can, because an abyss that stops eating gets filled in.

A 3D browser game made for phones. It runs in any modern browser with WebGL 2, works offline after the first visit, and has no accounts, adverts or tracking.

**Play it: https://fabrimat.github.io/downtown-abyss/**

<p>
  <img src="docs/images/old-town.jpg" width="24%" alt="A hole at a street corner in the old town, next to cafe tables, with a car waiting at the crossing" />
  <img src="docs/images/river.jpg" width="24%" alt="A whirlpool in the river, with quays on both sides" />
  <img src="docs/images/mountain.jpg" width="24%" alt="A hole on a mountain meadow between rocks and pines" />
  <img src="docs/images/map.jpg" width="24%" alt="The city map with curved streets, named districts and water" />
</p>

## How to play

- **Everything that fits goes in.** Start with soda cans, bins and benches, work up to buses, houses and towers. Long things tip in lengthwise, so a bus needs less room than it looks. Arrows mark what fits, crosses what is still too big.
- **Hunger never stops.** The ring around the hole shows how full you are. When it is empty you have six seconds to eat something. Small things stop filling you up as you grow, so keep moving to bigger neighbourhoods. Away from the streets hunger calms down, so a full hole can make it to the next town, and an arrow shows the way when there is nothing left to eat.
- **Or play without it.** The title screen offers two modes. *Bottomless* is the game as described here. In *Between Meals* there is no hunger at all, but Operation Cork can plug you for good: dodge the corks, or bite them to pieces. Each mode has best runs and totals of its own.
- **People always count.** Every person you swallow is counted, feeds you and scores, whatever your size, and so does everybody on board a bus, a car or a train.
- **Eat a varied diet.** The score multiplier is the number of *different* kinds of things in your current chain: street clutter, people, animals, greenery, vehicles, rail, buildings and Department property. Five kinds in one chain make a square meal.
- **Gulp** pulls in things from further away, and things slightly too big. It costs a little hunger.
- **Mutate.** Every level offers three changes of three different kinds to pick from: a slot for a grin, a small hole that follows you, trapdoors, an echo, acid for wet cement, sea legs. Most have a second level, and some pairs grow together into something new. Once in a run you can have the cards dealt again. The title screen keeps a collection of all you have been, and the pause screen lists what you are now.
- **Or stay as you are.** You can leave any set of cards on the table, or switch them off on the title screen for a run without mutations. A hole that goes without gets hungry a little more slowly, and there is a permit for beating Operation Cork that way.
- **Collect permits.** The Department cannot stop you, so it issues papers for what you do: 59 permits, many with several stamps, and new looks to earn with them. All progress can be taken to another device.
- **Leave whenever you like.** The run is kept on your device by itself, also when the battery runs out. *Continue* on the title screen takes you back to the same hole in the same half-eaten city.
- **Mind the Department of Subsidence.** The more you eat, the more paperwork you cause. First come cement mixers, whose wet cement slows you down, then a helicopter that tries to put a lid on you. If the lid misses, swallow it while it is still on its cable and drag the helicopter down with you. At four stamps an inspector of the ministry has the streets in front of you closed: go around, or swallow the old trestle in the middle and the barriers sink. At five stamps they start Operation Cork: bite the cork to pieces and drag its carrier down, or hold out until the budget is gone. Tap the stamps to read your case file.
- **Leaving the road does not help.** In the country a survey crawler marks a circle around you and shoots stakes into it, with tape in between: get out in time, or swallow a stake and the tape is off. On the water the harbour tender swings a bath plug on a chain. Slip out of the arc, or gulp just as the plug arrives and pull the whole boat in.
- **Hear the sirens.** Ambulances come to accidents, fire engines to burning buildings, and the police as soon as your file gets thicker. A patrol that keeps an eye on you keeps the file open. Everybody makes way for them, and you may eat any of them.
- **The world never ends** and never repeats. Every city lies differently between rivers, lakes, the sea, hills and mountains, with thirty kinds of districts and countryside, from a street full of restaurants to a wind farm, an airfield and a village where it is always Christmas, with rush hours, street parties and one gravy train. Everybody goes home at night, and you get hungrier.
- **Open the map** to see where the parks, the harbour and the towers are, and which of them suit your size. Tap a place to set a course, and an arrow shows the way until you get there. The run waits while you look.
- **The city has a life of its own.** Cars stop for people on the crossings, most of the time. Buses follow their lines from stop to stop, and trains pull in at their stations, from a halt with two platforms to a terminus with a hall; both open their doors and leave with whoever was waiting. Commuter trains, expresses, goods trains and the odd steam engine share the lines, keep to their signals and take the switches. Swallow a traffic light and that road has to manage without it, which does not always end well. Freight trains rumble through with crates and containers you can knock off and eat one by one, long before a wagon fits.
- **There is something on every corner.** Forty-two kinds of shops, restaurants and services with their own signs, windows and awnings, tables and crates on the pavement, streets that are known for one thing, and lights that go out one after the other when it gets dark.
- **So has the water.** Fishing boats, ferries and cargo ships at sea, barges on the rivers, pedal boats on the lakes. They would rather not meet you.

| | Touch | Keyboard and mouse |
| --- | --- | --- |
| Move | Drag anywhere | Arrow keys or WASD, or drag |
| Gulp | Tap, second finger, or the button | Space, or click |
| Map | Button | M |
| Pick a card | Tap it | 1, 2, 3, or arrows and Enter |
| Deal again | Button | R |
| Case file | The stamps | C |
| Pause | Button | Esc or P |
| Full screen | Button in the pause menu, where the browser has it | F |

Give a city a name in the settings to play the same streets again, or to share them with a friend.

Text size, contrast, keys, game speed and more are in the settings under *Accessibility*. All menus work with a keyboard and have names for a screen reader, but a run cannot be played without seeing: [what there is and what is missing](docs/accessibility.md).

## Install it and play offline

Open the link once and wait until the settings say *Ready to play offline*. That is a download of about 3.7 MB, most of it sound. From then on the whole game starts and plays without a connection, in the browser or installed.

- **Android:** *Install* on the title screen or in the settings, or browser menu, then *Install app* or *Add to home screen*.
- **Chrome or Edge on a computer:** *Install* in the settings, or browser menu, then *Install app* or *Add to home screen*.
- **iPhone and iPad:** open it in Safari, tap *Share*, then *Add to Home Screen*. Safari deletes the records and the run of a page that was not used for a week, but not those of a game on the home screen. The two do not share them: *Progress* in the settings takes them along.

New versions arrive by themselves and start on the title screen, never in the middle of a run. Records and settings stay on your device.

## Run it

You need [Node](https://nodejs.org) 22.12 or newer.

```sh
npm ci
npm run dev
```

To play on a phone in the same network, build it and serve it to the network, then open the address shown as "Network":

```sh
npm run build
npm run preview -- --host
```

Installing the game to the home screen and playing offline need HTTPS (or `localhost`), as browsers only allow it there.

## Build and deploy

`npm run build` writes a static site to `dist/`. All paths are relative, so it can be uploaded to any static host and any folder. There is no server part and no caching header is required: open games find new versions by themselves. If you can set headers, let the host serve `index.html`, `sw.js` and `version.json` with `no-cache`; the files in `assets/` have hashed names and can be cached forever.

Every push to `main` that passes all checks is published to GitHub Pages by [this workflow](.github/workflows/pages.yml). A newer push replaces one that is still being checked. The browser tests are left out if exactly the same files have passed them in a pull request within the last seven days, which needs a pull request that was up to date with `main`.

## Development

| Command | |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm test` | Unit tests of the city, the rules and the simulation |
| `npm run engines` | Whole cities, built in the engines of Chrome and Safari, have to be the same |
| `npm run e2e` | Smoke test in a browser: touch, keyboard, pause, map, saving, offline, updates |
| `npm run e2e:long` | Two long automatic runs far from the start |
| `npm run shots` | Pictures of many situations, written to `shots/` |

The browser tests need a build first, and `npx playwright install chromium` once. On GitHub twelve machines share them, divided by the measured times in `e2e/times.json`. When one of them takes much longer than the others, measure again: the top of `scripts/parts.ts` says how.

- [docs/architecture.md](docs/architecture.md): how it works
- [docs/tuning.md](docs/tuning.md): the numbers behind the game
- [docs/modes.md](docs/modes.md): the game modes, and how to add one
- [docs/museum.md](docs/museum.md): the museum of everything that was eaten, and how to add something
- [docs/online.md](docs/online.md): the account, which only a build with an address for it has
- [docs/tools.md](docs/tools.md): changing them while playing, with `?dev`
- [docs/accessibility.md](docs/accessibility.md): aids for seeing, hearing and moving, and what does not work yet
- [docs/languages.md](docs/languages.md): texts, and how to add a language
- [docs/cities.md](docs/cities.md): real cities, and how a map becomes one
- [docs/roadmap.md](docs/roadmap.md): what comes next
- [CONTRIBUTING.md](CONTRIBUTING.md): how to help

Built with TypeScript, [three.js](https://threejs.org) and [Vite](https://vite.dev). Every model, texture and letter is made by code in this repository. The music was written for the game and is played, like most sounds, with [recordings in the public domain](docs/sound-credits.md).

## Licence and credits

[MIT](LICENSE). What the game is made of, and under which licences, is listed in [CREDITS.md](CREDITS.md).
