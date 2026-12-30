# The museum

Every kind of thing that the hole can swallow has a place in the museum: a picture of its model on a pedestal, a name, one dry sentence, and how many went down. It opens from the title, from the pause and from the report of a run. What is missing is there as a dark shape, with a hint where to look for it.

```
src/museum.ts           which kinds there are, in which room, with which hint; the count and how it is kept
src/ui/museum.ts        the page (museum.css)
src/render/exhibit.ts   draws one thing on its pedestal into an ordinary canvas
src/render/sitters.ts   in which colour a thing stands there, and how people do
src/render/facing.ts    which side of a thing one sees first
src/sim/tints.ts        the colours that a run gives to its things
src/render/lamps.ts     what the city draws beside a model: the lamps of signals, the bar of a crossing
src/render/daylight.ts  the light of the city along a day; the museum has its noon
src/lang                museum: rooms and hints; thing: names; piece: descriptions
tests/museum.test.ts    every kind has a place, a name, a description and a hint in every language
e2e/museum.spec.ts      the page in a browser, and pictures of it
```

## Adding a kind

A new archetype does not compile until it has a line in `PLACES` in `src/museum.ts`:

```ts
giraffe: ['animals', 'zoo', 'rare'],
```

That is the room, the hint, and `rare` for what not every city has near its centre. Then:

1. A name in `thing` and a sentence in `piece`, in every language. 80 characters at most, which is two lines on a small phone. No two kinds have the same name.
2. If the hint is new, its name in `HINTS` and its words as `hint_<name>` in `museum`. A new room goes into `ROOMS`, with `room_<name>`, one short word for its tab as `tab_<name>`, and an icon.
3. Its colour, unless the model has all of its own. What a run puts into the city (vehicles, trains, boats, whatever the Department sends) belongs into `tints` in `src/sim/tints.ts`, which reads it from where the run does. What the plan puts there has one of its colours in `PAINT` in `src/render/sitters.ts`. Without either it is white. `tests/museum.test.ts` cuts pieces of several cities, lets some of them run, and fails if a common thing has another colour in the museum than there. People, and whoever sits in or on something, it leaves out, and what is rare it cannot check: look at that yourself.
4. The side it is known by, in `SHOWN` in `src/render/facing.ts`: `front` for whatever has a face, a door, a counter or lettering, `side` for whatever is long. That only turns the thing on its pedestal, the model stays as the city needs it. Whatever lies flat, like a pizza, also goes into `FLAT` there, and is seen from higher up. Look at the grey shape as well, without its colours: one still has to know the thing.
5. For a new kind of person, somebody in `PEOPLE` in `src/render/sitters.ts`: with plain hair, unless a hat or another style belongs to what they do, and unlike the others there.

`null` instead of a line is for what no city has, not yet or not any more. It is not shown and not counted, because nobody could ever find it. What is only another state of something else is `null` as well and has a line in `SAME`: a tram wire that hangs from one mast or lies on the ground counts as a tram wire, a rocket that fell over is a rocket, and a big wheel stays one when it rolls away. `tests/museum.test.ts` compares that with the simulation: something that is still used must not be `null`, and something that is not used must be.

## What counts

Kinds, not colours: a red car and a blue one are the same piece. Whoever sits in a vehicle goes down with it and is not a piece of their own. Everything counts in every mode, from the first bite, also if the run is never finished. [saving.md](saving.md) says how it is kept.

What is only there at Christmas (`CHRISTMAS_ONLY` in `src/sim/calendar.ts`) stands in its room and has the hint `christmas`, with the days. It is, like the visitors from far away (`UNASKED`), in neither side of the count (`COUNTED`), so whoever does not play around Christmas can still have a complete museum. The same goes for what the events of the year bring (`FEAST_ONLY`), with the hints `april`, `july` and `longnight`.

The sentences are written by the Department: factual, brief, and as if nothing unusual had happened. Nobody is hurt or mourned in them, and there are no brands and no real people.

## Pictures

There is one connection to the graphics card, that of the city. `Exhibits` borrows its renderer between two frames of the city, draws one thing into a small target with the materials of the city, reads the picture back and puts it into a canvas of the page. While it does, the shaders are told about a place without a hole, at noon in summer (`CALM`), and everything is put back afterwards. The pictures of a room are made one after the other, a few milliseconds in each frame, and kept until a run begins or goes on. Only the thing on the slip is drawn again, when it is turned.

In a run the museum costs one count for each thing that goes down. It is written together with the run, whenever that is kept.

`SHOTS=1 SCREEN=phone ROOM=vehicles npx playwright test --project=smoke museum.spec.ts` takes pictures, see the top of that file.
