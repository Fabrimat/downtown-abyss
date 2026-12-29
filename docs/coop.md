# A shared city

Two to four pages on one computer, each with its own hole, in the same city: the same houses, the same cars, people, trains and animals. What one eats is gone for all. It is only there to try out and to measure. The session and its messages are not in what is built, only the few places in `src/sim`, `src/audio` and `src/main.ts` that they hold on to, and those do nothing there.

```sh
SESSION=1 SEED=1 npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/?coop` in two windows. `SEED` picks the city. When the last page has left, the next one begins a new city.

## Who does what

| File | Does |
| --- | --- |
| `src/net/protocol.ts` | the messages about holes and bites, packed by hand |
| `src/net/moves.ts` | the message about everything that moves |
| `src/net/referee.ts` | decides what is gone from the city, without sockets |
| `src/net/street.ts` | the streets of the session: one city in which everything moves, and what each page is told about it |
| `src/net/company.ts` | the other holes, as one page has them |
| `src/net/cast.ts` | everybody who moves, as one page shows them |
| `src/net/scratch.ts` | a storage that writes nothing, so that the run and the records of the player stay as they are |
| `src/sim/around.ts` | several holes in one city: which one is closest, and where the next car comes |
| `scripts/session.ts` | the sockets, inside the development server |

Every page builds the city from its seed, as always. Ten times a second it reports where its hole is and what is gone. The referee asks the plan whether that thing stands there, is still there, is close enough and small enough, and passes on what counts. A thing is named by its chunk, its number in it and its kind.

The hole of somebody else is a `Gap` of the kind `friend`, shown 0.15 seconds late. What it eats falls into it on every page, and only counts on its own.

## The streets

The session runs one `Game` without a hole of its own, thirty steps a second, see `Game.tend`. It has an `Eye` for each player: their hole and a `Lens` that sees what their page shows. Whatever moves looks at the hole that is closest to it, and comes and goes only where none of the players looks.

A page does not drive anybody itself. Ten times a second it is told who is new around its hole, who has left, and who has gone another way than straight on. Both sides work out the rest in the same way, so whoever stands still or drives along a street costs nothing. Those far away may be a little further off than those close by.

Whoever falls into the hole of a page is gone there at once and reported by number. The session checks the distance and the size and takes them out for all. If that cannot be, they come back on the page that has sent it.

People who sit or stand somewhere belong to a chunk until they get up. The session tells the pages that their place is empty, or that it is empty for a while: that is how a car gets from its place in the queue onto a ferry.

## What it costs

Measured with `Autoplayer` in one process, one minute each, on an i5-8400:

| Players | To each page | From each page | Session, share of one core |
| --- | --- | --- | --- |
| 1 | 2.0 kB/s | 0.2 kB/s | 8 % |
| 2, side by side | 2.3 kB/s | 0.2 kB/s | 7 % |
| 2, 800 m apart | 2.1 kB/s | 0.3 kB/s | 9 % |
| 2, side by side, radius 6 m | 3.9 kB/s | 0.3 kB/s | 9 % |
| 4, 300 m apart | 1.9 kB/s | 0.2 kB/s | 10 % |

The run with one player took half a minute. A page needs about 0.1 ms in each step for it, and does not work out the traffic itself. A step of the session usually takes 1 to 2 ms, one in a hundred takes 14 ms or more, and the longest took 0.4 s, while the city around a new player was built.

## What is missing on purpose

- Fires, ambulances and the police do not come. Dams, amusement parks, rockets and the shopping centre are still a matter of each page: what falls over there is gone for all, but each page sees it happen by itself.
- Things that were knocked over by a page lie around only there.
- Railway signals stay red, and the bright doors of trains are not shown. Animals do not beat their wings.
- When two eat the same thing at once, both get the points on their own page. The referee knows who was first.
- The size of a hole is what its page says.
- There is no coming back after a lost connection: the others are gone, everybody in the streets stops, and the page plays on alone.
- What the referee refuses of the things of a chunk stays gone on the page that sent it. That happens when two were at it at once, and to somebody who joins after more than 600 chunks have been eaten from: they are only told about the last ones, see `TOLD`.
- Nobody hunts, and there is no hunger, no cards and no accounts. The hole is still shovelled shut slowly, as in the mode without hunger. A page that is paused leaves its hole standing.
- Whoever begins again, or goes back to the title and starts, loads the page anew and joins again. When there is no session or no place in it, the title stays, and the name of the page says why.
- Pages need the same browser engine: a few chunks of some cities are numbered differently in others.

`tests/coop.test.ts` plays several holes in one process: what is gone is the same on all pages and at the referee, everybody who moves is at the same place on both, and no vehicle comes or goes where one of them looks.
