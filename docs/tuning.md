# Tuning

Most of the feel of the game sits in a few numbers. To try them out while playing, open the game with `?dev`, see [tools.md](tools.md). Change one at a time and run the balance test afterwards:

```sh
BALANCE=1 SEEDS=1,2,3 npx vitest run tests/balance.test.ts --silent=false --reporter=verbose
```

It plays whole runs with a simple automatic player and prints size, hunger, attention and score every 90 seconds. That player always knows where the best food is, so a person will last less long. At the current settings it usually survives for more than 20 minutes, and the same player who stands still half of the time for 5 to 20.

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
| Wish per second | `1.9 + seconds / 115 + (seconds / 460) ^ 2 + (seconds / 900) ^ 3` |
| Ceiling | from `FAST` = 1.2 `+ seconds / 2400` where there is nothing to `FEAST` = 11 `+ seconds / 1200` in the middle of plenty |
| Drain per second | `wish / (1 + (wish / ceiling) ^ 3) ^ (1 / 3)`, 20% more at night |
| Plenty, 0 to 1 | what a straight way through the surroundings would give per second, see `src/sim/larder.ts` |
| Food value | `9.5 * (need / radius) ^ 1.7`, at most 30 |
| Food value of a person | the same formula, but `need` is at least 12% of the radius |
| Closing time | 6 seconds once hunger is empty |

The drain never stops rising, but it comes close to a ceiling, because what a street offers does not grow with the clock. From 8 m on a town gives 9 to 12 a second to somebody who eats what lies ahead and 3 to 4 to somebody who only goes straight on, whatever the size. The ceiling lies just above the first number, so in the city you have to eat well and cannot stand about.

Hunger also follows the surroundings: the more there is to eat, the hungrier the hole. Trees and stones count for half (`GREEN`): with less, a forest would be the best place to stay, and with more, nobody would get through one. Up to 12 m a town leaves more over than any other land. From 15 m on hunger wins everywhere, a little more slowly in the country, where there is little to grow on. When a quarter has been eaten up, hunger calms down within two seconds and takes its time to come back (`CALM`, `ROUSE`), and that pays for the way to the next town. Half of these ways are shorter than 130 m of open country, nine of ten shorter than 1900 m, a few longer than 4 km. While a hungry hole has little around it, an arrow and the map show the next town that has not been eaten yet; open water counts as a detour.

`tests/hunger.test.ts` keeps this in place: a full hole of 4, 8, 15 and 18 m reaches the next town with something left, whoever stands still starves, nobody lives much better in the country than in a town, or for ever, and a town is worth more points than a forest. Its probes print the numbers behind it:

```sh
CROSS=4 SEEDS=1 AT=8,15 npx vitest run tests/hunger.test.ts --silent=false -t "way to the next"
NET=3 SEEDS=1 npx vitest run tests/hunger.test.ts --silent=false -t "food less hunger"
RUN=1 npx vitest run tests/hunger.test.ts --silent=false -t "a run"
```

| Full holes that reach the next town, 19 ways in 5 plans | 4 m | 8 m | 12 m | 15 m | 18 m |
| --- | --- | --- | --- | --- | --- |
| Without a ceiling | 14 | 12 | 8 | 0 | 0 |
| Now | 16 | 19 | 18 | 18 | 17 |

The ways that still end badly are longer than 2.5 km, except for a hole of 4 m that goes out to sea.

The exponent of the food value decides how quickly small things stop being food; at 1.7 something a tenth of your size is worth almost nothing. People are the exception: they count at every size (`PERSON_RATIO`).

In the mode without hunger there is no drain, a gulp is free, and a lid holds you for longer instead of costing food. Its runs do not unlock looks that ask for size or days. They do count for permits, except for the few that are about hunger. See [modes.md](modes.md).

There the Department shovels the hole shut all the time (`rules.ts`):

| What | Constant | Now |
| --- | --- | --- |
| From nothing to level with the street, at any size, without a bite | `FILL_TIME` | 540 s |
| What a bite undoes of it, for each point of fullness it would restore | `DIG` | 2% |
| The least that a bite undoes within some seconds after the player moved or gulped | `DIG_LEAST`, `DIG_TIME` | 30%, 4 s |
| The crew comes, and goes again | `COME`, `GO` in `diggers.ts` | 6%, below 2% |
| Radius at the end | `SHUT` | 0.35 m |

The radius that is left is `r - (r - SHUT) * filled ^ 2`: hardly less at first, so that a hole that is moved now and then can still eat. Things that fall in by themselves only count with their food value, or a large hole in a busy street would never close. So does what a mutation catches on its own, unless the player has moved or gulped within those seconds. The least counts for everything that feeds, each time: once more for the people inside, and once more for a square meal, so a car with somebody in it undoes 60%.

Measured with automatic players over 900 seconds of a run, city 1 (and 2 where two numbers are given):

| Player | Radius at the start | Ends | Most of the hole that was full |
| --- | --- | --- | --- |
| does nothing at all | 0.85 m | filled after 722 and 540 s; in the first city 2 things fell in | all |
| does nothing at all | 16 m | filled after 542 s in both | all |
| a push of 1.5 s every 25 s, towards food | 0.85, 4, 16, 30 m | goes on | 19, 9, 5, 4% |
| the same push in any direction, without looking | 0.85 m | still open, having eaten 6 and 8 things | 70 and 67%, at the end |
| the same push in any direction, without looking | 16 m | goes on | 9 and 14% |
| always straight on, never steering | 0.85, 4, 16, 30 m | goes on, or Operation Cork | 3% or less |
| a quarter of the usual speed | 0.85, 4, 16, 30 m | goes on | 3% or less |

The one that pushes without looking at the smallest size is the hard case: it hardly meets anything to eat, and may be filled in when it goes on like that for longer.

A hole that takes no mutation has nothing to answer the rising drain with, so every one it could have had and went without slows its hunger a little: the drain is divided by `1 + 0.05 * without` (`STEADY` in `rules.ts`). A new level fills it up by 12 with or without a mutation. In whole runs with the automatic player this is enough for some cities to get past Operation Cork after 13 to 18 minutes, and for others not. The permit "As built" asks for exactly that; a run without hunger counts for it too.

The goals of the permits are in `src/permits.ts`. Steps that have been released stay as they are.

## Chains

A bite extends the chain for 2.7 seconds. The multiplier is the number of different categories in the chain. Five categories make a square meal: a bonus of 250 points per level, 20 hunger and `6 + 1.8%` extra mass, but no more than 6 and a tenth of a level. Crumbs below 9% of the radius neither start nor extend a chain, but people always do.

## The Department (`src/sim/crews.ts`)

Attention goes from 0 to 5. While steering or gulping, every bite adds to it, vehicles, buildings and Department property most of all. It decays with time, faster at night, and settles at `seconds / 150` (at most 2.2). These are the seconds of a clock that depends on who sees the hole, see below. From 4.9 it counts as 5.

- From 1: cement mixers, up to one per point, but no more than three (`ESCORT`) until Operation Cork is close at 4.8. Reload time is `4.6 - 0.35 * attention` seconds.
- From 3: a helicopter drops lids, with 1.9 seconds of warning (`src/sim/airlift.ts`).
- From 2: a patrol comes to look, two from 3.5. While it watches, attention falls at 35% of its usual speed. One that cannot get near looks on from where it stands, in a junction for 8 seconds at most (`PASS`).
- From 2, in the country: the survey crawler. From 2, on the water: the harbour tender.
- From 4, where there are streets: the inspection. It stays until attention falls below 2.5, so it survives the loss of one helicopter.
- At 5: Operation Cork.

### Bites that nobody sees

A bite adds only half (`UNSEEN` in `src/sim/watch.ts`) when nobody would report it. Somebody does who has the hole in sight in two looks around in a row, a quarter of a second apart (`GLANCE`): people on foot, on two wheels, on benches and at stalls, and drivers. Whoever of the Department watches or takes aim does so at once. Passengers of trams, trains and boats do not. The bite itself does not count, so whoever eats the only witness has none.

- People see the hole from 7 m away plus 2 m for each metre of its radius, and never from more than 45 m (`SIGHT`). In the middle of the night half of that is left, and 80% beside a street lamp (`DARK`, `LAMPLIT`).
- Houses, walls, parked cars and trees are in the way, when they are higher than the line from the eyes down to the closest place at the rim. Close to the rim that line is low, so there a bench or a bin is enough. Posts, parasols and stalls hide nobody.
- With "Night shift" nobody in the street notices the hole after dark, so nobody there reports it either.
- A car that everybody has got out of sees nothing, and a helicopter on its way home does not look any more.
- Buildings, trains and everything of size 3 or more are heard going down and always count in full, also while the eye is closed (`LOUD`).
- The eye on the folder shows the same list, only 0.3 to 0.9 seconds later, so that it does not blink. It is only heard for the Department.
- The clock from which the file settles somewhere (`game.known`) runs at 1.3 times while somebody sees the hole or takes aim, and at half speed while nobody does (`CLOCK` in `rules.ts`). Without it hiding is worth nothing: whoever hides eats little and is always at that lower limit. It still gets to 2.2 during active play, only later.

When the player neither steers nor gulps, this clock stops. Passing traffic still feeds the hole but cannot add attention. After four seconds without input the file thins to zero even under a balloon. An operation already in progress can continue. The last stand at headquarters still sets a minimum until it ends.

Measured with runs of ten minutes by a hand that knows nothing of the rule, each against the same city without it:

| Runs | Unseen by day, at night | Saved of what bites add | File on average | Points in millions |
| --- | --- | --- | --- | --- |
| Both modes, seeds 11 to 22 | 18%, 63% | 11% | 2.13 instead of 2.21 | 3.40 instead of 4.03 |
| With hunger, seeds 23 to 46 | 16%, 68% | 10% | 2.40 instead of 2.42 | 4.27 instead of 3.94 |

In the first twelve cities the points with hunger were clearly lower (3.20 instead of 4.35 million), so the second row was measured to check that. It does not confirm it: there they were higher in 14 of 24 cities. Compared city by city, all 36 with hunger give 6% less on average, give or take 8%, which is within chance. So whoever just plays has about the same game. Twelve cities are too few to judge the points: from city to city they differ by a factor of three and more.

### On the cable

| What | Constant | Now |
| --- | --- | --- |
| A missed lid stays on its cable | `LID_REST` | 2.8 s |
| The cable holds | `CABLE`, `CABLE_BIG` | 6.5 s, 9 s for the carrier |
| Dragging it down | `tug()` | about 2.5 s of steering straight away from it, less with a gulp |
| Until the next helicopter | `REPLACEMENT` | 50 s |

A gulp just before the lid lands catches it, and one in the last 0.6 seconds before cement lands sends it back (`RETURN_TIME`). Everything scales with the radius, so this works at any size.

### The inspection

| What | Constant in `inspection.ts` | Now |
| --- | --- | --- |
| Warning before the barriers, and their way up | `NOTICE_TIME`, `RISE` | 2 s, 0.5 s |
| A street stays closed, and gives way when pulled | `SHUT`, `TEAR` | 14 s, 2.4 s |
| Streets closed at the same time, and per visit | `BLOCKS`, `ORDERS` | 2, 4 |
| Between two of them | `PAUSE` | 8 s |
| The car tries to get there, and the longest visit once it is there | `TRYING`, `STAY` | 45 s, 55 s |
| A hole that is smaller is nothing for a ministry | `SMALL` | 1.3 m |
| Until the next visit, when the file got too thin, and after the car was eaten | `REST`, `THIN`, `SHOCK` | 50 s, 15 s, 110 s |

### Closed for inspection

From 4, also during Operation Cork: one crossing near the hole and the streets that meet there.

| What | Constant in `quiet.ts` | Now |
| --- | --- | --- |
| It stays, and the break until the next one | `LAST`, `REST` | 40 s, 60 s |
| What the file notices of a meal in there | `HUSH` | half, and no less when nobody saw it either |
| Metres beside the street that belong to it | `BESIDE` | 16 |
| Streets that are closed at most, and how long they may be | `GATES`, `SHORT`, `LONG` | 5, 22 to 130 m |

### The balloon

From 4, in the country, on the cable of a crawler that is there.

| What | Constant in `lookout.ts` | Now |
| --- | --- | --- |
| It rises, and falls after a gulp | `RISE`, `FALL` | 3 s, 0.7 s |
| In the circle until it has the hole, and out of it until it has lost it | `NOTICE`, `FORGET` | 1.8 s, 1.4 s |
| Radius of the circle | `wide()` | 4 m and 1.6 times the radius of the hole |
| Trees that hide the hole, their height, and metres from its edge | `TREES`, `TALL`, `SHADE` | 2, 4 m, 2.5 m |
| While it sees the hole | `field.ts`: `HELP`, `told`; `live()` in `game.ts` | the crawler is ready 1.5 times as fast and aims further ahead, the file does not get thinner, the eye on the folder is open, and a bite counts in full, except in a street that is closed for inspection |
| Until the next one | `REST` | 60 s |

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

Neither of them comes for a hole smaller than 1.3 metres. `tests/threats.test.ts` checks at four sizes that whoever leaves at the warning gets away.

### Sirens (`src/sim/services.ts`)

| What | Constant | Now |
| --- | --- | --- |
| Sirens at the same time | `MOST` | 4 |
| Until they give up | `TRYING` | 45 s |
| Work at an accident, at a fire, and length of a patrol | `CARE`, `HOSING`, `PATROL` | 6 s, 7 s, 40 s |
| How long a fire burns when nobody comes | `BURNING` | 60 s |
| Buildings that always burn, and the luck of the others | `TINDER`, `LUCK` | 40% |

### After a hit

Losing takes several mistakes, so one hit must not bring the next. A lid stops the hole for 1.1 seconds with hunger and 1.8 without, half a second more for a cork, and the plug for 1 and 1.4. On a level these last `force / recovery` times as long: 4 seconds for a cork without hunger on Merciless.

- Nothing that is warned of begins unless its warning stays long enough: not before the hole is free and has had a moment to react (`react` in `difficulty.ts`: 1.6, 1.4, 1.2 and 1 second). This is `shelter` in `game.ts`, and it is worked out from the stun that is left. For the circle of a cork that follows, "stays" means that it stops following.
- What is already on its way when a stun begins is called off: stakes that have not closed, the swing of the plug and, after the plug, a lid.
- While cement holds the hole back by more than a fifth or so (`CEMENTED`), and for `react` afterwards, no lid, plug, stakes or closed street is begun either (`held`). While a lid waits for that, no new cement is poured, and the budget of Operation Cork waits too.
- When the hole can move again, a ring runs out from it, with a short sound, and its eyes open.

`tests/held.test.ts` keeps this for every level, mode, operation and a range of sizes; `TELL=1` prints the times.

### Operation Cork

Six seconds of warning, then the carrier comes with a cork that is a quarter wider than the hole. A cork that misses can be bitten; three bites, one more each time it comes back (at most five), and it goes down like the helicopter. Otherwise the budget runs out after 75 seconds. Winning gives a mutation, 9% growth, points and 80 quiet seconds, holding out gives some points and 35. Afterwards the attention starts again near zero. The automatic player meets the first operation after 4 to 9 minutes and the next ones every 2 to 3 minutes.

Without hunger it can end the run (see [modes.md](modes.md)). There the circle follows the hole, ahead of it by as far as it gets until the cork lands, and stops 1.75 seconds before that, 1.5 in the second operation and 1.3 later (`SETTLED` in `airlift.ts`). Whoever goes straight on is hit, whoever turns away is not. `PLUG=idle,beginner,busy,good npx vitest run tests/plug.test.ts --silent=false` plays single operations with players of different skill, and `PLUG_RUNS=beginner` whole runs.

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
| Which place sells which food, when and in which weather, and how many have some | `MENUS`, `WHEN`, `BESIDE`, `ELSEWHERE`, `NEAR` in `sim/food.ts` |
| Benches, tables, queues and groups of the plan | `plan/folk.ts` |
| Steps, falls and gestures | `render/gait.ts` |
| Clothes, colours and hair | `render/wardrobe.ts`, with the shapes in `render/tailor.ts` |
| Who drives where and in which season, colours, top speeds, what lies on the roof or in the back | `MIXES`, `weight()` and `MAKES` in `sim/fleet.ts` |
| What is parked in drives, yards, at the beach and in front of the ferry | `PARKED` in `sim/fleet.ts` |
| Braking of cars, and how long drivers wait before they creep | `BRAKE`, `PATIENCE` in `traffic.ts` |
| How far things of the plan may be moved to a free place | `MOVES`, and the parts of trees and porches in `CROWNS` and `FRONTS`, in `plan/asunder.ts` |
| How much room people need, how far ahead they see walls, and how quickly they step apart | `BODY`, `AHEAD`, `ELBOW`, `NUDGE` in `people.ts` |
| When people who cannot get on squeeze through, go somewhere else and give up | `SQUEEZE`, `VAIN`, `TRIES` in `people.ts` |
| What people walk through, and what is narrower at the ground than its box | `OPEN`, `FEET` in `solids.ts` |
| How quickly loose things leave a wall, and those that have come to rest in one | `PUSH` in `bodies.ts`, `EASE` and `EASED` in `world.ts` |
| What comes apart in the hole, and where | `JOINTS` in `render/joints.ts` |
| What goes down piece by piece, in how many pieces, and how small it may be beside the hole | `PIECES`, `COARSE` in `slices.ts` |
| How many parts there are at once and of one thing, how large a thing has to be, and how calm it is with reduced motion | `parts` in `render/quality.ts`, `VISIBLE` and `CALM` in `render/breaking.ts` |
| When it cracks, how long the parts hang in the air and how fast they turn | `TIPS`, `HANG` and `SPIN` in `render/breaking.ts` |
| What cars push away, and what they stop for | `HINDERS`, `HEAVY` in `traffic.ts` |
| How gently vehicles change lanes, how slanted they get, and how much they lean | `COMFORT`, `SLANT`, `LEAN`, `MOST` in `steering.ts` |
| How far the front wheels turn, and how many moves somebody needs at most to turn round | `LOCK`, `MOVES` in `steering.ts` |
| What pulls what, where the hook is, and how far a caravan folds towards its car at most | `PULLED` in `towing.ts`, `FOLD` in `steering.ts` |
| Speed while turning round, distance to the hole there, and how far somebody backs up first | `SWING`, `RIM`, `BACK` in `traffic.ts` |
| How long somebody stands across the road before pushing something away, changing direction, or being given up | `NUDGE`, `ACROSS`, `JAMMED`, `LOST` in `traffic.ts` |
| How close sirens pass others, how far they go to the wrong side, and when they back up | `BY`, `OVER`, `LOCKED`, `RETREAT` in `traffic.ts` |
| How many of those who come past turn in at a parking space, a pump or a dock, how long they stay, and how long a vehicle may be | `KINDS` in `plan/stands.ts` |
| What share of the traffic may stand in yards | `PART` in `visits.ts` |
| How many lorries drive near a harbour, and how much they like a road with docks | `FREIGHT`, `DELIVERY` in `traffic.ts` |
| Room for lorries at a dock | `DOCKS`, `FRONT`, `REAR`, `BEFORE`, `BEYOND` in `plan/gates.ts` |
| How much more often they do it where it can be seen, and how much drivers like the road to such a yard | `CLOSE`, `MORE`, `LURE` in `visits.ts` |
| Where small car parks and bays for coaches are, and how many | `LOOKS`, `DEEP`, `SQUARES`, `COACHES` in `plan/carparks.ts` |
| How full car parks are at which time of the day | `SHARE` in `plan/crowds.ts` |
| How long drivers wait before a way in, and for a gap on the way out until others let them in | `PATIENT`, `ASKS`, `LETS` in `visits.ts` |
| How far from the hole nobody turns in, and when parked cars leave because of it | `WARY`, `FRIGHT` in `visits.ts` |
| Room around a car on its way into a space, how long it looks for a way, and how many places it looks at in one step | `ROOM`, `MOST`, `AT_ONCE` in `ways.ts` |
| Width of a parking space, and where the rows are | `BAY`, `ROWS` in `plan/errands.ts` |
| Speed of the machines on the fields, and in a bend | `PACE`, `BEND` in `animals.ts` |
| Rows of a machine: least distance between them, and least length | `BOW`, `WORTH` in `plan/farm.ts` |
| Share of freight trains | `chance(0.36)` in `trains.ts` |
| Kinds of trains: vehicles, speed, length, stops, and how often each comes | `MAKES`, `TRAFFIC` in `trains.ts` |
| How hard trains lean into curves | `SIDEWAYS`, `EASE` in `trains.ts` |
| Large stations: lengths, distances between tracks | `RAMP`, `LOOP`, `TERMINAL` in `plan/yards.ts` |
| What stands in front of a station | `SQUARE`, `ROWS` in `plan/forecourt.ts` |

`npx vitest run tests/jams.test.ts` plays long runs and fails if a car, a train or a person waits forever. `SEEDS=1,2,3 SECONDS=1200` makes it more thorough. `TELL=1 npx vitest run tests/steering.test.ts --silent=false` prints how much each kind of vehicle slides, and in which situation.

A new thing to hold needs its name in `HELD` and somebody who carries it in `sim/folk.ts`, a shape in `tailor.ts`, and a line in `HABITS` in `wardrobe.ts` that says how it is held. A new food also needs its name in `SNACKS`, a line in `WHEN` and in at least one menu of `sim/food.ts`, a row in `archetypes.ts` for what lies on the ground, and a name in every language; its shape may not have more triangles than the largest other thing in a hand. A new job needs its name in `ROLES`, a place in `LOCALS`, and clothes in `wardrobe.ts`.

How often each gender expression, skin tone, hair style and covering is seen is set at the top of `wardrobe.ts` (`MANES`, `COVERS`) and in `dress()`. Everybody's traits have numbers of their own: a new trait gets a new one, and nothing about who somebody is may depend on the job or the place. `tests/variety.test.ts` counts the people of a few cities and fails if a job, an activity or a place leans one way; `tests/census.ts` does the counting. A new hair piece may not have more triangles than the largest one there is, because everybody pays for that. It also needs a line in `MANE` that says what is left of it below a hat (`PIECES.under`, at most `LEFT` triangles) and which kippah lies on it. Children wear caps, sun hats and woolly hats only (`YOUNG`); every other hat and all coverings are for adults.

Old people are as frequent at every job (`ELDERS` in `sim/folk.ts`), and wheelchairs wherever they can go: `WHEELS`, `CHAIRED`, `ROUGH` and `STEEP` in the same file list the jobs, activities, places and slopes.

Pictures of people: `npx playwright test --project=shots people.spec.ts folk.spec.ts` draws a sheet of figures and scenes from the game into `shots/`. `FOLK=street,camp` picks some of the scenes, `COST=<file>` measures frames of ordinary play.

## Life on the water

| What | Where |
| --- | --- |
| Speed, turning, depth and crew of each boat | `KINDS` in `boats.ts` |
| The car ferries | `PACE`, `LEAVE`, `BOARD`, `CARS` in `ferries.ts`: how fast they sail, how long they lie at a berth, how many are aboard |
| Who comes ashore from one | `CARS`, `FEW` in `boarding.ts` |
| What floats, and how deep | `buoyancy.ts` |
| How fast a large ship sinks, how far it leans, and when a wreck is out of the way | `LEAST`, `EACH`, `BROKEN`, `LIST`, `PAUSE`, `MUD` in `founder.ts` |
| Which boats are met where | `HARBOUR`, `COAST`, `OPEN`, `LAKE`, `RIVER` in `boats.ts` |
| How many there are | `ROOM` in `boats.ts`, and `busy` in `survey()` |
| What floats in open water | `COAST`, `OFFSHORE`, `LAKE` in `plan/afloat.ts` |

`npx vitest run tests/boats.test.ts` sails for minutes on every kind of water. `SEEDS=1,2,3 MINUTES=20` makes it more thorough, `REPORT=1` prints the numbers.

## The dam

| What | Constant | Now |
| --- | --- | --- |
| Which lakes have one | `SHARE` in `plan/dam.ts` | 9 of 10 that have room for it, never two next to each other |
| Depth of the gorge, and how far the wall is from the road | `FLOOR`, `SHORT`, `LONG` in `plan/dam.ts` | 11 m, 106 to 200 m |
| Parts that may be missing before the siren | `WEAK`, `BARE` in `sim/dam.ts` | 4 of any kind, 2 buttresses |
| Siren until the wall gives way | `WARNING` | 6 s, 10 s in a relaxed run. Without a piece of the wall there is no warning |
| Until the gorge is full | `FILLING` | 40 s |
| Points and attention | `dammed()` in `game.ts` | 3000 and 600 more for each level, 0.8 |

`tests/dam.test.ts` looks at the places in many cities, `tests/breach.test.ts` brings the dam down in several ways and with holes of four sizes. `npx playwright test --project=shots dam.spec.ts` takes pictures of every step. In the developer tools there is the place "Dam" and the event "Dam gives way".

## The amusement park

| What | Where | Now |
| --- | --- | --- |
| Which regions have one | `SHARE`, `EDGE` in `plan/funfair.ts` | 9 of 10 that have room for it at the edge of a town, never two next to each other |
| Warning before the wheel comes loose | `WARNING`, `PATIENT` in `sim/funfair.ts` | 5 s, and 4 s more in a relaxed run |
| How fast it rolls, and how quickly it gets there | `FASTEST`, `PUSH`, `DRAG` in `sim/funfair.ts` | 8.5 m/s |
| How large a hole has to be to catch it | `loosewheel` in `archetypes.ts` | 6.8 m |
| Hills of the coaster, and the posts that can be taken away | `HILLS`, `POSTS` in `plan/funfair.ts` | up to 10.5 m, 4 posts |
| Points | `amused` in `game.ts` | more for each level of the hole |

`tests/funfair.test.ts` looks at the parks of many cities and takes them apart in several orders. `npx playwright test --project=shots funfair.spec.ts` takes pictures. In the developer tools there is the place "Amusement park" and the event "Big wheel comes loose".

## Large events

| What | Where | Now |
| --- | --- | --- |
| When the first one comes, and how long it is calm between two | `FIRST`, `CALM` in `sim/occasions.ts` | after 4 to 5.5 minutes, then 5 to 7 minutes |
| What has to be over before one begins | the call of `occasions.update` in `game.ts` | lids, plugs, surveys, Operation Cork, a dam, a wheel or a rocket on the move, a countdown, a shopping centre that gives way, cards on the table, an empty hole. Operation Cork waits until an event is over |
| Meteor: warning | `WARNING`, `PATIENT` in `sim/meteor.ts` | 12 s, and 6 s more in a relaxed run |
| Meteor: how large | `SHARE`, `LARGEST` in `sim/meteor.ts` | 0.66 of the hole, less where there is no room, at most 26 m across |
| Meteor: what it breaks and throws | `BREAKS`, `THROWS`, `MOST` in `sim/meteor.ts` | within 1.5 and 5 times its radius, at most 14 things |
| Points for being right below it | `fallen` in `game.ts` | more for each level of the hole |
| Golden train: how often it is the next one | `GOLDEN` in `sim/occasions.ts` | 4 times out of 10, as long as it has not been there in this run |
| Golden train: how long it counts, and for which hole | `TIME`, `PATIENT`, `SMALLEST` in `sim/goldrun.ts` | 60 s, and 25 s more in a relaxed run; from the radius that swallows a wagon, 4.8 m |
| Golden train: its speed | `golden` in `MAKES` in `sim/trains.ts` | 12 m a second |
| Points for all five wagons | `golden` in `game.ts` | more for each level of the hole |
| Thunderstorm: how often it comes instead of the meteor | `THUNDER` in `sim/occasions.ts` | every other time, never in the cold season |
| Thunderstorm: how long | `GATHER`, `PATIENT`, `RAGE`, `CLEAR` in `sim/storm.ts` | 14 s until the first bolt, 6 s more in a relaxed run, then 50 s of lightning |
| Thunderstorm: its rain | `pourOf`, `PLAIN`, `FEW` in `render/shower.ts` | from 5 s after the first sign until 5 s after the lightning, in every light; fewer drops with reduced motion or with showers switched off |
| Thunderstorm: how often lightning strikes, and how long the mark is there before | `EVERY`, `MARKED` in `sim/storm.ts` | every 4 to 6.5 s; 2 s, in a relaxed run 3.4 s |
| Thunderstorm: what it looks for | `TALL`, `WIRED`, `HEAVY`, `ELECTRIC` in `sim/storm.ts` | things of 3 m and more in the picture, four times as often what carries current, or else the open ground there |
| Thunderstorm: for a hole below the mark | `thunder` in `game.ts` | full, and points for each level |

`tests/meteor.test.ts` lets it fall beside and into holes of every size, `tests/goldrun.test.ts` sends the golden train, `tests/storm.test.ts` lets lightning strike. In the developer tools there are the events "Something falls from the sky", "The golden train" and "Thunderstorm".

## The launch site

| What | Where | Now |
| --- | --- | --- |
| Which regions have one | `SHARE` in `plan/launch.ts` | 0.45 of those that have room for it in the open country, 0.95 on a coast, never two next to each other |
| Countdown | `COUNT`, `PATIENT` in `sim/launch.ts` | 15 s, and 6 s more in a relaxed run |
| So close the rocket falls over | `CLOSE` in `sim/launch.ts` | 16 m from the edge of the hole |
| How far the engines blow the hole | `KICK`, `FLIGHT`, `DRAG` in `sim/launch.ts` | 40 m/s for 1.7 s, slower and slower |
| How far the fallen rocket slides | `SLIDE` in `plan/launch.ts` | 21 m |
| What comes back, and when | `PIECES`, `RETURN` in `sim/launch.ts` | 3 pieces, sized so that the hole can take them |
| Points | `launched` in `game.ts` | more for each level of the hole |

`tests/launch.test.ts` looks at the sites of several cities and ends the countdown in every way. `npx playwright test --project=shots launch.spec.ts` takes pictures. In the developer tools there is the place "Launch site" and the event "Countdown".

## The large shopping centre

| What | Where | Now |
| --- | --- | --- |
| Which regions have one | `SHARE` in `plan/mall.ts` | 0.8 of those that have room for it near houses, at a road wide enough to turn in, never two next to each other |
| The car park | `SPACES`, `ISLANDS` in `plan/mallyard.ts` | 44 spaces in two rows, and a strip of trees beside the road. When the alarm rings everybody drives away, and nobody else turns in |
| From the alarm to the water, and how long it runs | `PIPES`, `SPRAY` in `sim/mall.ts` | 3 s, 24 s |
| What slides, and how often | `SLIP`, `RANGE` in `sim/mall.ts`, `SLIDING` in `game.ts` | one thing every 0.35 s, up to 26 m from the edge of the hole |
| The sale | `SALE`, `DOUBLE` in `sim/mall.ts` | 30 s in which everything counts double. Only points, not growth |
| When the rest gives way | `ENOUGH`, `WARNING`, `PATIENT` in `sim/mall.ts` | after 8 of 11 shops, 4 s of warning, 4 s more in a relaxed run |
| Points | `shopped` in `game.ts` | more for each level of the hole |

`tests/mall.test.ts` looks at the centres of several cities and takes them apart in several orders. `npx playwright test --project=shots mall.spec.ts` takes pictures. In the developer tools there is the place "Large shopping centre" and the event "Shopping centre gives way".

## The stadium

| What | Where | Now |
| --- | --- | --- |
| Which regions have one | `SHARE` in `plan/stadium.ts` | 0.4 of those that have room for it, never two next to each other, not even at a corner. Some cities have none |
| What is played | `sportOf` in `plan/stadium.ts` | One of the seven in `SPORTS`, by the seed of the city, each as often as the others |
| Balls until the match is over | `BALLS` in `sim/stadium.ts` | 3 |
| Players that are needed to go on | `least` in `sim/sports` | 5 of 12 in football, 5 of 10 in ice hockey, 7 of 16 in baseball, 4 of 9 in athletics, 8 of 14 in American football, 5 of 10 in basketball, 2 of 4 in tennis |
| How often a keeper holds a shot | `saved` in `sim/sports/football.ts` and `hockey.ts` | 0.7 and 0.58 |
| Pitches missed, and hit over the fence | `MISSED`, `FAR` in `sim/sports/baseball.ts` | 0.3 and 0.17 |
| Runs, catches and tackles in American football | `RUSH`, `CATCH`, `TACKLE` in `sim/sports/gridiron.ts` | 0.42, 0.86 and 0.4 |
| How often a throw goes in | `SURE` in `sim/sports/basketball.ts` | 0.72 from below the ring, 0.36 from 7.6 m |
| How often a tennis ball goes out, and into the net | `OUT`, `NETTED` in `sim/sports/tennis.ts` | 0.1 and 0.07 |
| When a hole is too large to play around | `WIDE`, `PATIENCE` in `sim/stadium.ts` | 7 m, and 20 s on the pitch. The match is abandoned then |
| How long everybody needs to leave | `ORDER`, `PANIC` in `sim/stadium.ts` | 55 s, and 20 s when a part of the stands went down |
| How long the streets around are full after that | `AFTER` in `sim/stadium.ts` | 40 s, with half as many cars again |
| People in a sector, for the hole | `SEATS` in `plan/stadiumyard.ts` | 40, fewer once they have started to leave |
| People in a sector, to look at | `CROWD` in `render/rides.ts` | 7 rows of 16, a part of the model |
| Points and attention | `played` in `game.ts` | more for each level of the hole, 0.6 for the last ball or a part of the stands |

`tests/stadium.test.ts` looks at the stadiums of several cities and takes them apart in different orders, with holes of several sizes, and `tests/sports.test.ts` does the same with the other sports. `npx playwright test --project=shots stadium.spec.ts` takes pictures, `SEED` picks the city and with it the sport. In the developer tools there is the place "Stadium" and the event "Stands in panic".

## The zoo

| What | Where | Now |
| --- | --- | --- |
| Which regions have one | `SHARE` in `plan/zoo.ts` | 0.04 of those that have room for it, never two next to each other, not even at a corner. A city has none, one or two |
| The wall around it | `WALL`, `EDGE`, `REAR` in `plan/zoo.ts` | pieces of about 4 m, 2.95 m high with the coping. Two gates: the one with the booths, and one for the keepers with a drive from the car park |
| Who lives there | `PENS` in `plan/zoo.ts` | 7 enclosures: elephants, penguins, flamingos, giraffes, lions, kangaroos, zebras |
| How fast they run, and how high they jump | `GAIT` in `sim/zoo.ts` | 1.8 m/s for a penguin to 7.2 m/s for a zebra |
| How long they are in a hurry, and how fast they walk after that | `HURRY`, `STROLL` in `sim/zoo.ts` | 28 s, then 0.42 of it |
| From whom people run | `FEARED` in `sim/zoo.ts` | lions and elephants. At the others they only stare |
| Keepers | `KEEPERS`, `KEEPER`, `LOST` in `sim/zoo.ts` | 10 in all. 2 come for each enclosure, or 1 when there would be none left for the others. 4.7 m/s, until nobody is within 60 m |
| Birds in the glass house | `FLOCK` in `sim/zoo.ts` | 14 |

`tests/zoo.test.ts` looks at the zoos of several cities, opens every enclosure and crosses the place with holes of several sizes. `npx playwright test --project=shots zoo.spec.ts` takes pictures. In the developer tools there is the place "Zoo" and the event "A gap in a fence of the zoo".

## What a small town is proud of

| What | Where | Now |
| --- | --- | --- |
| How many there are | `MOST`, `TILE`, `BEGIN`, `FAR` in `plan/oddities.ts` | up to three in four by four regions, all different, and the first such tile lies around the beginning. Only there they are the largest in the world |
| Where | `GROUND`, `DENSE`, `EDGE`, `STROLL` in `plan/oddities.ts` | wool at the edge of a town, up to 260 m from its houses, the clock at a main road, the dominoes in a village or the old town, the others in villages, suburbs and beside them |
| When the ball rolls, and how fast | `SHY`, `FASTEST`, `LEISURE`, `PUSH`, `CRAWL`, `DRAG`, `TRACKS` in `sim/oddities.ts` | 5 m from the edge of the hole, 10 m/s at most, 7.5 in a relaxed run, and 2 even through a traffic jam. It stops 14 m before a level crossing |
| The thread | `THREAD`, `CORE`, `ENOUGH`, `LONG` in `sim/oddities.ts` | 160 m in pieces of 3.9 m. The ball ends with 0.15 of its size, and nine of ten pieces are all of it |
| How often the bird calls | `CALLS`, `NERVOUS`, `LATEST` in `sim/oddities.ts` | every 26 s, every 0.42 s with the edge of the hole within 12 m of its middle, up to 25 o'clock |
| The row | `STONES`, `LOW`, `GROWS`, `APART` in `plan/oddities.ts` | 22 stones from 0.9 to 8 m |
| How they fall | `WEIGHT`, `MEET`, `LEAN` in `sim/oddities.ts` | the larger the slower |
| The pancake | `EDGY`, `AIR`, `HIGH`, `TURNS`, `TARGETS` in `sim/curios.ts` | up when the edge of the hole is 0.7 m from the pan, 2.4 s in the air, 9 m high, over twice, and down on a parked car if there is one |
| The gnomes | `SEES`, `HOP`, `STEP`, `LAZY`, `NEXT` in `sim/curios.ts` | they look at a hole within 30 m of the tall one, one after the other, 63 degrees at most with each hop |
| The house on its roof | `NUDGE`, `ROLL`, `INSIDE` in `sim/curios.ts` | turns over when the edge of the hole is 0.8 m from its wall, in 2.2 s, and 4 people run out |
| The smallest museum | `ALERT`, `GUESTS`, `EACH` in `sim/curios.ts` | the alarm at 6 m, then up to 24 people, one every 0.24 s |
| Points | `marvelled` in `game.ts` | more for each level of the hole, most for the whole thread and the whole row |

`tests/oddities.test.ts` looks at all of them in several cities and lets each have its moment. In the developer tools there are the places "Ball of wool", "Cuckoo clock", "Row of dominoes" and the four others, and an event for each that has one, such as "Ball of wool rolls away" and "Dominoes fall". `SCENE=pan,topsy-turns npx playwright test --project=shots oddities.spec.ts` takes pictures of some of them.

## Closing the Department

| What | Where | Now |
| --- | --- | --- |
| How large the hole has to be | `need` of `motorhall`, `helihangar`, `corkworks`, `hqarchive`, `hqwing`, `hqtower` in `sim/archetypes.ts` | about 6 m for a branch office, 8.5 to 13 m for the headquarters |
| How far from the start | `CRADLE` in `plan/offices.ts` | nothing within 110 m |
| Without the motor pool | `few` in `sim/crews.ts` and `sim/services.ts` | half as many mixers, twice as long between two of them, one police car at a time |
| Without the heliport | `LATE_REPLACEMENT` in `sim/airlift.ts` | 110 s until another helicopter, and it only comes one stamp later |
| Without the foundry | `SCARCE_BUDGET`, `SCARCE_NEED` in `sim/airlift.ts` | an Operation Cork lasts 40 s, and its cork is through after 2 bites. For one that is under way this counts at once, with one more bite to go at least |
| The last stand | `STAND`, `MILD`, `FURY` in `sim/department.ts` | 60 s after every building of the headquarters, 35 s in a relaxed run. Attention does not fall below 5, below 4 without the foundry, below 3 in a relaxed run |

`tests/offices.test.ts` looks at the places in several cities, `tests/department.test.ts` takes them down in several orders. `npx playwright test --project=shots offices.spec.ts` takes pictures. In the developer tools there are the places "Headquarters of the Department" and "Branch office of the Department" and the event "The Department loses a building".

## Finding the rare places (`src/sim/plan/finds.ts`)

| What | Where | Now |
| --- | --- | --- |
| From how far the map has a question mark | `RUMOUR` | 400 m |
| Between which distances a road has a brown sign | `SIGNED` | 70 to 480 m from the middle of the road to the place, if the road borders on the region of the place or lies in it |
| How many roads have one | `SHARE` | 0.6 of the main roads, 0.14 of the others. In six cities that made 3 to 29 signs around a place, mostly about 10 |

`tests/finds.test.ts` follows the arrows. `npx playwright test --project=shots finds.spec.ts` takes pictures of the page, a sign and the map.



## Visitors from far away

| What | Where | Now |
| --- | --- | --- |
| In how many runs somebody is on the way, and when they arrive | `CHANCE`, `ARRIVAL` in `sim/ufo.ts` | 30 %, between minute 4 and minute 12. Runs that end before see nobody |
| What has to be over before they come | the call of `ufo.update` in `game.ts` | a lid on its way, the big operation, a tape around the hole, a plug, a truce, a dam, a wheel or a rocket on the move, a shopping centre that is about to fall, the last stand of the Department, a meteor, a storm or the golden train, an empty hole. After `WAITS`, 90 s, they give up |
| How long each part takes | `COME`, `LIFT`, `SHIFT`, `DOWN`, `STAY`, `BOARD` in `sim/ufo.ts` | 9, 8, 3, 3, 18 and up to 12 s. A relaxed run has `PATIENT`, 12 s, more to look at them |
| How large the craft is | `SHARE`, `LARGEST`, `SMALLER` in `sim/ufo.ts` | 0.75 of what the hole can swallow, 7 to 24 m across. The crew grows along. Without room for one of that size it is one of 70 or 50 % |
| When the hole can eat it | `LOW` in `sim/ufo.ts` | on the ground and just above it |
| What the beam lifts, and what the crew measures | `LIFTS`, `MEASURED` in `sim/ufo.ts` | animals and street furniture that stand alone |

They come at most once in a run, no permit asks for them, and the museum does not count them. `tests/ufo.test.ts` counts over many runs how often they come and goes through a whole visit. In the developer tools there is the event "Visitors from far away". `?debug&ufo` in the address sends them right after the start.

## The events of the year

Three events come by themselves, by the date of the device, in every city and for everybody. They are free, they are back every year, and nobody has to do anything for them. One slip tells about an event when a run begins in it for the first time in a year.

| What | Where | Now |
| --- | --- | --- |
| When they are | `FEAST_DAYS` in `sim/calendar.ts` | visits from space 1 to 30 April, launches 1 to 31 July, the Long Night 24 October to 2 November |
| What stands in parks and gardens | `FEAST_ONLY` in `sim/calendar.ts` | a wok aerial and a signpost to the stars, a cardboard rocket and a stargazing spot, a paper moon and a broom sharing stand |
| In how many chunks there is something | `SHARE` in `sim/feasts.ts` | 85 % in a park, 30 to 45 % in other places with trees |
| How often somebody drops in in April | `FIRST`, `AGAIN` in `sim/ufo.ts` | after 40 s, then 75 to 130 s after the last visit |
| What crosses the sky in April and July | `EVERY`, `TAKES` in `render/flyby.ts` | a small craft every 46 s, a light rocket every 58 s. Near a launch site it starts there |
| What the sky of the Long Night shows | `LONG` in `sim/game.ts` | dusk at the start, dark for two thirds of the day, a violet sky and small lights |

An event is something to see, and nothing else may notice it. What it brings has `keepsake`: it is worth no points, feeds nobody, is not in the chain, raises no attention, and whoever came with it reports nothing. Only the museum writes it down, where it is not counted for completeness. It comes after everything else in a chunk, so the numbers of all other things stay the same, and `WORLD` as well. The guests of April wait for every other large event and leave when one begins, and the usual visit has the same dice as in any other month. Hunger, attention, traffic and permits go by the usual clock in the Long Night: only light and sound follow `skyPhase` and `skyNight`.

`tests/feasts.test.ts` compares runs with and without an event. In the developer tools, "Date" begins the same city again on another day, and `?debug&date=10-31` does so from the address. `npx playwright test --project=shots feasts.spec.ts` takes pictures.

## Mutations (`src/sim/mutations.ts`)

The table in that file is the source of every number below. Each level of a mutation has one number, its dose, and the card shows exactly that number. What it does is in `organs.ts`, how it looks on the rim in `render/charms.ts`, its icon in `ui/mutations.ts` and its sound in `audio/changes.ts`. The compiler complains if one of them is missing.

### How cards are dealt

- Three cards of three different kinds. Common ones come up three times as often as rare ones, upgrades 1.6 times as often as something new, and the missing half of a pair 1.8 times as often.
- Nothing is dealt that would do nothing here and now. `fits` gets a `Situation`: size, time of day, whether the Department is about, how many things of each kind stand around or float, and how much of the land around is water or steep. A mode without hunger never sees a card about it.
- When both halves of a pair are worn, what they evolve into is always one of the three cards, as long as it would do something here. The halves keep working.
- When there is nothing left to grow, the gaps are filled with a treat that works at once: Second dessert, Expense claim or Second opinion.
- One new deal per run. The cards that were refused do not come back in it.

### The list

Two numbers are the first and the second level. "Early" is a hole up to 3 m, "late" from about 8 m.

| Name | Kind | Rarity | Effect | Drawback | On the hole | Most useful | Evolves with |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Restless ground | Movement | Common | Gulp also throws you forward by 80 / 140% of your width | Gulps no longer hold still | Boots all the way round, dust behind the jump | Everywhere, against mixers and lids | High octane |
| Black ice | Movement | Common | 20 / 35% faster | Slow to turn and to stop | A rim of ice | Wide streets, late | |
| Long run-up | Movement | Common | Up to 35 / 55% faster on a straight line | A sharp turn ends it | A rear wing, streaks at full speed | Avenues, crossing districts | |
| Sea legs | Movement | Common | 40 / 70% faster on water, and boats do not get out of your way | Nothing on land | A rubber duck | Sea, lakes and wide rivers | Seafood platter |
| Loose jaw | Shape | Common | Stand still: things 15 / 25 / 35% too big fit | You have to stop | Teeth that grow while the jaw drops | One step below the next size of building | Wide grin |
| Wide grin | Shape | Unusual | A slot 2 / 2.6 times your width takes small things | | The slot itself, across your path | Crowded pavements, rows of parked cars | Loose jaw |
| Pothole pup | Shape | Rare | One / two small holes follow you and eat | | The small holes themselves | Everywhere | Slippery rim |
| Loose seam | Shape | Unusual | The street stays open behind you for 3 / 5 seconds | | The open trail behind you | Circling, being followed | Trapdoor |
| Slippery rim | Shape | Common | Up to 3 / 6 small things a second slide in | | Drops of water | Early, parks and terraces | Pothole pup |
| Second stomach | Shape | Common | Food eaten while full is kept, up to 20 / 35 / 50 | Not without hunger | A bag with a handle | Late, long ways between meals | |
| Deep breath | Gulp | Common | One / two gulps in reserve | | A pair of lungs, dots on the button | Dodging, chasing | |
| Long throat | Gulp | Unusual | Gulp reaches 1.8 / 2.3 times as far ahead | Half as far to the sides | A funnel that points ahead and swells | Avenues, trains, crowds that run | Echo |
| Echo | Gulp | Unusual | Every gulp comes back once / twice for free | | A gong, rings that repeat | Dense streets | Long throat |
| Trapdoor | Gulp | Unusual | Gulp leaves a trapdoor, 70 / 100% of your size, open after two seconds | Late by design | A hatch, a mark on the street, then an opening | Traffic, places you circle | Loose seam |
| Second helping | Gulp | Rare | A gulp that lands something over half your size recharges at once, once / twice in a row | | Knife and fork | One size above the crowd | |
| People person | Appetite | Unusual | People walk up to you / and count double | More people in every chain, no more variety | A moustache | Squares, stations, by day | Long lunch |
| Season ticket | Appetite | Unusual | Trains crawl past you, rails count 2 / 3 times | | A conductor's cap | Near a line or a station | |
| Carbon offset | Appetite | Common | Every 60 / 40 plants take a stamp off your file | Plants feed little | A potted plant | Parks and suburbs | |
| High octane | Appetite | Common | Every vehicle makes you a third faster for 2.5 / 4.5 seconds | | Two exhaust pipes | Roads, car parks, harbour | Restless ground |
| Undermining | Appetite | Unusual | Wait 3 / 1.8 seconds under a building up to 40% too big and it falls in | You have to wait | A pickaxe, a ring on the ground that fills up | Any size with buildings around | Rumbling tummy |
| Crumb lover | Appetite | Common | Street clutter feeds you and keeps chains going as if it were 10 / 13% of your size | No extra growth or points | A broom | Late, when clutter is no longer food | |
| Seafood platter | Appetite | Unusual | What floats or swims counts 2 / 3 times | Nothing on land | A fish on a plate | Harbours, coast, lakes | Sea legs |
| Acid lining | Department | Common | Wet cement fizzes away and makes you a third faster for 1.5 / 3 seconds | | A flask of something green | From one stamp | Bad breath |
| Rubber lip | Department | Unusual | A lid or cork bounces off, every 45 / 25 seconds | | A thick rubber ring | From three stamps | Sticky tongue |
| Bad breath | Department | Common | Gulp sends the nearest / three nearest mixers home | They were food as well | Garlic | From one stamp | Acid lining |
| Sticky tongue | Department | Rare | Gulp while the helicopter takes aim and you catch its cable | Waste your gulp and it is gone | A tongue | From three stamps | Rubber lip |
| Lost paperwork | Department | Common | A square meal takes a stamp off your file, every 60 / 35 seconds | | A pile of forms | Mixed districts | |
| Offshore account | Department | Unusual | On water your file loses a stamp every 18 / 10 seconds | You have to stay out there | A small island with a briefcase | Coast and lakes, from one stamp | |
| Long lunch | Chain | Common | A chain that runs out loses one kind every 1.5 / 2.5 seconds | | An alarm clock | Thin suburbs, long ways | People person |
| Dish of the day | Chain | Unusual | One kind of thing counts 2 / 2.5 times and changes every 25 seconds | You have to go where it is | A silver dome, and the dish next to the stamps | Mixed districts | Sudden craving |
| Grand finale | Chain | Unusual | When a chain of 4 / 3 kinds or more ends, what stands around falls in | | Three rockets | Dense districts | |
| Hot metabolism | Risk | Unusual | You grow 25 / 45% more | Hungry a tenth faster, not without hunger | Flames | Early | |
| Gluttony | Risk | Unusual | Gulp reaches 60 / 110% further | Costs 6 fullness instead of 3, not without hunger | A burger | Rich districts | |
| Wanted | Risk | Common | 60 / 120% more points | The Department notices you twice as fast | A poster | With something from the Department kind | |
| Lean and mean | Risk | Unusual | Below 30 / 45 fullness a quarter faster, everything counts double | You live on the edge, not without hunger | A bone | Late, when hunger bites | |
| Night shift | Time and place | Common | After dark no person or animal runs and everything counts 30 / 60% more | Nothing by day | An owl | Dealt from the late afternoon on | |
| Sightseer | Time and place | Common | Arriving in another district makes you 2 / 3% bigger, every 40 seconds | You have to travel | A camera | Where districts meet | |
| Landslide | Time and place | Common | On a slope, gulp also brings down up to 6 / 12 things from above you | Nothing on flat ground | A mountain with loose rocks | Hills, mountains, towns on a slope | |
| Rumbling tummy | Oddity | Common | A tremor every 9 / 5 seconds shakes nearby food loose | | Two leaning houses | Dense streets | Undermining |
| Painted hole | Oddity | Unusual | Gulp paints a hole for 5 / 8 seconds. The Department aims at it, and every load it wastes there gives 9 fullness | A lid on the painting is no helicopter to drag down | A tin of paint, and the painting | From one stamp | |
| Hiccups | Oddity | Common | Every 8 / 5 seconds a free small gulp | And a jump to one side | Bubbles | Open places | |
| Sudden craving | Oddity | Rare | One thing nearby counts 2.5 / 4 times, another one every 16 seconds | It picks, not you | A tag with the factor over it, a ring on the ground, an arrow when it is out of sight. With the looks of mutations on, an eye on the rim | Everywhere | Dish of the day |

Evolved. These have one level and always need both halves.

| Name | From | Effect | On the hole |
| --- | --- | --- | --- |
| The litter | Pothole pup, Slippery rim | Three small holes that run after food by themselves | Three small holes, a paw |
| Crocodile | Wide grin, Loose jaw | The slot takes things up to 50% of your size | A wider slot, a snapping head |
| Joyride | Restless ground, High octane | While a vehicle makes you faster, things 25% too big fit in | A steering wheel |
| Event horizon | Long throat, Echo | Gulp lasts 1.4 seconds and reaches as far to all sides as ahead | A black ball in a ring of light |
| Minefield | Trapdoor, Loose seam | Three trapdoors around you | Three hatches, a mine |
| Headliner | People person, Long lunch | Every person makes a chain last a second longer, and 40 in one chain are a square meal | A microphone |
| Fault line | Undermining, Rumbling tummy | Every tremor makes the buildings around you 25% easier to swallow | Ground that is split in two |
| Own goal | Acid lining, Bad breath | Cement that fizzes away lands on a mixer and sends it home | A football |
| Fishing licence | Rubber lip, Sticky tongue | A lid that bounces off leaves its helicopter on your hook | A fish |
| Restaurant critic | Sudden craving, Dish of the day | The mark always finds the dish of the day, and swallowing that takes a stamp off your file | A star with ribbons |
| Kraken | Sea legs, Seafood platter | On water gulp reaches twice as far on every side | Eight arms around the rim |

### Keeping them in line

- Extras for what a thing is worth (night, dish, eye, lean, rails, people, seafood) are added up, not multiplied. Multiplied, a hole of 15 m grew without end.
- The extra mass of a square meal is at most a tenth of the way to the next level, for the same reason.
- Whatever takes stamps off the file stops at a floor that rises with the clock of the Department, `min(1.6, game.known / 200)`, and does nothing during Operation Cork.
- The small openings take part in everything: what goes down there feeds the chain, hunger, points and attention like the rest. At most four things a step are pulled in from afar, and 30 places in the solver stay free for the hole itself.
- Nothing that is pulled in goes faster than 22 m/s plus twice the size of the hole, so that even with every gulp worn it can be seen on its way.

`tests/builds.test.ts` has two slow probes. The first plays whole runs with a player who follows a plan, the second wears one mutation at its highest level and compares it with none:

```sh
BUILDS=1 SEEDS=1,2,3 npx vitest run tests/builds.test.ts --silent=false
SINGLES=eye,cone SECONDS=301 npx vitest run tests/builds.test.ts --silent=false
```

`CARELESS=1` makes the player ignore the Department, which is what defences are for.

Whole runs, mean of the seeds 1 to 6. Measured before hunger had a ceiling: runs last longer now, the order of the plans is what counts. The last minutes of a run bring the most, so scores at the end differ a lot from seed to seed.

| Plan | Lasts | Radius after 5 min | Score after 5 min | Score at the end | Attention | Minutes hungry |
| --- | --- | --- | --- | --- | --- | --- |
| Nothing worn | 561 s | 5.9 m | 0.22 M | 1.1 M | 2.4 | 0.8 |
| Whatever comes | 1069 s | 6.9 m | 0.37 M | 36 M | 2.8 | 1.5 |
| Runner | 573 s | 6.1 m | 0.30 M | 2.6 M | 2.6 | 0.6 |
| Small mouths | 731 s | 5.9 m | 0.24 M | 4.6 M | 2.7 | 0.9 |
| Gulper | 631 s | 6.9 m | 0.36 M | 4.4 M | 2.6 | 1.1 |
| Traps and tremors | 622 s | 5.2 m | 0.26 M | 5.1 M | 2.4 | 0.9 |
| Crowds and night | 1124 s | 7.0 m | 0.38 M | 30 M | 2.7 | 3.3 |
| Against the Department | 745 s | 6.4 m | 0.33 M | 5.0 M | 2.8 | 1.2 |
| Lying low | 697 s | 6.6 m | 0.40 M | 4.3 M | 2.7 | 1.1 |
| Larder | 799 s | 6.5 m | 0.35 M | 8.5 M | 2.5 | 1.4 |
| Risks | 893 s | 7.2 m | 0.59 M | 18 M | 2.6 | 2.0 |
| Points | 714 s | 6.8 m | 0.46 M | 7.3 M | 2.9 | 0.8 |

No run went on for more than 33 minutes, and attention stays between two and three stamps whatever is worn. On its own, the strongest mutation (Event horizon) triples the score after five minutes. Defences barely show in these numbers, because the player dodges almost everything. Neither do the ones for water and slopes: in its first five minutes the player meets neither.

### Room for more

A new one needs its line in the table, what it does in `organs.ts`, an icon, a charm and a sound. If it only works in some places, `fits` keeps it off the cards everywhere else, and what that needs to know is a field in `Situation`.

## Seasons

| What | Where |
| --- | --- |
| Length of a season, and how far into it a run starts | `SEASON_LENGTH`, `SETTLED` in `sim/seasons.ts` |
| When leaves turn, snow falls, ponds freeze | `CURVES` and `AIR` in `sim/seasons.ts` |
| People outside | `crowdOf()`: 20% more in summer, 20% fewer in winter |
| Height above which there is snow | `SNOW_LINE` in `sim/seasons.ts`: 74 m in summer, 4 m in winter |
| Which water freezes | `still()` in `plan/land.ts`: lakes, the edges of rivers, never the sea |
| Frozen lakes | `World.frozen` (`FROZEN` in `sim/seasons.ts`), and `move` in `game.ts`: 15% faster, four times slower to turn and stop. Mutations that need water do not count ice as water |
| Picnics, carts, leaves and snowmen per chunk | `SHARE` in `sim/seasonal.ts` |
| Clothes for the weather | `climateOf()` and `suit()` in `render/wardrobe.ts` |
| Light and grass colours | `LIGHT` in `render/season.ts` |
| Colours of the map | `GREEN` and `tintOf()` in `ui/map.ts` |

`SCENE=park SEASON=winter npx playwright test --project=shots e2e/seasons.spec.ts` takes pictures of the same place in each season.

## The world (`src/sim/plan`)

| What | Where |
| --- | --- |
| Distance between the places of a region, bends of main roads, how often there are rivers, sea and mountains | `macro.ts` |
| Size, width, angle and bend of the blocks of each district | `PATTERN` in `face.ts` |
| How often a place is kept free, and how large | `ROOMS`, `ROOMY` in `face.ts` |
| Colours and buildings of a district | `WALLS` and one function per district in `fill.ts` |
| How often there is a quarter of restaurants or a camp site | `FOOD`, `CAMP` in `places.ts` |
| How often there is a petrol station, a supermarket, a retail park, a cinema or a market square, and how much room each needs | `ERRANDS` in `places.ts` |
| How often there is a hospital, a school, a prison and so on, how much room each needs and what it wants to be near | `PLACES` in `civic.ts` |
| What stands in each of them, and where | one function per place in `civic.ts` |
| Which power stations a region has | `PAIRS` and `stationOf` in `civic.ts` |
| How far the lights go out when a part of a power station is gone, and for how long | `POWER` in `aftermath.ts` |
| How large the castle and the church square of a walled village are, and how much a hill counts for the castle | `CASTLE`, `CHURCH`, `STRONG`, `LOFTY` in `villages.ts` |
| Which villages have old walls, chalets or keep Christmas | `WALLED`, `ALPINE`, `YULE` in `villages.ts` |
| How large the one market of a Christmas village is, and how many blocks are asked for it | `FAIR`, `ASKED` in `villages.ts` |
| From when to when it is Christmas, by the date of the device | `CHRISTMAS` in `calendar.ts` |
| What grows wild | `wild()` in `fill.ts` |
| Room around the hole at the start of a run, and how far from the corner it looks for that | `CRADLE`, `APART`, `BESIDE`, `FAR` in `sim/cradle.ts` |
| Metres without anybody walking at the start | `CALM` in `people.ts` |
| Level land around the start, and where the hills reach full size | `CALM`, `ROLLING` in `land.ts` |
| What a port consists of | `build()` in `port.ts` |
| Which places fish, and which shores are beaches | `VILLAGE`, `FISHING` and `classify()` in `face.ts` |
| Towels and parasols in a chunk of beach | `PITCHES` in `sim/seasonal.ts` |
| Width of beaches and quays | `BEACH`, `QUAY`, `SLOPE` in `land.ts` |
| Steps of a mountain | `TERRACE` in `land.ts` |

A new kind of object needs a row in `archetypes.ts` and a shape with the same key in `render/geometry.ts`. Vehicles have theirs in `render/models/cars.ts` and `lorries.ts`, and a line in `sim/fleet.ts`. What only some of them carry (a roof box, a ladder, a load of logs) is a kit inside the same model, see `Geo.kit()`: the last three bits of the colour say which one is shown, so it costs no draw call. `e2e/fleet.spec.ts` draws all of them side by side.

Things tip over the edge, so no shape may be open from below. Boxes, cylinders and roofs get their underside by themselves, but only where it can be seen (`underside.ts`), and it is dark on everything that drives. A face made with `tri3` is seen from one side and needs a partner; `sheet` has two. `REPORT=1 npx vitest run tests/closed.test.ts` names what is open, and `PROPS=bus RADII=3 npx playwright test --project=shots e2e/props.spec.ts -g below` shows it on its back.

Look at the result from above before judging it. `OVERVIEW=1 npx vitest run tests/overview.test.ts` draws large maps of many seeds into `shots/`. `SEEDS=1,2,3 npx vitest run tests/plan.test.ts tests/land.test.ts tests/tile.test.ts` checks more worlds than usual.

`climb()` in `rules.ts` makes the hole slower uphill and faster downhill.

## Look (`src/render`)

- `view.ts`: `SKY` holds sun, sky and fill colours for moments of the day. The camera distance is `23 + 5 * radius` times what the player has chosen (`ZOOM` in `sim/lens.ts`, limited by `zoom` in `render/quality.ts`), and more on a mountain: see `HIGH`, `TILT` and `PULL`. When a dam breaks, a wheel rolls or a rocket starts within `STANDS` metres and four radii, it is at least `WHOLE` metres (`dam.ts`, `funfair.ts` and `launch.ts` in `sim`), but at most `LOST` times the plain distance.
- `START`, `END`, `AHEAD`, `HOLD`, `OPENS` and `CLOSES` in `curtain.ts` say when a building opens in front of the hole and how fast. There, `NEED` says how much the opening grows with the covered share, and `LOOM` how close a tower comes to the camera before it is left out as a whole. `PORT` in `sim/lens.ts` is the shape of the opening: `ground` and `fade` are metres around the hole, `clear` and `whole` the room around the camera as parts of the way to the hole, `past` and `beyond` the same in things that are open, `screen` and `brink` belong to narrow things such as trees. The shader and the test both read it. `TABLE=1 npx vitest run tests/view.test.ts` prints how much is hidden, how much of the picture is cut open and how often that happens for nothing, next to the two rules of earlier versions, with `LONG=1` for more cities and every screen. `TAG=after npx playwright test --project=shots e2e/view.spec.ts` takes pictures of the worst places.
- `quality.ts`: `LEVELS`.
- `looks.ts`: colours of the abyss and the goal that unlocks them.

## Difficulty

The columns of each row in `src/sim/difficulty.ts` are Calm, Normal, Hard
and Merciless. A game reads its column on demand. A countdown starts with
the warning multiplier at that moment and keeps ticking in real seconds.
Reloading, the duration of a closure or tape, the budget of an operation,
stun and recovery use the current rate on every step. The empty stomach
clock is saved in normal seconds so a change preserves the fraction left.
The harder levels let an inspector order a closure while another crew
attacks and let a helicopter aim while the stakes or harbour plug are out.

### Shortest warnings in seconds

These are the Merciless countdowns at announcement, before flight, swing or rise.
The first rendered frame can already include one simulation step of elapsed time. The extra time
in Between Meals is added before scaling. The last cork still stops tracking
at least 1.3 seconds before impact. A gulp can catch a lid or harbour plug,
or return wet cement. Pull against tape or swallow a stake to break it. Leave a marked street before the
barriers rise or break them. Moving off a marked spot avoids a falling lid,
stakes or lightning. The opening siren at the dam requires a piece of wall
still standing, as before.

| Attack or event | Seconds |
| --- | ---: |
| Cement | 0.79 |
| Lid | 1.37 |
| Operation Cork | 4.32 |
| Carrier drop | 1.08 |
| Road closure | 1.44 |
| Stakes | 1.30 |
| Harbour plug | 1.37 |
| Storm gathering | 10.08 |
| Lightning mark | 1.44 |
| Meteor | 8.64 |
| Dam | 4.32 |
| Wheel | 3.60 |
| Launch | 10.80 |
| Shopping centre | 2.88 |

### Ten minutes in eight cities

Run `DIFFICULTY_RUNS=late npx vitest run tests/difficulty.test.ts
--silent=false`. A row takes about ten minutes of processor time; `-t "hungry
hard"` plays one row, where `hungry` is Bottomless and `sated` Between Meals.

The automatic player steers and gulps at 10 Hz in cities 1 to 8. It sees
cement and lids 0.6 s late and gets out of the way of 7 in 10, the same ones
for the same city. A player that sidesteps on sight is hardly ever hit, so
it does not show how a level feels; `DIFFICULTY_RUNS=1` still plays that way.
Stop at 600 seconds or when the run ends. Seconds, lid and harbour plug hits,
seconds held by cement, attention (time average per run) and final radius in
metres are means. Wins count Operation Cork victories across the eight runs.
The last column counts runs still open at ten minutes. There is no final win
condition in an endless city.

| Mode | Level | Seconds | Hits | Cement | Attention | Radius | Wins | Open |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bottomless | calm | 600.0 | 0.00 | 0.5 | 1.99 | 14.46 | 2 | 8 |
| Bottomless | normal | 600.0 | 0.00 | 5.9 | 2.34 | 14.37 | 12 | 8 |
| Bottomless | hard | 541.0 | 0.38 | 10.1 | 2.21 | 13.05 | 20 | 7 |
| Bottomless | merciless | 449.8 | 0.13 | 14.0 | 2.29 | 10.25 | 20 | 5 |
| Between Meals | calm | 600.0 | 0.13 | 0.7 | 1.89 | 14.62 | 4 | 8 |
| Between Meals | normal | 600.0 | 0.25 | 3.6 | 2.40 | 14.53 | 15 | 8 |
| Between Meals | hard | 600.0 | 0.50 | 9.0 | 2.36 | 14.22 | 22 | 8 |
| Between Meals | merciless | 467.2 | 2.75 | 24.0 | 2.69 | 11.01 | 16 | 2 |

Eight cities are few, so read the rows as a direction. Hard costs this player
more time in cement and more hits, but in Between Meals it still survives
every city. On Merciless it loses three of eight runs in Bottomless and six of
eight in Between Meals.

## Inside a building

All numbers are in `sim/inside/numbers.ts`: seconds under the building, width and speed of the hole in there, the share at which the office opens, points, how fast the ring runs back, from which share the last small things come towards the hole and the rest is counted, and for each kind of thing its weight, the seconds it takes and its size. The sprayer has its own block: warning, blow, rest, reach, width of the cone, how fast it narrows and how hard it pushes off a hole that sits on it. The level of difficulty changes how long it warns and how much it narrows and pushes. Those of the people are in `PEOPLE` in `sim/inside/people.ts`, and who works where is in `sim/inside/crews.ts`.

The hole eats by weight: the percentage is weight eaten over weight in the hall. Most of the growth comes early, so a large hall does not end slowly. Aim: about two minutes to 60 percent and a little over three for everything, for a person who steers with keys.
