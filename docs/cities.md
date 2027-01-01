# Real cities

A real city is a map in a file instead of one that the generator makes up. There are two, at full size. Messina: 5 square kilometres, the whole centre from the hills to the harbour, with the arm of land around it. Gent: 32 hectares around the Korenmarkt, with the three towers, the Graslei and the castle. Write `Messina` or `Gent` in the City field of the title to play in one, or open the game with `?place=messina` or `?place=gent`.

Messina also has an address of its own, [`messina/`](https://fabrimat.github.io/downtown-abyss/messina/): the build writes there the page of the game with a title, a description, a canonical address and a picture for sharing ([src/cities/pages.ts](../src/cities/pages.ts), one line for each such city, and its picture in `public/store/`). The page loads the same files from the folder above it, so saves, settings and the copy for playing offline are shared. Coming there chooses the city, as picking it on the title would, and it stays chosen until another one is picked; loading the page again does not choose it anew. To take the picture anew, build and run `e2e/city.spec.ts` with `PICTURE=1`.

## By name

`realCityOf` in `src/cities/names.ts` knows the names, also the usual ones in other languages (Ghent, Gand, Gante). Capitals, accents and spaces around the name make no difference, but only the whole name counts: "New Gent" is made up like any other. `start` in `main.ts` asks it for every new run, so it does not matter whether the name was typed or picked from the last ones and those of the records.

Before there were real cities, "Messina" was a made-up city. Its records stay as they are, and nothing is ever added to them from the real one, because a visit does not count. A run that was left there goes on in the made-up city. A new run under that name begins in the real one.

A map is a file of its own. It is fetched when a run begins in that city, or when its name is entered on the title, which then shows it (`src/cities/maps.ts`), and it is neither in the game that is loaded at the start nor in the copy for playing offline that everybody gets. Once it has been opened, the service worker keeps it and takes all files of that city along to new versions.

In Messina one chooses where to begin: `PLACES` in `names.ts` has the places, and `placesOf` says which city has any. The next run after a report begins at the same one.

They are first pieces. A run in one is not kept and does not count for the records, the streets are open in both directions, only Messina has a tram, and only the landmarks look like themselves. Every other house has the right outline and a guessed height.

## In the game

`src/sim/plan/real.ts` has everything that is different. `RealPlan` is a `Plan` whose blocks are sorted into tiles of 448 metres. Each tile is a face. It is made when the hole comes within 800 metres, and dropped when it is far away again. A line between two tiles is one and the same for both, and a tile that comes back is the same as before. It answers the questions that others ask about the region (`Alone`) with *there is nothing*, and brings its own land with measured heights. Everything after that is the same as in the endless city: junctions, shops, cars, people, weather.

The map of a large city is in several files, called sheets. `messina.json` has what is always needed: the sea, the open land, the border and the list of the sheets. `messina_0.json` and so on have the blocks and the heights of a square of 1792 metres each. `Parts` in `parts.ts` keeps those that have arrived, and asks for the others while the run goes on, the closest first and two at a time. A run begins when those around its start are there. Nothing is built where one is missing, and the hole does not cross that line until it comes: `Plan.here` says where that is. `Plan.parcels` counts what has arrived, so that whoever remembers the ground looks again. Every sheet that has been fetched is kept for playing offline, like the map itself.

What stands in a block is `Block.given`. `real` in `fill.ts` puts the buildings there, opens shops where a front stands at a street, and adds benches, tables in front of the houses, and people. Vehicles are on the road or in a small car park with a way in, never on a square. A building is several things that fall one by one, each about 11 metres wide, because a whole one would be too large for most of a run.

In a map with `terraces`, houses without a style of their own stand wall to wall. `src/sim/plan/terraces.ts` looks at all pieces of a block: those that touch, with the same colour and height, are one house and share colour and roof. A cornice or a wall around a terrace is only on the sides where nobody has built. A piece at two streets has its corner cut off. How many floors there are follows from the height: 4.2 metres at the street, and about 4 for every other one, or 3.1 in a plain block. The three models are in `src/render/models/terraces.ts`: `casa`, `canto` for a corner, and `condominio` for a plain block of later years, which is a style of the map or anything above 31 metres. They have the style of a time, and none of them is a house that exists. Their size is up to the map and nothing in them is stretched: `sliceAt` in `season.ts` moves their corners, and the windows are drawn by the shader, always whole ones.

The landmarks are models of their own, in `src/render/models/messina.ts`: the Duomo in parts, its bell tower, the fountain of Orion, the church of the Annunziata dei Catalani, the town hall and the front along the harbour, the Madonna della Lettera at the mouth of the harbour, the lighthouse of San Raineri, the fountain of Neptune, the theatre, the gallery, the churches of Cristo Re and Montalto on the hill, the church of San Giuliano with its pink domes, in `messinachurches.ts` and in three pieces (its front is made after a description of an old postcard), the church of San Francesco all'Immacolata with its three battlemented apses, also in three pieces, the tower of Matagrifone and the monument to the Masotto battery. Santa Maria Alemanna, also in `messinachurches.ts`, stands on ground below the street (a yard, see below); what lies around it is in `oldgarden.ts` under general names: `wallrail`, `cycad`, `olive`, `oldwall` and `stonebasin`. The old trees of the villa by the Prefettura and the fig of the law court gardens are placed like landmarks, but their models are in `oldtrees.ts` under general names, for any southern garden: `banyan`, `greatfig`, `columnpine` and `podocarp`. Round the square of the Neptune, in `messinaunita.ts`, are the church of San Giovanni di Malta with the gate of its court, the Government Palace in pieces round its courtyard (its inside is not there) and the small shrine of San Nicola on the lawn, whose place no source gives: it is put after a description. Forts and stations have a wall of their own. The two stations by the harbour are in `messinastation.ts`, in pieces that stand side by side: the long front behind its pillars, and the hall in a curve with a gate for the track to the ferries. The square in front of the station is the one that is being built, as the plans show it: for people alone, in light and dark stone, around the fountain that stays. The work on it goes on until late in 2027. The roof over the platforms is in pieces of its own, `centralebay`, and the car park on a bridge above them is left out. Those of Gent are in `gent.ts`: the belfry, the churches of Saint Nicholas, Saint Bavo and Saint Michael, the castle of the counts, the guild houses, the meat hall, the town hall and the old post office. The churches share the parts for nave, aisles, transept and choir. All of them are built from boxes and cylinders like everything else. On the place of the Stadshal is a plain roof, because the hall is the work of living architects.

The shops in the centre of Messina are those of OpenStreetMap as of 29 December 2026: kind and place, and nothing else. `tools/cities/shops.ts` says which kind of the game each of them is. Its front is where the way from its street meets the first wall, and the game opens it at the closest window, up to 9 metres away. The signs say what is sold: the names in the map are never read. A few shops have an invented name of their own, listed with its place in `shops.names` of the recipe, and nobody is ever sent to one of those for a delivery. Where the map knows nothing the ground floor stays a plain one, but between two shops that are close to each other there is one more that is only called a shop. Tables, crates and flowers stand in front of those kinds that have some, where the pavement is wide enough. `tools/cities/messina_shops.json` lists all of them, with a reason for each one that is not in the game, and a test compares it with what is built.

The width of a street says what it has: only those with a lane for cycles in the map get one, and only they have a red box at the lights.

The four offices of the Department are in `src/cities/offices.ts`, written by hand: which one, the middle of its front edge in metres east and south of the middle of the city, and the direction along that edge, with the office on the right. Nothing that matters to the people of a city may give way, so they stand on car parks and on empty ground. `plan/realoffices.ts` does the rest: it finds the block and the road in front, takes away what the map has on that ground and on the way to it, and makes the ground level, with an even slope to what is around it, which ends 24 metres away. Everything else is as in the endless city, also the ending. A new city needs four places that pass `tests/realoffices.test.ts`, or a line in the list of those that wait there. Gent waits.

`Fence` is the end of the city. The rim of the hole does not cross it, whether by street or by water: it slides along. One can see it as a red and white line with barriers, and as a row of buoys. The city behind it is only looked at.

The sea inside of it is wide. More than 40 metres from the shore there are more shoals and a few boats than on other open seas, and a hole there gets hungry as slowly as where there is nothing (`ROADS` in `terrain.ts`): otherwise a small one could not swim out and back.

A block with hundreds of houses would stop the picture for a third of a second. So `real` in `fill.ts` stops after every few things, and `Cutter.advance` does one such piece at a time: ahead of the hole while there is time, and a few in each step for the chunks that come next. Only what is closer than half of the way to the edge of the view has to be there at once. The block ends up the same, however it was filled.

A newborn hole lives on small things, so a pavement or a square that has few of them gets planters, two together (`sim/plan/crumbs.ts`, for every real city). Only planters, because all that is loaded is drawn, and they have few triangles. Nothing is put on a road, a cycle lane or a track, or before the door of a church, and nothing of it is rubbish. They come after everything else of a chunk, so that no other thing changes its number.

On its map the city lies in grey surroundings. `src/ui/around.ts` lays them over the painted tiles: the colours go over into greys along the border, whatever its shape, and further out the greys go over into the paper. How far one may look depends on the size of the city (`Rim`), and the view comes back when it is pulled further. A tap out there only says that the works have not got there yet. The shapes are in one small file for each city, `messina_around.json`. It is fetched when the map is opened for the first time. Without it there is paper around the city. It covers all of Messina up to the coast of Calabria, so nothing has to be made again when more of the city can be played in.

## Making a map

```
node tools/cities/convert.ts tools/cities/messina.json osm.json terrain.tif src/cities/messina.json [surface.tif terrain.tif ...]
```

- `messina.json` is the recipe: where the run begins, which part can be played in, how much scenery is around it, and what is placed by hand (see below).
- `osm.json` is an answer of the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) for the area with `out geom`: ways and relations with `building`, ways with `highway`, `natural`, `leisure` and `landuse`, nodes with `natural`.
- `terrain.tif` are heights in metres, in UTM or in degrees. Those of Messina are from the [map services of the Region of Sicily](https://map.sitr.regione.sicilia.it/gis/rest/services) (`modelli_digitali/mdt_2013`, `exportImage` with `format=tiff` and `pixelType=F32`). The same server has the orthophoto of 2013 (`ortofoto/ortofoto_2013_15cm_comuni`), which was looked at to place trees, flower beds and one school in the recipe.
- Pairs of a model of the surface and one of the terrain say how high the houses are. A house has the floors that fit under three quarters of what was measured inside of its outline, and a wing that is two floors lower or higher has its own. Those of Messina are DSM Last and DTM from the [download of the ministry](https://gn.mase.gov.it/portale/distribuzione-dati-pst), in tiles of 2 metres. Without them the floors are guessed.

```
node tools/cities/around.ts tools/cities/messina.json osm-around.json terrain-around.tif src/cities/messina_around.json
```

makes the surroundings, out of files of the same kind for a wider area. Of the ways only the coast, main roads (`motorway` to `tertiary`), `railway=rail`, `landuse`, `natural` and `leisure=park` are needed there, and heights every 40 metres are enough. For Gent the files of the city itself will do. `surroundings` in the recipe has two corners of that area, what a number in the file stands for in metres (`unit`), how large the squares are in which woods and houses are counted (`cell`), and the metres between two lines of the same height (`rise`, 0 for none).

In the recipe:

- `shops` is the part of the city, between two corners in metres of the game, whose ground floors have the businesses of the map and no others. `without` lists those that cannot be there, by their number in the map, and why.
- `landmarks` are models at a place: where, turned by how many degrees, and either `what` or the `parts` it is made of. `without` lists the buildings of the map they replace.
- `berths` are places where ships land: an `id`, the middle of the edge where the ramp comes down, the direction out to sea as `turn`, and whether a `ferry` or a `ship` comes there. `lanes` are the ways between them `over` the water, `from` one berth `to` another, or to `null` for the open sea. The script stops when a berth is not at the edge of the water, a lane crosses land, or it does not begin and end at its berths. It does not look at the rest: a lane goes straight out from its berth for 140 m at least, and comes to another berth in the same way. One that leads to the open sea ends far behind the border, where nobody sees the ship wait. At a `ferry` berth the game builds the bridge for the ramp and a yard of 26 by 60 m where cars wait (`src/sim/plan/moorings.ts`), so there should be nothing else. If a road goes past right behind the yard, 58 to 84 m from the edge, there is a way in, and cars and people come ashore as well.
- `styles` are buildings with a model of their own, and how many floors they have.
- A garden that is `paved` has trees on paving: the block is no lawn, whatever the map says.
- `floors` are buildings that cannot be measured from the air, because trees stand over them, and how many floors they have.
- `terraces` makes the other houses stand wall to wall, see above.
- `rows` are lines of trees, one every so many metres.
- `also` and `absent` belong to `exact`: paths of the map that are streets there, and ways that are not, each with a reason. The script stops when a street of the map is missing there without one. What it found is in `messina_streets.json`, and `messina_ways.json` has the ways of the map behind each line, by its number.
- `corrections` are places that are not any more, or not yet, as the map has them: why, since when it is known, and in `foot` the ways that are for people alone. They win over the map, also over a newer one, and the script stops when it does not find such a way any more.
- A street that a tram of the map runs along is wide enough for two tracks. `trams` are ways that carry it in the game where the real one has a way of its own.
- `levels` give a place heights of its own, in metres of the game, where the measured ones are too coarse: boxes, light paving, and stairs that are painted on the ramp between two boxes.
- `yards` lie below the streets around them, with upright walls: ruins and old churches on the ground of an older city. The recipe has the height of the floor and of the street at each corner. There is a rail along the edge, or with `fence` a low wall with a rail (`wallrail`), and the hole goes down and out again as it likes.
- `walls` are places on streets that would lean from one side to the other, because a street beside them is much lower or higher and the net of heights is too coarse for that. As far as it leans the street becomes a strip of its own, level from side to side, with upright walls and a rail where it is deep. At its ends it meets the ground beside it.
- `banks` are high upright walls between two streets that run side by side, one above the other. Both streets become strips like those of `walls`, level from side to side, and they share the face of the wall. On it stand panels of brick between pillars of lava stone, with a parapet (`bankwall`); at one place it can swing back in a soft hollow with a double stair in it (`bankstair`), and trees can stand at its foot. Nobody walks up that stair: it is there to be seen. At both ends the ground comes down over 10 metres.
- `raised` are terraces above the streets around them, the same as `yards` the other way up: with upright walls, a rail along the edge, and the ground at their foot as high as it was measured. On the sides in `open` one walks in on the level.
- `gardens` have the beds and trees of a garden that the map only has as an outline, and which ways they stand for.
- `paving` are squares with stones of their own: `stone` is light, `slabs` light and dark in turn, `grey` is grey, and `rubber` is the red floor of a playground. `dark` is dark stone, with thin pale lines in it (`inlay`), and `pink` is a promenade with paler bands across it (`stripe`). On a square that is `bare` nothing is strewn about; on the outlines of the list `bare` nothing of the map stands either.
- `painted` give houses the look that somebody has seen: all pieces whose middle lies in one of the `boxes`, in metres of the game. `colour` is one of those in `src/cities/paints.ts`, `tint` one of the usual plasters, `floors` how many floors.
- `stones` are boulders or tetrapods along a stretch of the shore.
- `own` are streets for people alone that the map does not have, like the way of a tram across a square.
- `lava` are ways for people alone that are paved in dark stone.
- `trading` are streets, by their name, where every ground floor has a shop front.
- `joined` are streets with two carriageways that are one street in the game, for people alone, with the tram in the middle: the `ways` of both carriageways, in `along` the line in the middle in metres of the game, and in `half` how far it is from there to the pavement. Where the map has the tracks, that line is the middle between them and not the one between the fronts, so that the rails run straight on from one street to the next. Side streets end in the middle, and what only led from one carriageway to the other is gone.
- `views` are lines of sight that nothing is put into.
- `tarred` means asphalt also in the old town.

Pedestrian streets of the map are in the list `foot` of a sheet: paved from wall to wall, with people but without traffic, parked cars or ways into a yard. Only those who are called drive in there. Where the streets are exact, a square has what the map has: car parks, benches, bins, lamps, kiosks, trees and lawns, and besides that only benches along its open edges. Fountains and statues of the map are put up everywhere. What the map draws as a building and is none, like a monument or a tank, does not become a house, and the script lists it. A tree in the way of a street stands at the edge of its pavement.
- `paved` are ways that are not streets here, because they cross a square that should stay whole.
- `rivers` are outlines of water inside the city. Then there is no coast: the banks are quays, streets that cross the water become bridges at the level of the quays, and houses may stand right beside the water. In the map this is `calm`.
- `gables` makes narrow houses that look at their street with a gable, in steps or in curves.
- `exact` are outlines in which the streets stay as they are: dead ends, both carriageways of an avenue with the strip between them, junctions close to each other. Outside of them they are made simpler. An avenue has to lie in one with its whole length. A city with such outlines may have junctions of up to six roads and with sharp angles everywhere.
- `measured` says whose heights of houses these are.
- `sheets` divides the map into several files. The ground becomes a little softer there, because no slope may be too steep for a hole, and long quays are divided into several blocks.
- `across` are places from where a line goes from the closest junction to the water, so that a quay is not one long block. `offing` is the border out on the water, in metres of the game, from the point in the north where it leaves the land to the one in the south where it comes back. It takes the place of the whole way along the shore and is drawn as a smooth curve. That of Messina runs about 400 metres off the arm of land and 300 metres off the northern shore.
- `wider` adds so many metres of real city in the `west` and the `north`, only to be looked at: the border stays where it is. `tests/noview.test.ts` says where the end of the map could be seen.
- `quay` is the height of the quay above the sea, `heights` whose heights these are.

In a city of several files the ground has a height every 7 metres, as in the game, and every street has a bed (`tools/cities/bed.ts`): it is level from one pavement to the other, and along its way it is at most as steep as streets are, or as the whole street was measured. All streets are solved together, so they meet at one height. What differs from the ground beside them goes into a bank behind the pavement. At the end the script says how many streets still lean over, and where: there two of them run close to each other on a steep hill.

The script is TypeScript that Node runs as it is, from 22.18 on. Nothing is downloaded by it. The game takes the file from its own host, and asks nobody else for a map.

For Gent the terrain is the [1 m model of Flanders](https://www.vlaanderen.be/datavindplaats/catalogus/digitaal-hoogtemodel-vlaanderen-ii-dtm-raster-1-m), asked for in degrees (EPSG:4326) from its coverage service. The script reads both.

The game needs clean streets: at most four at a junction, no sharp corners, no dead ends, no short stumps. `graph.ts` makes them so, joins the two carriageways of a wide street, and prints what it had to leave out. On a hill, a block of which less than 28 % is built on becomes green instead of paved. A coast has to run from north to south with the land in the west.

The game itself can do more than that (`Line.free`, see `streets.ts` and `paving.ts`): streets of a map may meet at any angle down to about 9 degrees, five and more of them at one place, and a street may simply end, only as wide as it is (`round`). With more than four streets, or four that do not form a cross, those that point the same way or the opposite way share a green light. Places that lie so close together that fewer than 8 metres of open road are left between their lines are one junction: a small ring, or two streets that meet a third one almost at the same spot. They share one light, stop lines and crossings are only where a street comes in from outside (`Arm.inner` marks the others), and the middle is one surface. `tests/stars.test.ts` has maps with such junctions.

## The tram

```
node tools/cities/transit.ts tools/cities/messina.json tram.json src/cities/messina.json tools/cities/messina_tram.json
```

lays the line of a tram into the streets of a city. It runs after `convert.ts`, every time, and changes nothing but the files of the city: `rails` and `halts` in the sheets, the number of the line as `tram`, and the corners of the streets with rails.

- `tram.json` is an answer of the Overpass API with `out body geom`: `way["railway"="tram"]`, `node["railway"="tram_stop"]` and `relation["route"="tram"]` of the area, one relation for each direction.
- `messina_tram.json` has the stops that are somewhere else now than in the map, under `open` those without a roof, and under `buildings` the stations whose building is one of the map, each with a reason and a date. It wins over the map, also over a newer one.

The tracks do not become streets of their own. They lie in the middle of the streets closest to them, from one end of the streets to the other, and the script stops with the name of the place where there is a gap. Each street says how the tram runs there: `own` with a strip for itself, if the street is wide enough (`HALF.strip`), `shared` in the lane of the cars, `foot` among people, where it goes at walking pace. Sharp corners inside such a street are rounded, never by more than 3 metres. At a junction the track begins its bend earlier the more it turns (`sweep` in `tracks.ts`). The line ends outside of the part that one plays in, so nobody sees a tram turn back.

The strip is paved with setts between low kerbs, with clipped hedges along it and dark masts in the middle. A street for people alone that is at least as wide as `HALF.promenade` has the tracks in the middle in the same way, with planters on both sides of them, and its stops stand right beside the track. Only the tram of the city itself runs there (`straits` in `trams.ts`), with the number of its line on the front. What is different from the real line: where the tracks lie between two carriageways, the game has them in one of the two, there is no platform beside a strip, and the line ends with the streets.

## The buses

```sh
node tools/cities/buses.ts tools/cities/messina.json <timetable> src/cities/messina.json tools/cities/messina_buses.json src/cities/messina_buses.json
```

finds the streets of a city that its bus lines use. It runs after `transit.ts`, every time, because it refers to the streets by their numbers. All that comes from the timetable is in `src/cities/messina_buses.json`: `lines` with their number and how often they run, `ways`, the streets of every line and direction one after the other, and `stops` with their place, street and side. The map has nothing of it, and this file has no shapes of the map. The game brings both together when it loads the city (`Timetable` in `real.ts`).

- `<timetable>` is a folder with a timetable in the GTFS form. It stays outside of the repository.
- `tools/cities/messina_buses.json` names the lines that the game has.

Of each line and direction the game has the most frequent way on a weekday. It is followed along the streets that lie close to it and lead the same way. Streets for people on foot are left out: there, and where the map has no street, the line goes round by the next ones, if that is not far. The script writes down every such place. A line ends where the streets of the map end, or at its terminal in the city. Its bus drives on from there like any other car until nobody sees it.

In such a city `Plan.buses` has the lines, and nothing is made up (`routeOf` in `buses.ts`). The buses are of a kind of their own (`straitbus`) with the number of the line on the front. How many there are is up to the traffic, like anywhere else: which line comes next depends on how often it runs, and two of the same line keep their distance. All buses of a street stop at all of its stops, except where the tram has one.

## Licences

The maps are not under the MIT licence, see [src/cities/LICENCE.md](../src/cities/LICENCE.md). Whoever plays in one is told where it comes from when the run begins, and a line at the lower edge of the screen names the sources all the time.
