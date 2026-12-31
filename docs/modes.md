# Game modes

A mode is a set of rules for a whole run. It is chosen on the title screen before the run, and the run keeps it, also when it is left and continued later. Every mode has its own best runs and its own totals.

| Id | Name | Hunger | The Department |
| --- | --- | --- | --- |
| `hungry` | Bottomless | drains all the time; an empty hole is filled in after six seconds | as described in [tuning.md](tuning.md) |
| `sated` | Between Meals | none | the same, but a lid or a plug holds the hole for longer instead of costing food, and Operation Cork can end the run. A hole that nobody plays is slowly filled in |

New players get the first one. Whoever had switched hunger off in an older version finds `sated` chosen.

## Without hunger

Whatever speaks of hunger is gone from such a run: the Fullness bar, the ring around the hole, the growling and the heartbeat, the lesson and the tips about it, the sign for the next town on the map and its line in the legend. The mutations marked `hungry` in `mutations.ts` are not dealt. The permits "On an empty stomach", "Final reminder" and the one for the longest wait between two bites cannot be earned.

A run ends when Operation Cork plugs the hole, when the player ends it in the pause menu, or when nobody has played for about nine minutes. The Department, and once it is closed the neighbours, shovels earth into the hole all the time, so slowly that anybody who plays eats it out again without noticing: after 540 seconds without a bite a hole of any size is level with the street (`FILL_TIME` in `rules.ts`). Only the time of the run counts, so not the pause, not the cards and menus, and not a hidden tab. During Operation Cork everybody else stands back. Input does not stop it, eating does; the numbers are in [tuning.md](tuning.md). The hole gets smaller meanwhile, but what it had grown to is not lost: the next bites dig it out, and the records keep the full width. From 6% on a small crew with spades stands at the far edge (`diggers.ts`), and nothing else is said about it. Such a run has its own line in the report. How far it is filled stays when the run is left and continued. The rule is `fill` in `modes.ts`.

In Operation Cork every cork that hits counts; the fifth plugs the hole for good, the fourth in the second operation and the third from then on (`LIMITS` in `airlift.ts`). Each operation counts anew. Biting the cork to pieces or dodging until the budget is gone ends it as in the other mode. The hits stay when the run is left and continued. The rule is `plug` in `modes.ts`.

Everything else counts for permits as in any run. Size and days do not unlock looks, because without hunger they are only a matter of patience. The fair, the launch and the dam wait a little longer after their warning, as there is no hurry here.

## The first run

The tutorial is part of both modes and leaves out what a mode does not have. Until somebody has learned to move and to eat, and for the first minute as long as there is more to explain, a run is gentle (`game.gentle`): the first stamp does not come, and in the first two minutes waiting does not take the hunger below 35, and nobody shovels. After that the rules of the mode hold as they are.

## Where it is

- `src/sim/modes.ts`: the ids and the rules of each mode. The simulation asks `game.rules`, never which mode it is.
- `src/modes.ts`: the list for the menu, with the results of each mode.
- `src/lang`: `mode.<id>` is the name, at most 14 characters because it is drawn as large as a title, and `mode.<id>_line` one line about it, at most 45.
- `src/save.ts`: `settings.mode` is the mode of the next run, `modes.<id>` holds records and totals. `totals` beside it is the sum over all modes, which permits and looks are counted from.

## Another mode

1. Add its id to `MODE_IDS` and its rules to `RULES`. A rule that does not exist yet is a new field of `Rules`, asked where it matters.
2. Add its name and its line to every language. Type check and tests say what is missing.

The menu, the records page, the save and the kept run need nothing more. A version that does not know a mode neither continues nor counts a run left in it, and forgets the results of that mode the next time it writes the save.

## Difficulty

Both modes offer Calm, Normal, Hard and Merciless. Choose in Settings or
change it in Pause, even during an attack. The city stays put. A warning
already visible keeps its countdown. The easiest level used during a run
decides which list of scores it goes into, even after continuing a saved run.
All permits, looks and places follow the same rules as before.

In shared play the host's difficulty counts for both players.
