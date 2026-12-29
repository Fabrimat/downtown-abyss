# A shared city

Two to four pages on one computer, each with its own hole, in the same city. What one eats is gone for all. It is only there to try out and to measure. The session and its messages are not in what is built, only the few places in `src/sim` and `src/main.ts` that they hold on to, and those do nothing there.

```sh
SESSION=1 SEED=1 npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/?coop` in two windows. `SEED` picks the city. When the last page has left, the next one begins a new city.

## Who does what

| File | Does |
| --- | --- |
| `src/net/protocol.ts` | the messages, packed by hand |
| `src/net/referee.ts` | decides what is gone from the city, without sockets |
| `src/net/company.ts` | the others, as one page has them |
| `src/net/scratch.ts` | a storage that writes nothing, so that the run and the records of the player stay as they are |
| `scripts/session.ts` | the sockets, inside the development server |

Every page builds the city from its seed, as always. Ten times a second it reports where its hole is and what is gone. The referee asks the plan whether that thing stands there, is still there, is close enough and small enough, and passes on what counts. A thing is named by its chunk, its number in it and its kind.

The hole of somebody else is a `Gap` of the kind `friend`, shown 0.15 seconds late. What it eats falls into it on every page, and only counts on its own.

## What is missing on purpose

- Cars, people, trains and animals on the move are not shared. Each page has its own, and the hole of a friend takes those of this page, which only looks like it. The same goes for things that were knocked over.
- Nobody but the own hole frightens people or stops the traffic.
- When two eat the same thing at once, both get the points on their own page. The referee knows who was first.
- The size of a hole is what its page says.
- There is no coming back after a lost connection: the others are gone, and the page plays on alone.
- What is lent to a ferry or taken by its queue (`src/sim/boarding.ts`) is not reported, so it can still stand on the other page.
- What the referee refuses stays gone on the page that sent it. That only happens when two were at it at once.
- Nobody hunts, and there is no hunger, no cards and no accounts. The hole is still shovelled shut slowly, as in the mode without hunger. A page that is paused leaves its hole standing.
- Whoever begins again, or goes back to the title and starts, loads the page anew and joins again.
- Pages need the same browser engine: a few chunks of some cities are numbered differently in others.

`tests/coop.test.ts` plays two holes in one process and compares what is gone on both pages and at the referee.
