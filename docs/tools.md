# Developer tools

A panel inside the game for trying things out: every number can be changed while playing, and any situation can be called up without waiting for it.

## Opening them

| | |
| --- | --- |
| `?dev` at the end of the address | Opens the tools, from now on and on this device |
| F2, or the key left of the 1 | Folds and unfolds the panel. After the tools were closed in the settings it opens them again |
| Settings, *Developer tools* | The same with a finger. The line is only there once `?dev` was used |
| `?dev=reset` | Forgets every changed value and preset, and opens the tools |
| *Close tools* in the panel, or `?dev=off` | Closes the tools until `?dev` is used again. Changed values and presets wait until then |

On a phone the panel always starts folded, so that it does not lie on the title screen: *Dev* at the left edge opens it. *Dev !* means that there is a message in it.

The tools need a connection: they are not part of the copy for playing offline. Without one the normal game starts.

## Values

All numbers are found in the source, with their comments. Constants come first in every group. Behind them are the numbers inside formulas, each with its line of code. The search looks at names, comments, files and code.

- A changed value is marked, and *Normal* puts it back.
- A slider moves after a sideways start, from the value it has. Up and down scrolls the list.
- Most count at once. The others say when: from the next run (*Build again* starts one here, with the same size) or after reloading (*Reload*).
- Changed values stay until they are put back, also after the page was closed.
- *Presets* keeps sets of changed values, and copies them as a list or as JSON to send them to somebody.
- A number can go from 0 to a hundred times its normal value, and not below zero unless it is there already.
- When the game stops within a second and a half of a change, the change is taken back. When the page hangs, that happens the next time it is opened, and the values wait under *Presets*. Harm that shows only much later is not noticed: `?dev=reset` helps then.

## World

- *Go to the next* jumps to the closest place of a kind, and with every further tap to the next one. Looking for something that is far away or not there can take four seconds and a little more, during which the game stands still. The panel then says that it was not found in time.
- *Put* stands any thing in front of the hole, in any size. It does nothing there, only people run off.
- *Send somebody on their way* does the opposite: a vehicle, a person, a train or a boat begins close by and goes on by itself. That needs a road, a pavement, a railway or water within reach, and for a bus a bus line.

## Views

- *Tap to look* tells what a thing is: size, what hole it needs, value, what it is doing, and the square it belongs to. Meanwhile a finger on the city does not steer the hole, but the keys do, and all buttons of the game work.
- *Free camera*: one finger moves it, two zoom, turn and tilt. With a mouse: drag, wheel, and the right button to turn. The game goes on believing in its own camera, so only what is loaded around the hole can be seen, and one can watch what comes and goes out of sight. After a jump, and in a new run, it begins at the hole again.
- *Drawn over the city*: roads, ways, railway sections, collision shapes, loaded squares, food, height, the camera check and soft patches. The colours are explained below the switches. At most 1500 outlines of a kind are drawn, those around the hole first. The drawings are on top of everything, also of what is in front of them.
- *Time for a picture* shows how long the last pictures took and how much was in them. The tools themselves take a part of that.

## What counts

From the first changed value or the first action on, nothing counts any more: no records, permits, finds or collection. The panel says *does not count*. A run in progress is put away as it was right before, and can be continued later. All of this lasts until the page is loaded again without changed values. Only the settings are still saved, apart from the camera distance. Bringing in or wiping progress leaves the progress on the device alone meanwhile; the settings and the look that come with it are saved.

## Fault reports

*Report* has everything that is needed to see the same thing again: version, city, place, size, changed values, device, and an address that leads to the same place. Copy it and send it with a picture.

## How it works

The normal game knows nothing about the tools, apart from a few places in `main.ts` that ask whether `tools` is there. With `?dev`, `src/tools.ts` loads `main.ts?tune` instead of starting the game: a second copy of all modules, in a file of its own. `scripts/tuning.ts` makes that copy during the build. It turns top level constants into variables, and reports every one of them to `src/dev/numbers.ts`. Nothing is written down twice, so a new constant is in the panel without further work.

What to keep in mind when writing code:

- A tuning constant is at the top level of a file in `src/sim`, `src/render` or `src/audio`, in capital letters, with a comment right above it. The comment is its description in the panel.
- Entries of a table that have an `id`, a `key` or a name in first place are called by it.
- Sizes that other code relies on belong into `FIXED` in `scripts/tuning.ts`. Those that count the turns of a loop or the places of a list are left out without that. Put files that hold only shapes or formats into `CLOSED`.
- A new file gets a group of its own. `src/dev/groups.ts` puts it into another one.
- In the copy, `src/dev/tools.ts` and `src/dev/shelf.ts` take the place of the files of the same name in `src`. The second one is what keeps a session that does not count away from the save.

The free camera is put into `View.eye`. The drawings reach into private parts of the renderer and the simulation, so that these need no extra doors. `tests/views.test.ts` fails when such a part is renamed or gone.

`tests/dev.test.ts` plays the same run with both copies and compares them, and `e2e/dev.spec.ts` uses the panel in a browser.
