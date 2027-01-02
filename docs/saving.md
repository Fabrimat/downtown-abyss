# What is kept, and how

Everything is on the device of the player, in the local storage of the browser. The game is complete without an account and without a server. A build with [the online part](online.md) can also keep the progress with an account. This page describes the format, and the rules for making one state of two, so that another place can be added later without losing anything.

| Key | Holds | File |
| --- | --- | --- |
| `downtown-abyss` | the save: settings, records, totals, permits, and the summary of the run in progress | `src/save.ts` |
| `downtown-abyss run` | the run in progress, to go on with | `src/kept.ts`, `src/sim/frozen.ts` |
| `downtown-abyss museum` | what was eaten: how many of each kind, when and where the first one | `src/museum.ts` |
| `downtown-abyss picture` | what is known about the graphics of this device; it never leaves it | `src/picture.ts` |

The first three are read and written through the small interface in `src/shelf.ts` only.

## The museum

One short row for each kind, `[how many, day of the first one, its city, 1 if nobody has looked at it yet]`, about 10 kB when everything has been found. It is written together with the run, so both always tell the same story, and it counts in every mode.

It has a key of its own because an older version of the game writes the save without what it does not know. So such a version leaves the museum alone; it only counts nothing for it. Kinds that a newer version has added stay in the list as well, and this version does not show them.

A save from before there was a museum is asked for what it proves (`proven()`): the permits have counted ships, snowmen, cranes and some more. Those pieces have no day and no city, and the page says that nobody counted before. The same is done each time the museum is read, in case an older version has been used in between.

## The run in progress

It is written every 20 seconds of play, on pause, when something is stamped, when cards are dealt or answered, when the page goes into the background and when it is closed. A long run takes about 50 kB.

The city is only its seed. Kept is what is different:

- `taken`: for each chunk one bit for everything that is gone from it, for the last 600 chunks that were touched
- `trail`: the chunks the hole has been in
- `dressed`: in which season the last 2,000 chunks with something of a season in them were first seen, so that they look the same on coming back and nothing is put up there; runs without it take the season they are taken up in
- `ferries`: the numbers of the ferry berths and of the ferries that are gone, and how many seconds others are late; a run without it has lost none
- `matches`: the chunks of the stadiums in which the match is over; runs from before there were stadiums do not have it
- `stones`: for each row of dominoes that has begun to fall where it is, and one bit for every stone that did; also where a house on its roof has begun to turn over, and where the smallest museum is empty; a run without it has none
- the hole itself: place, mass, level, hunger, score, mutations, cards on the table, what has been eaten
- the Department: attention, truce and the number of operations; one that was on begins again, with the hits it had
- `department`: the branches lost by kind, a bit for each headquarters building, the last stand and the answer to the final question. Optional `sites` records which block lost each building, branches first. A loss without a block belongs to the original group. A run of world 61 goes on in 76, because the generated city closer than 4 km to the start is the same (real cities did change, and no run in one is kept): it keeps that progress and forgets object indices farther out, where the layout has changed. A run whose hole is 3.9 km or farther from the start would go on in another city, perhaps inside a house: it ends. `tests/same-city.test.ts` holds this against what world 61 built. Older runs end, as after any other change of `WORLD`. That step is the public game's only: a preview with a number of its own (77 on 1 January) ends every older run.
- `filled`: how much of the hole is shovelled full in the mode without hunger; runs from before have none, which is 0
- time, position in the year, and the state of the dice that deal the cards, so that nobody gets other ones by coming back; every new run shuffles them anew, also in the same city
- `christmas`: whether it was Christmas when the run began. The date of the device decides that once, see `calendar.ts`. The city of the run stays like that, also when it is taken up again in February, because what was eaten is counted by its place in the chunk. Runs without it are from builds where every day was Christmas
- `feast`: the event of the year in which the run began, if there was one. It stays for the whole run, for the same reason
- `ufo`: the second of the run at which the visitors from far away come, or -1 when they have been there or do not come at all. Whoever was in the city when the run was put away is gone after coming back, and what hung in the beam stands in its place
- `golden`: whether the golden train has been there, because it comes once in a run
- `waits`: the seconds until a gulp, the lip, the sights and the files work again
- `books`: what counts towards permits within one run
- `stamped`: what was stamped during it, for the report at the end

Not kept, and set again: people, vehicles, trains, trams, boats and birds, mixers, helicopters and lids, wrecks and things that were pushed around, and a chain of bites. Cement, tape and a hit by a lid are over too. After coming back there is no helicopter for 8 seconds, or, if an operation was on, for the 6 seconds of its warning.

A ball of wool that has begun to roll, and its thread, are not saved: both are gone when the run goes on, wherever they lay. The same goes for a pancake that has left its pan. The gnomes look at the road again.

Overhead wires need nothing of their own. They hang on poles, and which poles are gone is in the save, so a stretch without power is still without power after coming back. The loose ends of a torn wire, and what the hole has left of a long thing such as a platform, are not saved: the whole thing is gone then.

`RUN_FORMAT` in `frozen.ts` goes up when a kept run cannot be read any more, `WORLD` in `save.ts` when the same seed builds another city. **Whoever changes the order or the number of the things in a chunk has to raise `WORLD`**: the bits count them. A run that does not fit is dropped, its score goes to the records, and the title says so.

## Modes

`modes` in the save has the best runs and the totals of each [game mode](modes.md), and `settings.mode` the one for the next run. A kept run and its summary carry their own `mode`. `totals` is the sum over all modes; permits and looks are counted from it.

Before there were modes, hunger could be switched off (`settings.hunger`, and `relaxed` in runs and records). Such a save is read like this:

| Before | Now |
| --- | --- |
| Hunger switched off | the mode without hunger is chosen |
| `records` | best runs of the normal mode |
| `relaxed` | best runs of the mode without hunger |
| `totals` | stay as they are. If only one of the two lists has runs, they are the totals of that mode as well |
| A run in progress | keeps the rules it had |

With runs in both lists the old totals are divided as far as the lists prove it. A list with less than five runs has never been cut, so it holds every run with points, and all other runs with their time go to the other mode. A run without any points goes there as well, because no list has it. With two full lists each mode has as many runs and as much time as its own list. What was eaten in which mode nobody knows: it is only in `totals`. `split()` in `src/modes.ts` gives that as null, and the page shows a dash instead of a zero.

The first version with modes gave all of the old totals to the normal mode. `divide()` in `src/save.ts` notices when the save is read, and puts it right: the list of a mode proves more than was counted for it, or more was counted than a list that is not full can stand for. `divided` in the save says that this is done, so it happens once.

It can miss that once runs without hunger that were played with that first version have replaced all the older ones in their list: always if the other list is full as well, and otherwise if the older runs were very short. Then the old totals stay with the normal mode. The sum of all modes is right in any case, and so are permits and looks.

`totals` has size and days with hunger only, because looks are earned with them. `together()` is what the page shows: at least the widest hole of any list.

An older version of the game does not know `modes`. If it is opened on the same address after a newer one, it finds no best runs, and writes the save without them.

## What has been explained

`learned` in the save has a number for each step of the tutorial (`src/guide.ts`): how often it was shown, or 9 when it is learned. A save from before there was one, with a run in it, knows everything. "Delete all progress" leaves it alone, because the controls are not progress; showing the tutorial again empties it. A kept run does not remember that it was gentle: the guide decides that anew.

## Every run counts once

A run gets a name when it begins: the time and a random part. Runs from versions without names get one from their score and length. While it is in progress, the save has its summary in `open`, with the same name. A run is counted by `recordRun`, which remembers the last 40 names in `filed` and does nothing for a name it knows.

- A run can only be continued if `open` has its name and `filed` has not. So one that is over is over, also if its copy is still there.
- If there is a summary and no run that fits, the summary is counted at the next start.
- A new run counts the one that was left. The player is asked first.
- At the end the run is counted and stored before its copy is removed.

## More than one window

Each window remembers the save as it last read or wrote it (`overtaken()` in `save.ts`). If something else is there, another window has written since, and this one knows too little. Then it writes nothing any more and loads the page again: before a run begins, goes on or ends, before a setting changes, every time the run would be kept, and when somebody comes back to the window. Two windows that play side by side can cost the slower one its last 20 seconds, but no record and no run.

## The version of each part

`device` is a random name for the device. It says nothing about who or where. The settings (`settingsMark`) and the run carry a mark: the device that wrote it, the time, and a counter that goes up with every change. On the same device the counter decides what is newer, between two devices the time.

## Making one state of two

`join()` in `kept.ts` does this. Nothing uses it yet, and nothing goes over the network. An account knows more about both sides, so [the online part](online.md) has rules of its own. The order does not matter, and doing it twice changes nothing.

| Part | Rule |
| --- | --- |
| Records | put together, the best five of each mode; the same run once |
| Totals of each mode and of all, counts for permits | the larger value of each |
| Areas, mutations and seasons seen | put together |
| What has been explained | whatever one of them has learned |
| Permits | the higher step of each |
| Settings, look, season | from the side with the newer settings |
| Finished runs (`filed`) | put together, the latest 40 names; a run that is over on one side is over |
| The same run on both sides | the newer one |
| A run on one side | it goes on |
| Two different runs | the player chooses; the other one is counted with the score it had |
| The museum | `join()` does not know it yet. The rule would be the larger number of each kind, and the earlier day with its city |

Totals are not added up, because nobody can tell how much of them both sides have in common.

## Taking it along

"Progress" in the settings turns the save, the run and the museum into one text (`src/transfer.ts`). What comes in is read by the same functions as the storage, field by field, so a damaged or foreign text cannot do harm. Bringing in a copy replaces everything, it does not use `join()`. A copy from before there was a museum has none, so the one that is here stays. Only the notice about another city stays away when somebody has already played in this one, as in `join()`.

## Browsers that delete

Browsers may clear the storage of a site when the device is full. The game asks for lasting storage after the first run that is worth it (`persist()` in `src/offline.ts`).

Safari goes further. It deletes everything a page has stored, this game's saves and its offline copy included, after [seven days without a tap, a click or a key on that site](https://webkit.org/tracking-prevention/). Scrolling does not count. So in Safari itself a run and all records can be lost after a week away, and asking for lasting storage does not promise anything against that. A game on the home screen is exempt from this rule. Its storage is separate from Safari's, so somebody who played in Safari first has to take the progress along once.

## Inside a building

A kept run has a list `insides`, one entry for each foundry that has been entered: `at` (which office), `v` (which version of the hall), `gone` (one bit for each thing that has been eaten), `weak`, and `away` (one bit for each of the people who was swallowed, left out while all of them are there; with another number of people than now all of them are back). Of the last 20 everything is kept. A weakened foundry is never forgotten: beyond those 20 it has an entry with `v` 0 and no bits. For the hall as it is now, the bits have to fit (length, nothing beyond the last thing, the boss only with 60 percent gone) and `weak` follows from them. An entry that does not read is left out, and never refuses the run. Of an older hall only `weak` is kept. Old runs have no list: a foundry that had fallen stays fallen, one that stands has to be entered.

Closing the game inside brings the run back outside, under the building, with what was eaten still gone. Where one stood in the hall is not kept, and the narrowing by the sprayer is written as the `dent` one would have on leaving. `WORLD` did not change.

## Difficulty

`settings.difficulty` starts the next run. A kept run restores its own `difficulty`,
its `lowest` so far and the temporary radius loss (`dent`). Missing levels mean
normal. The summary and the final record carry `lowest`, omitted for normal
records. Within each mode, reading, filing and joining keep five scores per
level. Totals, permits and looks still span all levels. Neither the city nor
the layout of its saved bits changed.
