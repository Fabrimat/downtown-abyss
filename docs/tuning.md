# Tuning

Most of the feel of the game sits in a few numbers. Change one at a time and run the balance test afterwards:

```sh
BALANCE=1 SEEDS=1,2,3 npx vitest run tests/balance.test.ts --silent=false --reporter=verbose
```

It plays whole runs with a simple automatic player and prints size, hunger, attention and score every 90 seconds. That player always knows where the best food is, so a person will last less long. At the current settings it survives for roughly 12 to 22 minutes.

## Growth (`src/sim/rules.ts`)

| What | Formula | Effect of raising it |
| --- | --- | --- |
| Radius | `0.85 * (1 + mass / 8) ^ 0.29`, flattening past 13 m | Faster growth |
| Mass of a bite | `3 * need ^ 1.7` | Big food matters more |
| Mass for a level | `15 * (level - 1) ^ 3` | Fewer mutations |
| Speed | `6.2 + 1.15 * radius` m/s | Faster, harder to steer |

`need` is the radius an object requires. By default it comes from the footprint in `archetypes.ts`: 40% of the long side or 62% of the short side, whichever is larger. That is why a bus tips in lengthwise long before a house fits. Tall thin things have their own value.

## Hunger

| What | Formula |
| --- | --- |
| Drain per second | `1.9 + seconds / 78 + (seconds / 340) ^ 2`, 20% more at night |
| Food value | `9.5 * (need / radius) ^ 1.7`, at most 30 |
| Food value of a person | the same formula, but `need` is at least 12% of the radius |
| Closing time | 6 seconds once hunger is empty |

The drain never stops rising, so every run ends. The exponent of the food value decides how quickly small things stop being food; at 1.7 something a tenth of your size is worth almost nothing. People are the exception: they count at every size (`PERSON_RATIO`).

In a relaxed run there is no drain, a gulp is free, and a lid holds you for longer instead of costing food. Relaxed runs have their own list of records and do not unlock looks that ask for size or days. They do count for permits, except for the few that are about hunger.

The goals of the permits are in `src/permits.ts`. Steps that have been released stay as they are.

## Chains

A bite extends the chain for 2.7 seconds. The multiplier is the number of different categories in the chain. Five categories make a square meal: a bonus of 250 points per level, 20 hunger and `6 + 1.8%` extra mass. Crumbs below 9% of the radius neither start nor extend a chain, but people always do.

## The Department (`src/sim/crews.ts`)

Attention goes from 0 to 5. Every bite adds to it, vehicles, buildings and Department property most of all. It decays with time, faster at night, and settles at `seconds / 150` (at most 2.2). From 4.9 it counts as 5.

- From 1: cement mixers, up to one per point. Reload time is `4.6 - 0.35 * attention` seconds.
- From 3: a helicopter drops lids, with 1.9 seconds of warning (`src/sim/airlift.ts`).
- From 2: a patrol comes to look, two from 3.5. While it watches, attention falls at 35% of its usual speed, at 60% in a relaxed run. One that cannot get near looks on from where it stands, in a junction for 8 seconds at most (`PASS`).
- From 2, in the country: the survey crawler. From 2, on the water: the harbour tender. Both from 3 in a relaxed run.
- At 5: Operation Cork.

### On the cable

| What | Constant | Now |
| --- | --- | --- |
| A missed lid stays on its cable | `LID_REST` | 2.8 s |
| The cable holds | `CABLE`, `CABLE_BIG` | 6.5 s, 9 s for the carrier |
| Dragging it down | `tug()` | about 2.5 s of steering straight away from it, less with a gulp |
| Until the next helicopter | `REPLACEMENT` | 50 s |

A gulp just before the lid lands catches it, and one in the last 0.6 seconds before cement lands sends it back (`RETURN_TIME`). Everything scales with the radius, so this works at any size.

### Away from the roads

| What | Constant | Now |
| --- | --- | --- |
| Warning before the stakes, flight of a stake | `MARK_TIME`, `FLIGHT` in `field.ts` | 1.8 s, 0.5 s |
| The tape holds, and tears when pulled | `TAPE`, `TEAR` | 12 s, 2.6 s |
| Hunger inside the tape | `live()` in `game.ts` | 1.2 more per second |
| Sites that one crawler has stakes for | `STOCK` | 2 |
| Warning before the plug, and its swing | `AIM_TIME`, `SWING` in `tender.ts` | 1.9 s, 1.7 s |
| Half of the arc | `SWEEP` | 1.15 rad |
| Until the next one | `REST` | about 40 s, longer when it was eaten |
| What changes in a relaxed run | `CALM` in both | longer warnings, longer breaks, tape for less than half the time |

Neither of them comes for a hole smaller than 1.3 metres. `tests/threats.test.ts` checks at four sizes that whoever leaves at the warning gets away.

### Sirens (`src/sim/services.ts`)

| What | Constant | Now |
| --- | --- | --- |
| Sirens at the same time | `MOST` | 4 |
| Until they give up | `TRYING` | 45 s |
| Work at an accident, at a fire, and length of a patrol | `CARE`, `HOSING`, `PATROL` | 6 s, 7 s, 40 s |
| How long a fire burns when nobody comes | `BURNING` | 60 s |
| Buildings that always burn, and the luck of the others | `TINDER`, `LUCK` | 40% |

### Operation Cork

Six seconds of warning, then the carrier comes with a cork that is a quarter wider than the hole. A cork that misses can be bitten; three bites, one more each time it comes back (at most five), and it goes down like the helicopter. Otherwise the budget runs out after 75 seconds. Winning gives a mutation, 9% growth, points and 80 quiet seconds, holding out gives some points and 35. Afterwards the attention starts again near zero. The automatic player meets the first operation after 4 to 9 minutes and the next ones every 2 to 3 minutes.

## Life in the streets

| What | Where |
| --- | --- |
| Seats in a bus and a carriage | `ROOM` in `people.ts` |
| How many get up again, and when | `knock()` in `people.ts`: two out of three within 6 seconds, the others within a minute |
| Most people on foot at once, and how close the detailed figures begin | `crowd` and `detail` in `render/quality.ts` |
| Who is seen where, by day and by night, and what they hold | `LOCALS`, `LATE`, `CARRIES` and `cast()` in `sim/folk.ts` |
| How often people stop for something, and what they do when they see the hole | `idea()` and `gawk()` in `people.ts` |
| How often somebody trips, and how long a fall takes | `chance(dt * 0.09)` in `step()` of `people.ts`; `TRIP`, `FALL`, `RISE` in `sim/folk.ts` |
| Things that lie around at once, and which ones they are | `DROPPED` in `people.ts`, `DROPS` in `sim/folk.ts` |
| Benches, tables, queues and groups of the plan | `plan/folk.ts` |
| Steps, falls and gestures | `render/gait.ts` |
| Clothes, colours and hair | `render/wardrobe.ts`, with the shapes in `render/tailor.ts` |
| Braking of cars, and how long drivers wait before they creep | `BRAKE`, `PATIENCE` in `traffic.ts` |
| Share of freight trains | `chance(0.36)` in `trains.ts` |

`npx vitest run tests/jams.test.ts` plays long runs and fails if a car, a train or a person waits forever. `SEEDS=1,2,3 SECONDS=1200` makes it more thorough.

A new thing to hold needs its name in `HELD` and somebody who carries it in `sim/folk.ts`, a shape in `tailor.ts`, and a line in `HABITS` in `wardrobe.ts` that says how it is held. A new job needs its name in `ROLES`, a place in `LOCALS`, and clothes in `wardrobe.ts`.

Pictures of people: `npx playwright test --project=shots people.spec.ts folk.spec.ts` draws a sheet of figures and scenes from the game into `shots/`. `FOLK=street,camp` picks some of the scenes, `COST=<file>` measures frames of ordinary play.

## Life on the water

| What | Where |
| --- | --- |
| Speed, turning, depth and crew of each boat | `KINDS` in `boats.ts` |
| Which boats are met where | `HARBOUR`, `COAST`, `OPEN`, `LAKE`, `RIVER` in `boats.ts` |
| How many there are | `ROOM` in `boats.ts`, and `busy` in `survey()` |
| What floats in open water | `COAST`, `OFFSHORE`, `LAKE` in `plan/afloat.ts` |

`npx vitest run tests/boats.test.ts` sails for minutes on every kind of water. `SEEDS=1,2,3 MINUTES=20` makes it more thorough, `REPORT=1` prints the numbers.

## Mutations (`src/sim/mutations.ts`)

One table with name, text, limit and effect. A new mutation needs a line there and, if it does something new, a field in `Traits` read by `game.ts`.

## The world (`src/sim/plan`)

| What | Where |
| --- | --- |
| Distance between the places of a region, bends of main roads, how often there are rivers, sea and mountains | `macro.ts` |
| Size, width, angle and bend of the blocks of each district | `PATTERN` in `face.ts` |
| How often a place is kept free, and how large | `ROOMS`, `ROOMY` in `face.ts` |
| Colours and buildings of a district | `WALLS` and one function per district in `fill.ts` |
| What grows wild | `wild()` in `fill.ts` |
| Level land around the start, and where the hills reach full size | `CALM`, `ROLLING` in `land.ts` |
| Width of beaches and quays | `BEACH`, `QUAY`, `SLOPE` in `land.ts` |
| Steps of a mountain | `TERRACE` in `land.ts` |

A new kind of object needs a row in `archetypes.ts` and a shape with the same key in `render/geometry.ts`.

Look at the result from above before judging it. `OVERVIEW=1 npx vitest run tests/overview.test.ts` draws large maps of many seeds into `shots/`. `SEEDS=1,2,3 npx vitest run tests/plan.test.ts tests/land.test.ts tests/tile.test.ts` checks more worlds than usual.

`climb()` in `rules.ts` makes the hole slower uphill and faster downhill.

## Look (`src/render`)

- `view.ts`: `SKY` holds sun, sky and fill colours for moments of the day. The camera distance is `23 + 5 * radius` times what the player has chosen (`ZOOM` in `sim/lens.ts`, limited by `zoom` in `render/quality.ts`), and more on a mountain: see `HIGH`, `TILT` and `PULL`.
- `quality.ts`: `LEVELS`.
- `looks.ts`: colours of the abyss and the goal that unlocks them.
