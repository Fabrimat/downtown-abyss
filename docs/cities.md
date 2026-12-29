# Real cities

A real city is a map in a file instead of one that the generator makes up. The first is a piece of Messina: the streets around the Duomo, 21 hectares down to the harbour, at full size. Open the game with `?place=messina` to play in it.

It is a first piece. A run in it is not kept and does not count for the records, the streets are open in both directions, there is no tram, and only the landmarks around Piazza Duomo and the front along the harbour look like themselves. Every other house has the right outline and a guessed height.

## In the game

`src/sim/plan/real.ts` has everything that is different. `RealPlan` is a `Plan` with one face that holds all blocks. It answers the questions that others ask about the region (`Alone`) with *there is nothing*, and brings its own land with measured heights. Everything after that is the same as in the endless city: junctions, shops, cars, people, weather.

What stands in a block is `Block.given`. `real` in `fill.ts` puts the buildings there, opens shops where a front stands at a street, and adds benches, tables in front of the houses, and people. Vehicles are on the road or in a small car park with a way in, never on a square. A building is several things that fall one by one, each about 11 metres wide, because a whole one would be too large for most of a run.

The landmarks are models of their own, in `src/render/models/messina.ts`: the Duomo in parts, its bell tower, the fountain of Orion, the church of the Annunziata dei Catalani, the town hall and the front along the harbour. They are built from boxes and cylinders like everything else.

The width of a street says what it has: only those with a lane for cycles in the map get one, and only they have a red box at the lights.

`Fence` is the end of the city. The rim of the hole does not cross it, whether by street or by water: it slides along. One can see it as a red and white line with barriers, and as a row of buoys. The city behind it is only looked at.

## Making a map

```
node tools/cities/convert.ts tools/cities/messina.json osm.json terrain.tif src/cities/messina.json
```

- `messina.json` is the recipe: where the run begins, which part can be played in, how much scenery is around it, and what is placed by hand (see below).
- `osm.json` is an answer of the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) for the area with `out geom`: ways and relations with `building`, ways with `highway`, `natural`, `leisure` and `landuse`, nodes with `natural`.
- `terrain.tif` are heights in metres in UTM zone 33 north, from the [map services of the Region of Sicily](https://map.sitr.regione.sicilia.it/gis/rest/services) (`modelli_digitali/mdt_2013`, `exportImage` with `format=tiff` and `pixelType=F32`).

In the recipe:

- `landmarks` are models at a place: where, turned by how many degrees, and either `what` or the `parts` it is made of. `without` lists the buildings of the map they replace.
- `styles` are buildings with a model of their own, and how many floors they have.
- `rows` are lines of trees, one every so many metres.
- `paved` are ways that are not streets here, because they cross a square that should stay whole.

The script is TypeScript that Node runs as it is, from 22.18 on. Nothing is downloaded by it, and the game never asks for a map either: the file is part of the build.

The game needs clean streets: at most four at a junction, no sharp corners, no dead ends, no short stumps. `graph.ts` makes them so, joins the two carriageways of a wide street, and prints what it had to leave out. The coast has to run from north to south with the land in the west. Another city will need more than that.

## Licences

The maps are not under the MIT licence, see [src/cities/LICENCE.md](../src/cities/LICENCE.md). Whoever plays in one is told where it comes from when the run begins, and a line at the lower edge of the screen names the sources all the time.
