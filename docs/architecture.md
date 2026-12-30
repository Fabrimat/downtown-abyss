# Architecture

The game is split in two halves that only meet through small interfaces.

```
src/core      random numbers and maths
src/sim       the whole game, without drawing, sound or input devices
src/render    draws a running game with three.js
src/audio     which sounds are played, when and how loud
src/ui        menus and heads-up display, plain DOM
src/lang      everything there is to read, in every language
src/main.ts   wires everything together and runs the frame loop
src/dev       developer tools, only loaded with ?dev, see tools.md
```

`src/sim` never imports three.js or touches the DOM. It runs in Node, which is how the unit tests and the balance test play whole runs in seconds.

## The world

Everything about the world is a pure function of the seed and a place. It is made in layers, from large to small, and each layer only reads the one above it. All of them are in `src/sim/plan`.

1. `macro.ts` is the plan of the region: a bent lattice of places about 960 m apart, the coast, rivers that run downhill into a lake or the sea, main roads and railways between the places, and mountains. Neighbours ask the same function about the link they share, so they always agree.
2. `face.ts` fills one field between four links, a *face*. Water comes first, then the railway, then roads along the water, then streets. Streets are made by splitting blocks until they have the size their district likes; each kind of district has its own pattern of size, angle and bend.
3. `net.ts` is the result: a planar net of nodes, lines and blocks. Lines are roads, lanes, rails, rivers, shores or mere borders. Every line knows the block on either side.
4. `streets.ts` works out junctions: arms, crossings, lights, and which lane may turn where. `rails.ts` does the same for tracks, switches, buffers and stations. `yards.ts` lays out large stations: a stretch of railway carries a layout, and every track in it is a distance from the middle of that line. `forecourt.ts` fills the open ground around them. `goods.ts` is such a layout for goods: the end of the siding of a container terminal, with cranes and containers instead of platforms.
5. `land.ts` shapes the ground after the plan: beds for water, level ground for roads and rails near it, hills and terraced mountains.
6. `ground.ts` draws streets, banks and squares as flat convex pieces, `fill.ts` decides what stands in a block and along a line, `farm.ts` does the same for open land (crops in rows, orchards, pastures, farmyards and a camp now and then), and `chunk.ts` cuts all that into squares of 56 m.

Some places are not districts but single blocks, or a few of them. They are picked when all streets of a face are there and never move one: `places.ts` picks the quarter of restaurants, the blocks for a petrol station, a supermarket and the like (see below) and the camp site, `civic.ts` everything the public pays for, from the power station to the airfield, and `villages.ts` gives a whole village a character. A village lies across up to four faces, so what it has only once, like the market of a Christmas village, is picked by the `Cutter` with all four in place (`heart()` in `chunk.ts`). Blocks at the sea, those of a port or a ferry, and the one that is kept free stay what they are. A place of `civic.ts` is laid out on a `Plot` (`plot.ts`), a rectangle beside a road with a frame of its own, so its layout is written in metres along the road and away from it. Its ways in from the road are part of the place (`ways` in `PLACES`): the plan only picks a block where they can open onto a road, clear of crossings, and `drives.ts` takes them across the pavement. Inside, the lane from there to where vehicles stand stays free (`tests/entrances.test.ts`). If a block turns out to have no room for its plot, something ordinary is built there.

There are three kinds of power station: the wind farm, the solar field and the nuclear plant. A region of three by three faces has one or two of them, never all three (`stationOf`), and each sends its pylons towards the nearest town. When a part of one goes down, `aftermath.ts` puts out the lights on that side, street by street, and the notice names the station.

A walled village has one castle and one church. Up to four faces meet in a village, so a face alone cannot say which block gets them. `Cutter.heart()` picks them when the first block of the village is filled: it takes all walled blocks of the site from the faces around it, and `hearts()` in `villages.ts` chooses one close to the middle, better high up, with room for a large castle, or a smaller one if none has. The answer is kept for the whole village and is the same whichever chunk asks first (`tests/castle.test.ts`). The castle is not one model: walls, towers, gatehouse, keep and chapel are things of their own, so it goes piece by piece.

What a wide road is used for is its *profile* (`profile.ts`): lanes for cars, a bus lane, a cycle path, tracks for trams. `macro.ts` chooses one for a whole link, so both fields beside it agree and the width only changes at a place. `half` is always the distance from the middle to the kerb. Whoever paints, builds or drives asks the profile where a lane is. `tracks.ts` works out where trams go: a curve between any two roads with tracks at a junction, and a switch and buffers where only one road has them. `tramway.ts` hangs the wire over exactly those tracks.

`plan.ts` keeps the faces in memory. It builds them ahead in small steps, a few milliseconds per frame, and forgets those far away. They come back the same. Only `+ - * /` and square roots are used for the plan, because those give the same result on every device.

A finished face is looked over by `check.ts`: slivers, stumps of roads, corners too sharp to drive, lines that cross, water that touches anything but a shore. About one face in a thousand fails and is drawn again, each time with calmer lines. The check only looks at the face itself, so the result never depends on where somebody came from.

`tests/farm.test.ts` holds the least that has to stand in every kind of area: how many things in a square, how many squares may be nearly bare, and how many meals there are for a small, a middle and a large hole. A new area needs a line there.

Some faces keep a round place free (`Face.room`), for something unique that may stand there one day.

`atlas.ts` is the surveyor for the map. It has a plan of its own and returns outlines: areas, lines, contours, names and stations.

`archetypes.ts` lists every kind of object with its size, category and the hole radius it needs.

`world.ts` keeps the chunks around the hole loaded, closest first and at most one per step, so generation never causes a long frame. Chunks also load when the camera could see them soon, because a tower shows long before the ground it stands on. Objects are pooled. A chunk that is unloaded and comes back remembers what was eaten; the last 600 visited chunks are kept in memory as bit sets.

`animals.ts` moves what lives and works on the fields. The plan gives an animal or a machine a distance it may go from its place (`Item.roam`), measured to the nearest road, water and building. It never goes further, so it needs to know nothing about them, and it is never more than 34 m from the chunk it belongs to. A machine has a round (`Item.round`, `rounds.ts`): up one row, a half circle on the headland, and down another row, always forwards. `farm.ts` looks for the longest one there is room for and takes away the crops that the machine would drive over. The machine on a landfill has a round of its own (`compact` in `civic.ts`), and nothing else is put on that ground. Where there is no room to turn it stands still.

Whoever changes what the plan builds has to raise `WORLD` in `save.ts`. The title screen then says once that known city names lead to new cities, and records from any other version of the city, older or newer, say that they are from another map.

## The land

`Terrain` in `terrain.ts` is what the rest of the game knows about the ground, and `Land` is the one that is played on.

- `height(x, z)` is the smooth design.
- `ground(x, z)` is what everybody uses: `height` at nodes 7 m apart, flat in between, two triangles to a square. The ground meshes consist of exactly these triangles, and shaders do the same arithmetic on a texture of nodes.
- `surface(x, z)` is the ground, or the water where that is higher, or a bridge or quay above it. The hole, the camera and all objects stand on it.
- The simulation is flat: `y` of an object is its height above `surface` right there. `Obj.lean` says how far it lies along the slope instead of standing upright. Only `stage.ts`, `view.ts` and the camera add the height of the land.
- Nothing may be steeper than `STEEPEST`.

Open water is wherever the ground is lower than `WATER`. There is no outline to keep in step with anything: the shader compares the two for every pixel. Quays are walls, natural shores and river banks are slopes.

High up the camera pulls back and looks further towards the horizon (`climb` in `lens.ts`), so that height can be seen. The lens walks along its lines of sight to find out which chunks are in the picture, because on a mountain that is no longer a simple rectangle.

## Businesses

A business is not an object of its own but a part of its building (`Obj.fronts`), so it comes down with it. `trades.ts` lists the kinds with their colours, what hangs over the window, what stands on the pavement and whether they are open at night. `SHOPFRONTS` says where in a building there is room for one, `chance` how many ground floors of a district have one, and `choose` picks the kind: by the district, by the theme of the street if it has one, and never the same as next door. All luck comes from the place, so a new kind changes nothing else in the city.

`Lot.open` in `fill.ts` opens them while the buildings are placed, and hands their doorsteps on to `fillLine`, which puts tables, crates and guests in front and keeps the door free.

`render/fronts.ts` draws all of them in one draw call. There is one model with everything a front can have, and the shader folds away what a kind does without. Symbols, window pictures and names are painted once into one picture by `signs.ts`, again when the language changes. A new kind needs a row in `trades.ts`, a place in `MIXES`, a symbol in `signs.ts` and three names in every language file.

Places with a building of their own are another matter. `places.ts` gives a town a quarter full of restaurants (the area `food`) and picks single blocks for a petrol station, a supermarket, a retail park, a cinema or a market square (`Block.use`). `errands.ts` lays those out with `Plot`, which only places a thing inside its block and clear of everything, and paints the ground under it. Restaurants of a district come from `eats.ts`, their names from `eateries.ts` and `src/lang`. What stands on a square or before an ice cream kiosk only in one season is in `seasonal.ts`.

A restaurant is known from above by its colours, its awnings and its terrace: roofs are normal roofs. Only a few places have a large sign, a figure on posts above the door or a board beside a car park (`FIGURE` in `eateries.ts`, shapes in `render/models/figures.ts`). `places.ts` marks the blocks that may have one: a retail park, one block of a quarter and a few others far from these. Such a sign is a thing of its own that always follows its building in the list of a chunk (`Item.on`). In the world it is `State.Aloft` and tied to its building by `base` and `top`: nothing takes it while the building stands, and when that goes, `Bodies.topple` lets it fall over the front.

Every place that cars use has a way in from the road. `Plot.drive` in `errands.ts` asks `drives.ts` for a free piece of the kerb, away from crossings and stops, and `ground.ts` paints it across the pavement: the kerb is lowered, a row of white blocks marks the edge, and the ground of the yard runs into the road. `fillLine` keeps lamps, trees and benches out of it. Factories get a plain one from `entrance` in `plot.ts`, and a farm has a gravel track between the house and the barn (`farmyard` in `farm.ts`), also beside a country lane. `tests/drives.test.ts` walks from the road to every parking space.

Whoever lays out a yard also writes down where vehicles stand in it: `Plot.stand` for a space or a place at a pump, `Plot.need` for the building it belongs to, `Plot.post` for a thin post that nothing else knows about. The result is a `Yard` (`plan/stands.ts`), and `Cutter.yard(drive)` returns it. `places(yard, long, wide)` lists the stands that are large enough. Trees that are moved and people who are let out of a corner keep off the stands and the lanes (`clearOf`). `tests/parking.test.ts` drives a car into every stand of six cities and out again, so a new yard that is too narrow fails there.

`carparks.ts` adds small car parks to ordinary blocks (`LOOKS` says where, how many, and what the ground is made of): 6 to 11 spaces, one way in, a sign with a P. How many cars stand there depends on who comes there and on the time of day (`crowds.ts`): the plan puts down the cars of the busiest hour (`Plot.car`), each with a rank, and `World.stand` leaves out those above the share of the hour in which a chunk is loaded. That is out of sight, so nobody sees a car appear or vanish. They come after the fountain or the church in the middle of a square and before the rows of houses, which then keep off them, and their luck comes from the number of the block. `Block.use` stays empty for them, so whoever looks for yards asks `laid()` in `chunk.ts`. Beside a few squares and beaches there is a bay for a coach (`kind` `coach`) with a drive at each end. Cars never use it.

## Places there are few of

Some places are large, stand far apart, and change what is around them once they lose their parts. Each has a file in `plan/` that finds room for it and shapes the ground, one that lays it out, and one in `sim/` for what happens there.

The first is the dam. `plan/dam.ts` looks along the roads of a face with a lake for a spot from which it is not far straight to the shore, and puts the block of land between them down as `Block.dam`. Everything about it is told in a frame of its own: metres along the road, and metres away from it up to the wall. `Land` cuts the gorge out of the ground, `damyard.ts` puts everything in it.

The water has two levels there. `Terrain.pool` is a box in which the level is another one on each side of a line, and `tide(x, z)` answers for every place. The shaders do the same arithmetic. There is one such box at a time, for the dam closest by (`World.regulate`). What falls through the gap is a mesh of its own, `render/torrent.ts`, which gets its shape in the shader. The foam that runs down the gorge is part of the water (`rapids` in `materials.ts`) and gets calmer as `uRun` does.

`Reservoir` in `sim/dam.ts` counts four times a second what is missing from the dam. It keeps nothing of its own that has to be saved: the city remembers what was taken from it, and everything follows from that. So the parts can go in any order and by a hole of any size, no step waits for another one, and a run that is taken up again finds the dam as it was. While the two levels differ, `hold` keeps the hole on its side of the wall.

The second is the amusement park. `plan/funfair.ts` looks for a block at the edge of a town with room for it (`Block.fair`), and `fairground.ts` lays it out. The avenue in the middle is kept free of everything but people, because the big wheel rolls down it once one of its frames is gone. `Funfair` in `sim/funfair.ts` works like `Reservoir`: it looks what is missing, and that decides what the fuse box, the coaster and the wheel do.

The rides turn in the vertex shader (`render/rides.ts`). A model marks which of its parts move with `moving(part, draw)`, the number travels in the upper bits of the byte that says how much a corner glows, above the kits of vehicles, and one uniform tells how far each part has turned. So a ride costs nothing more than any other thing, and it falls into the hole like one. Only the cars of the coaster are moved by the simulation.

The third is the launch site, `plan/launch.ts` and `launchyard.ts`, out in the open country (`Block.pad`). `Launch` in `sim/launch.ts` runs the countdown once the button or both arms of the tower are gone. Where the hole is when it ends decides what happens: right below the rocket the engines blow the hole away, close by the rocket falls over and slides along the broad way that the plan keeps free, and from further away it flies and drops three stages near the hole. The rocket leaves the city when it starts, so a run that is put away does not get a second one. `plan/site.ts` has what the park, the launch site and the stadium share: the search for a block, the frame, and what the way in keeps free.

The fourth is the large shopping centre, `plan/mall.ts` and `mallyard.ts`, beside a main road close to houses (`Block.mall`). The building stands there in pieces: eleven shops, a way in, two ends, and a hall between them whose floor is part of the ground. The glass over the hall lies in six fields, each on two posts. `Shopping` in `sim/mall.ts` looks what is missing: a field comes down without one of its posts or without the shops beside it, the first damage sets off the alarm and the sprinklers, and once most of the shops are gone the rest falls. Its car park is a yard like that of a supermarket, so cars from the road turn in, park and drive on, until `Visits.shut` says that the alarm rings there. The sale and the water are not saved with a run.

The fifth is the stadium, `plan/stadium.ts` and `stadiumyard.ts`, close to the houses (`Block.arena`). A city plays one sport, `sportOf`: football, athletics, baseball or ice hockey. The site, the car park and the gates are the same for all, `GROUNDS` has what differs: stands, masts, what stands on the field, and how one gets out. `Match` in `sim/stadium.ts` looks four times a second what is missing, for as long as the hole is nearby, and what the players do is in `sim/sports`: `play.ts` for all of them, `goals.ts` for football and ice hockey, `athletics.ts` and `baseball.ts`. The third ball, puck or javelin down the hole ends the match, and so does a lost goal, a second dark mast or a large hole that stays on the pitch: then everybody goes home in order. A part of the stands that goes down sends them running. The players and the ball are not in the city's list of loose things, because no chunk keeps them: `Match.near` has them, and `Game.capture` looks there as well.

A full sector of the stands is one thing to draw. The people in it are a moving part of its model, and the vertex shader lets each of them bob, jump, get up when the wave comes round, or be gone (`fanAt` in `rides.ts`). Those who are seen walking home come out of the doors at the ends of two stands (`doors` in `GROUNDS`) with `People.emerge` and follow a way through the gates to the road with `People.lead`. The digits of the board are parts of its model too, and the shader folds away the strokes that are not lit.

The Department lives in the city as well. `plan/offices.ts` finds a place for a motor pool, a heliport and a cork foundry, each in a town of its own, and for the headquarters in the largest one (`Block.office`), and `officeyard.ts` lays them out. The headquarters stand on a paved square among the towers and are higher than all of them, but not by much more: the camera of a hole that can swallow them is about 90 m up, and nobody would ever see the top. Every city has all four. `Department` in `sim/department.ts` looks what is missing, and unlike the other places it is kept with the run: whoever closed an office far away must not find it open again, so `World.arrived` takes the building out of every chunk that has forgotten it. `Game.weaken` tells the crews, the services and the airlift what they have lost. Once all four buildings of the headquarters are gone nobody hunts the hole any more, attention stays at zero, and after a few seconds `Game.verdict` stops the run with a question: end it as complete, or go on. `Game.settle` takes the answer, which is asked for once.

These places are to be found, not listed. `plan/finds.ts` names them in `FINDS`. Until one has been visited in any run (`Feats.areas`, which is saved already), the city map draws it as fields, within `RUMOUR` metres it puts a question mark there, and the page "Sights", which opens from the records, shows a silhouette and a hint. `guide()` picks the roads that lead towards one and gives them a brown sign with an arrow, on the right for those who drive that way. A new place needs a line in `FINDS` and `sightOf()`, its texts under `finds` in both languages, and the count for its fate in `FATE` in `ui/pages.ts`.

What happens at most of them is larger than the picture around a small hole. So each of those says with `show()` from how far away one sees it as a whole, `Game.spectacle` takes the largest of them, and the camera goes back that far and comes in again afterwards (`Lens.event`). Lower picture qualities go less far, a small hole keeps a camera it can still be found with, and with reduced motion the camera stays where it is.

The plan chooses these places while a region is being made, when a crossing at its edge may still grow because the region behind it is not there yet. `always` in `drives.ts` keeps their ways in so far from such crossings that the choice does not depend on which region came first (`tests/order.test.ts`).

## Harbours and shores

A port belongs to a link between two sites, one on land and one at sea. `Macro.quay` gives its frame: a place on the coast, the direction along the quay and the direction out to sea. `face.ts` draws 300 m of straight quay with two piers into each of the two faces that share the link, and a line that ends the harbour where its quay does.

`plan/port.ts` lists everything that a port consists of, in that frame: container piers with their cranes and ships, the ferry pier, the fishing pier, the marina, the harbour office and the breakwater. It is a list of wishes. The block a thing falls into places it on land (`pier()` in `fill.ts`), `fillWater` in `afloat.ts` puts the rest on the water, and both leave out what does not fit. So every chunk gives the same answer, and a river mouth only costs the things that would stand in it.

Vehicles get into a yard through a `Drive`, see `plan/drives.ts`: a lowered kerb, asphalt across the pavement, and an aisle inside that stays free. `plan/gates.ts` leaves them in a harbour. A container terminal has one on its land side, and its aisle runs past the sheds, along every row of containers and into the goods yard without crossing a track. A second one leads around the buffers where the street has room for it. Each container pier and the fishing pier have a gate in the road along the quay with a lane out to their end, and every other block of a harbour has a `depot`: a lane with two or three docks beside it where there is room, or else only a lane straight in with lorries beside it. At a ferry the street ends in a turning circle, and its drive goes straight on to the lanes where cars wait. `tests/gates.test.ts` walks all of these ways in many cities.

Car ferries come close to a quay. All other boats keep a circle around them free, which no berth allows. `plan/ferries.ts` decides which two berths a route joins and how it gets round the land between them, `ferries.ts` where its ship is at any time, and `carferries.ts` puts the ship there while the place is in reach. A ship follows its route and nothing else, stops for whatever is in front of it, and appears and disappears only out of sight. It does not sail over anybody: it brakes as hard as it has to, sounds its horn while it waits, and boats in its way leave to the side. When the way stays blocked for more than a minute at sea it goes back with everybody aboard and sets out again from there. At a berth it waits until it can leave. Once the ship or the link span of a berth is eaten the route is closed, for good.

`boarding.ts` takes everybody from the pier into the ship and back. Those who go aboard belong to the plan and are lent (`World.lend`), so they wait there again for the next sailing. Those who come ashore are new, and become ordinary traffic and walkers where the road begins.

Fishing villages are small sites near a crossing of the coast, beaches are strips of land between a shore and the road along it. What stands on a beach all year is part of the plan. Parasols and towels come with the season (`bathe()` in `seasonal.ts`): two things for every place, whatever the season, so that eaten ones keep their numbers.

## Where a run begins

`birthplace()` in `game.ts` finds a pavement corner at a busy junction near the middle of the map. `cradle.ts` then looks around it for the closest place with nothing over the opening or at its rim: off the road, on level ground, clear of all that the plan and any season put there. It never asks what the weather or the hour is, so a city has one such place. Only if there is none within 24 m are a few small things left out there, written down like things that were eaten. Nobody walks within 8 m of the hole when the streets are filled for the first time, and `breakfast()` leaves a trail of rubbish a few steps away, on whichever side has room for it. A run that goes on begins where it was. Behind the title page the game plays by itself, and waits three seconds before it sets out.

## A step of the simulation

`Game.update(dt, x, z)` in `game.ts` runs, in order: moving the hole, streaming, trains, traffic, pedestrians, boats and birds, the Department's crews (mixers in `crews.ts`, everything on a cable in `airlift.ts`), the emergency services (`services.ts`), the survey crawler (`field.ts`), the harbour tender (`tender.ts`) and the inspection (`inspection.ts`), capturing what stands over the opening, falling bodies, the chain timer, hunger and attention, events. What differs between the [game modes](modes.md) is asked from `game.rules`: without hunger it stays at 100, and mutations that only save food are not offered.

Falling objects are handled by `bodies.ts`, a small rigid body solver for at most 110 boxes. Each box has eight corners that collide with a ground plane with a round opening, so tipping over the rim needs no special case: corners above the opening are not supported. Once the middle of something edible is over the opening it is caught and travels with the hole, however fast that moves.

Long things that lie on the ground go down piece by piece (`slices.ts`). A platform is one object until the hole reaches an end of it. Then it is replaced by its pieces: those over the hole become bodies, the others stand there until the hole gets to them. The first piece that is eaten counts for the whole thing, and all of them together are worth as much as it would have been. To the city the thing is gone, so what is left of it does not come back once the hole has been away.

Cars follow the curved middle line of their lane, queue, choose turns allowed from their lane, and enter a crossing only on green and when there is room behind it. The phase of a traffic light is a function of time (`signals.ts`), so nothing needs to be stored for it, except whether it still stands. A light belongs to one approach of a junction. Where it was swallowed, drivers on that approach have to look for themselves, and some do not. A crash holds both vehicles for some seconds and then lets them go one after the other, so every junction clears by itself.

Vehicles move sideways only by steering. `steering.ts` knows nothing about roads and cars, so anything on wheels can use it:

- **Along a line.** The middle of the vehicle follows its line, and `trail()` turns the nose so that the rear axle only rolls along the body. `veer()` changes the distance to the line (`Drift`) along a curve that fits the wheels and the speed. Both take metres and not seconds, so whoever stands cannot slide: somebody who wants to be further to the side has to roll there.
- **Freely.** `roll()` moves a vehicle along the curve of its front wheels, forward or in reverse. `Turnabout` turns round with it: one curve to the left where the road is wide, three moves with a reverse where it is not.

`traffic.ts` gives every car a `side` where it should be and an `aim` that it steers for, looks along that curve before it drives it (`expect`, `reach`), and shows white lights while `gear` is -1. A car turns round only where the whole way is free, so vans and longer vehicles stay where they are in a narrow street. A siren that stands nose to nose with somebody backs up a little (`retreat`) and tries another way past (`weave`), and so does whoever is left on the wrong side of the road when the siren is off. Only what is hit or pulled may slide. The machines on the fields drive up their rows and back in reverse. `tests/steering.test.ts` follows all vehicles through several cities and fails when one of them slides, or moves against its nose without being in reverse.

What a vehicle pulls is a thing of its own (`Tow` in `towing.ts`). The one in front is an ordinary car of the traffic, and the one behind turns around its hook (`couple` and `pull` in `steering.ts`), so its wheels take a tighter line in a bend and the angle comes and goes with the metres driven. `PULLED` says which kind of the traffic mix stands for which pair and where the hook is: another pair only needs a line there. To everybody else a tow is a `Guest`, like a tram. `tail` and `span` of a car include it, so queues, junctions and level crossings leave room for all of it. Each of the two is eaten, pushed and drawn for itself, and the hook lets go (`unhook`) as soon as one of them falls. A caravan without its car stands on its legs like any car that was left behind. It keeps the name of the pair (`pair` of an `Obj`), and the museum counts both when it goes down. A pair does not turn round in the road and does not turn in at a yard.

Cars turn in at the yards of the plan (`visits.ts`). On a road with a way in some drivers of cars, saloons and taxis choose a free place before they get there. `ways.ts` looks for a way to it: curves and straight pieces that `roll()` can follow, with a reverse where it is needed, and with room for the whole vehicle on every bit of it. It counts every other stand as occupied, and a place is only taken when there is a way out as well. So whoever gets in gets out again, whatever parks beside them. If a car cannot turn round in the lane it goes into its space in reverse.

Lorries do the same at the docks of a harbour. What is different from one kind of place to another stands in `KINDS` of `plan/stands.ts`: who fits in, how much room somebody in it takes, how long they stay, and that a dock is only used in reverse. A lorry that comes out needs a part of the next lane for a moment (`reach()` in `ways.ts`), so its driver also waits for a gap there, and everybody who turns in or comes out lets cyclists on their side go first.

- **One phase after the other**: `come` along the road, `in`, `stay`, `go`. From `in` to `go` the car is on no road (`Car.inside`, `NOWHERE`), and everybody else sees it by its box.
- **Only from its own side of the road**, and back into the same lane, so nobody crosses those who come the other way.
- **Nobody waits long on the road.** With people in front of the way in it stops for a few seconds and then drives on. On the way out it waits behind the pavement for a gap, and after a while somebody on the road lets it in (`lets`). Behind a queue that stands or creeps nobody stops across a way out where somebody waits, because there is nothing to win by it. Cyclists who come past go first. One who stands beside the way out, at a red light, is only in the way when the car would touch them.
- **A place belongs to a visit**, from the choice until the car is back on the road, eaten, pushed away or out of sight. In each yard one car moves at a time.
- **Nobody is in a car that stands in a space.** `riders` is 0 from the moment it stops there until it leaves (`settle`, `board`), so it counts as empty when it is eaten. `Obj.idle` says that the engine is off.
- **At a pump** the driver gets out (`People.attend`) and stands beside the car until it is full, and passengers stay in it. As long as they stand there they do not vanish without the car. If they run away the car stays there as a thing like any other.
- **One search in each step**, for all cars together (`recall`), and a long one takes several steps (`Pilot.step`), so that no step looks at more than some 500 places. Ways are remembered for every place and size of car, and looked at again before somebody takes one.
- **When the hole comes close** the cars in a yard leave if there is a way out, and stay if there is none. Nobody turns in near the hole, when the building or the pump is gone, or when something lies in the way.
- **Where it can be seen it happens more often.** Everybody who passes a yard in the picture, or just beside it, turns in if there is a place, and at a junction the road to such a yard looks better than others (`lure`). Elsewhere only some do, and only so many cars at once. `tests/usual.test.ts` plays five minutes in several cities and counts who is seen turning in.

Vehicles do not drive through each other. Everything on the ground is a `Box` (`boxes.ts`) with the length and width from `archetypes.ts` and its scale, and `depth()` tells for any two of them how far they are inside each other. Three rules in `traffic.ts` use it:

- **The way through a junction belongs to one at a time.** From the moment a car can no longer stop at the line (`over`), everybody else counts on it. `meets()` compares whole vehicles on their ways, so a long one that swings out needs more room.
- **Every driver looks at the road** (`sight`). The way ahead, as far as it takes to stop, has to be clear of any box: cars, wrecks, and the `guests` that others report, such as the crawler and what slides about. Whoever already touches something may only drive out of it. Moving sideways, turning round and new cars ask in the same way.
- **What touches at speed is an accident** (`collide`). It takes somebody who did not look, or something that the hole has thrown. A slow hit stops the car, a fast one takes it along as a loose body and leaves a wreck. A car that cannot get free after a crash becomes a wreck too, and wrecks are pushed aside.

A new kind of vehicle needs its row in `archetypes.ts` and nothing else. Something that moves by itself has to appear among the `guests`.

`services.ts` decides who is needed where: an ambulance for a crash, a fire engine for a burning building, a patrol for a hole with a thick file. It asks `traffic.ts` for a car with a `Duty`, which is an ordinary car with a place to go to. Such a car takes the middle of the road (`squeeze`), may pass a red light when nobody is in its way, and tries another road when a junction stays shut. Everybody who hears it moves to the kerb (`makeWay`), but nobody stands there for longer than `POLITE` seconds, and never right behind a junction, where others still have to get out. The sideways shift of a car is frozen while it is in a junction, because the others count on the way it has chosen.

The crawler and the tender have the same shape: they come from out of sight once the hole has been in the country or on the water for a while, show for about two seconds where they are going to strike, and leave when the file gets thinner. They only aim from inside the picture, and only one of them, the helicopter or the inspection strikes at a time.

The inspection (`inspection.ts`) is their counterpart where there are streets. The inspector is a car with a `Duty` like the patrol. From there it picks a line of the plan in front of the hole, away from junctions, stops, rails and bridges, and closes it with `riser` and `trestle` objects that stand on the ground like everything else, so drivers and people see them by themselves. A driver does not push them aside but turns round or waits (`avoid`). `hold()` keeps the hole back, much as the tape does. One missing piece or enough pulling opens the block, and every block sinks by itself.

Away from the streets level 4 adds a balloon (`lookout.ts`) on a cable of the crawler. It never strikes itself: it follows the hole, slower than that, and once it has seen it for a while it sets `told` in `field.ts` and keeps the file from getting thinner. Trees near the hole hide it (`hides`). It is an object with a height that is in no list of things to eat, so the hole cannot swallow it from below; a gulp under it lets it fall first.

A closed crossing (`quiet.ts`) is no threat but a trade. It answers one question for `people.ts` and `traffic.ts`, `closed(line)`: nobody sets out on such a street, and nobody turns into it who has another way. Nothing stands on the asphalt, the tape hangs above the vehicles, so it cannot cause a jam. A meal in there counts for half in the file.

Buses drive closed lines that the plan lays along larger roads (`plan/buses.ts`), one for each piece of the plan that has room for it. The plan also decides where the stops are, so the street, the map and the drivers agree on them without a word. A bus that is forced off its line looks for the way back. Trains brake for stations and wrecks, and close the level crossings they approach.

### Nothing comes or goes in the picture

`lens.ts` holds the camera: the renderer places its camera with it, and the simulation asks it before anything is added or removed. `World.hidden()` is true for places outside the picture with some room to spare. Cars, people, trains, mixers, the helicopter, party guests and leftovers only appear or disappear there; if there is no hidden spot, nothing is spawned. Things may start in view only out of something visible, such as passengers out of a bus. What the hole takes always goes down through the opening: when the solver is full, the things that have fallen deepest make room, and the rest waits its turn at the rim. Kinds of things that have become too small to matter shrink away gradually while the hole grows, instead of switching off. `tests/popin.test.ts` races through the city, gulping all the way, at several sizes and screen shapes and fails if that rule is broken.

### Nothing inside anything else

There is no physics check of everything against everything. Each way in which two things can end up in one place has its own answer:

- **Placing.** `plan/asunder.ts` goes over a finished chunk and moves trees, tables and street furniture out of walls and out of each other, to the closest free place. It never leaves anything out and never changes the order, because the number of a thing in its chunk is how a saved city remembers that it was eaten. For the same reason a thing stays in the chunk that it was planned in. What stands in the next chunk counts where it was planned, even if it moves as well, so the result does not depend on the order in which chunks are made.
- **Walls.** `solids.ts` is a grid of everything that stands still. The world writes things down as they come and crosses them out as they go. Every cell knows all that is within 1.5 m of it, so one lookup answers what is in the way at a place. People keep the few walls next to them for some steps, go round them on one side and try the other one after a while. Whoever does not get any closer to their aim squeezes through a gap, then goes somewhere else, and after a few aims in vain stops and looks around. Out of the picture they are taken away.
- **Appearing.** Whoever appears, gets off or lands after a fall takes the closest free place (`Solids.free`), or waits for the next try.
- **Letting go.** What the hole pulls may pass through anything. As soon as the hole cannot have it any more, walls hold it and push it out. What has come to rest in a wall slides out of it (`World.ease`), but gives up after some seconds, because between two walls there may be no way out.
- **Each other.** People stand in a row from west to east that is put in order in every step, so looking for neighbours means looking at the next few. Those who are too close step apart, but never onto a road or into a wall. Cars keep apart in `traffic.ts`.

`tests/inside.test.ts` counts pairs by cause: in what the plan has made, and in some minutes of play. `TELL=1` prints the tables.

### People, buses and trains

`people.ts`, `traffic.ts` and `trains.ts` are state machines that meet in `halts.ts`, and the hole may eat any part of them at any moment. Three rules keep that from ever blocking the city:

- **Nothing waits for somebody, only for something that is renewed.** A bus or train with open doors writes the current step number into its halt in every step. If it is swallowed the number goes stale, and whoever was about to board turns back. The queue is a bit mask in which each walker owns one bit and gives it back when they leave, for whatever reason.
- **Every wait has a limit.** Drivers wait for people, wreckage and each other for a few seconds, then creep, squeeze past or turn round. Trains push away what lies on the line, and back out if they cannot.
- **What moves asks what is there now.** Cars look at the list of people on the road in this step, not at reservations made earlier.

People usually cross at the lights. Some are in a hurry, and all of them run when the hole comes close, so some get knocked over. They get up again after a while, or stay down and can be eaten either way. Passengers are only a number on the vehicle (`riders`): they turn into walkers when they get off, and are counted when the vehicle is swallowed.

Who somebody is, is a few numbers on their object, written once and kept for as long as the object lives: `look` for body and clothes, and job, companion (a dog, a pram, a stick, a wheelchair) and thing in hand. `folk.ts` chooses them by the district and the time of day. `Obj.act` says what they are busy with. The plan does the same for its own people in `plan/folk.ts`: they sit on benches and logs, queue at stalls, talk in groups or work the fields, until something frightens them and they become walkers like everybody else.

What walkers do between two corners (stopping for a chat, a shop window or the phone, a look at the hole from a safe distance, a helping hand) takes its luck from a generator of its own, `whim`. The rest of the city must not change because somebody waved. All of that ends at once when the hole comes close, and running away is as fast as ever.

Some have food in their hands. `food.ts` has one table of what each kind of place sells and one of when it is eaten, and `serve()` hands it out after `cast()`: often beside a counter or a table, now and then elsewhere, and never to somebody with both hands full or at work. It has a number of its own, so it goes with nothing that somebody looks like. A new kind of place, such as a shop, only has to name its menu.

Whoever is frightened lets their food fall. Of the others some let go of what they hold when they run, and everybody does who falls or is hit. The thing leaves the hand as a small object of its own that can be eaten. There are never more than `DROPPED` of them, and what is too small to be seen beside the hole stays in the hand.

A train follows a path of lines, and every vehicle is a distance along it. At a junction it picks a way by its own number, so it always decides the same. All switches of a junction are one zone that belongs to one train at a time, and it only enters if there is room for all of it on the other side. Large stations work the same way: the switches at each end are zones, and a train takes the entry together with a free track. The signals show exactly this: green for the train that holds what comes next, red for everybody else. Without its lamp a switch cannot be set, and trains go straight on.

`MAKES` in `trains.ts` lists the kinds of trains with their vehicles, speed and stops. Passengers of a large station come and go by the stairs on the platform, or through the hall at the end of the tracks.

Freight trains are longer, slower and never call at stations. Short ones turn off to the goods yard of a terminal, where they stand for a while at the buffers and go back. Passenger trains keep to the other tracks. Each crate or container is an object of its own that rides on a wagon until something knocks it off. A train that loses a wagon in the middle is cut in two, and the line stays closed while wreckage lies on it.

Trams (`trams.ts`) follow a path of pieces, along a street and through a junction in turn. They wait for the same lights as everybody else. With a green one, and with room for the whole tram behind the junction, a tram lays claim to the ground it will cover there (`Trams.ways`). `mayEnter` in `traffic.ts` lets nobody else drive onto it, and the tram gives every part back as soon as its last vehicle has passed. It never claims anything while it waits, so nobody waits for a tram that waits itself. Where the tracks end, one tram at a time has the switch and the buffers, and drives back from its other end. At a stop, cars and bicycles on that side wait behind it, because people cross their lane to the doors.

`wires.ts` says which parts of the overhead wire hang, and `plan/tramway.ts` where each part begins and ends along the track. A wire falls with its pole and stays down. A hole below it tears it: the piece above the hole falls in, and each end swings down from its pole and is drawn into the hole when that comes closer. Trams choose another way if there is one; if not, they stop before the dead part, clear of the junction, and let everybody out. One that was below it rolls on until it is out of the junction.

### Life on the water

What stays in its place on the water belongs to the plan (`plan/afloat.ts`): jetties, buoys, anglers, water plants and birds, in small cells so that there is something to see everywhere.

What moves is in `boats.ts`. A boat has a course, looks along it a few times per second, and takes the free heading closest to it. Around each boat lies a circle as wide as the boat is long, and it may not touch land, a bridge, anything moored or another circle. So a boat can always turn on the spot and never needs a way back planned in advance. Bridges are too low for everybody and end a stretch of river. Ferries and cargo ships keep to the fairways, a lattice of lanes over the sea that the plan keeps free, one ship to a lane.

What ends up in the water by accident either floats or goes down with bubbles: `buoyancy.ts` says which, and how deep it lies. `flotsam.ts` moves it, and it can still be eaten.

A large ship, 40 m or longer, is one thing like any other: one mark, one name, one opening in front of the hole. It breaks as a platform does when the hole takes a piece of it (`slices.ts`), and then `founder.ts` has the rest. Pieces that still hang together are one wreck. Its broken end goes down first, until it is aground, then the other one, and every piece keeps its place on the line between the two. A bite into a wreck makes two of it. Those aboard jump off and swim. In shallow water the upper decks stay in sight. A ferry that broke on its way goes on into the mud after a while, so that it blocks nobody for ever. All smaller ships go down whole. The middle of a ship at a terminal may lie in the next chunk but one, so whoever looks for things close by also asks `World.liners`.

People can swim, but only do when there is no other way (`swimming.ts`). Whoever has the hole behind and water ahead jumps, drops what is in their hands, swims out of reach, and climbs out at the nearest shore when it is safe. Nobody drowns. Nobody on wheels goes into the water, and neither do animals of the land or anything that drives.

`birds.ts` lets gulls and swans fly up when the hole or a boat comes close, and brings them back to the same spot. They stay items of their chunk all the time. A bird says with its scale what its wings do (`core/wings.ts`): the height how far they are open, the width where they are in their beat. `SHAPE_BODY` takes that message out again, unfolds the wings and stretches the neck of a swan, for the picture and for its shadow. So a bird that sits costs nothing, and hens that run away flutter in the same way. With little motion wings are spread but do not beat.

### Mutations

- `mutations.ts` is the table: name, kind, rarity, one number per level, the line on the card, and optionally `fits`, which looks at a `Situation` and says whether it would do anything here and now. It also deals the cards. Constant numbers such as speed or hunger are folded into `Traits`.
- `organs.ts` is what they do. `Game` calls it at a few fixed moments (moving, gulping, capturing, swallowing, the end of a chain) and does not know single mutations. When something happens that can be seen or heard it reports `hooks.mutation(id, x, z, r)`.
- `gaps.ts` holds up to 12 additional openings: a circle, or a line with round ends. An opening is a `HoleShape` like the hole itself, so the solver in `bodies.ts` needs no special case. A body remembers the opening it went into, and the opening stays until everything in it is out of sight.
- Nobody has to take one. `Game.cards` says whether new levels deal any (a setting for new runs, a switch in the pause menu for the one that is on), `decline()` puts the cards on the table back, `without` counts what was left out and `pure` stays true until the first one is worn.

`rules.ts` holds the formulas for growth, hunger, chains, levels and attention. `larder.ts` knows how much there is to eat around the hole, which hunger follows, and where the next town is. See [tuning.md](tuning.md).

## Drawing

The simulation reports to a `Stage` (chunk added, object moved, object removed) and `render/stage.ts` mirrors that into GPU buffers.

- One `InstancedMesh` per kind of object, all sharing one patched Lambert material. Window grids, night lights, skin tones and the darkening towards the ground are computed in the shader, so there are no textures.
- One mesh per chunk for the ground. Pavements, lanes, crossings, water and grass are drawn by the shader. The opening is cut out of the ground by discarding pixels, and the shaft below is real geometry. Additional openings work the same way: `openings.ts` passes them to the shader as a fixed set of uniforms, with a count that skips the loop when there are none, and draws all their shafts in one instanced call. Each lies at the height of the land under it, and is cut out of the sheet of water as well.
- `drape.ts` cuts the flat drawing of a chunk along the triangles of the land, so all layers stay a fixed distance apart on any slope. That distance is far too small for the depth buffer once the camera is high up, so the shader also moves each layer a fixed step towards the camera, in depth only (`LAYERED` in `materials.ts`). The order is the list `LAYER` in `sim/plan/ground.ts`. Two surfaces that look different must never share a layer where they can overlap: `tests/layers.test.ts` looks for that. The ground is drawn after everything solid that stands on it, and in the reverse of the order it was laid in, so roughly from its top layer down, because every pixel that something else hides already is one the card does not have to paint.
- Each instance carries the height and slope of the land below it. Buildings on a slope stand on a foundation: the shader pulls their lowest vertices down to the lowest corner of the plot.
- Long and high things that stand still, such as masts, signs, boards and shelters, come apart in the hole (`breaking.ts`), and that is only drawing: for the simulation a street lamp stays one body, which is counted once. While it tips over the rim its instance leaves the stage and its parts are drawn in its place: each one hangs in the air for a moment, goes to a side of its own and turns its own way. If the hole is thrown away from under it before its middle is below the ground, the parts go and the whole one is back, and so it is if it still rests on the rim when its parts are gone. They are cut from the model itself by `saw.ts` along the bounds listed in `joints.ts`, once for each kind, a millisecond per picture and before it is needed. There is a fixed number of parts for each quality level. Where not all parts of a thing find room, or its kind is not ready yet, it falls as a whole: no picture waits for the saw. A new kind needs one row in `joints.ts`, and `tests/breaking.test.ts` checks that the row still fits the model.
- `relief.ts` keeps the nodes around the camera in a small texture, for what is laid over the ground: decals, the ring, the lip of the shaft and the water. What can be seen is there at once, the rest follows tile by tile when its streets are known.
- Cranes work in the vertex shader. Each corner of a model carries the number of the moving part it belongs to, see `MOVES` in `models/parts.ts` and `Geo.moving`, and `SHAPE_BODY` in `season.ts` moves those parts by the clock, for the picture and for its shadow. The simulation knows nothing of it: a crane has the same size and falls the same way whatever it does. Each starts at a time of its own, taken from its exact size.
- `steady.ts` keeps the real shadows still. The light moves in whole texels along the axes of the shadow map, and the filter does not use the noise of three.js, which is fixed to the screen. Without both, walls and plinths that are half in the shadow flicker with every step of the camera.
- Nothing may flicker because two faces share a plane. `tests/flush.test.ts` looks at every model, `tests/touch.test.ts` at things next to each other in the built city, `tests/lie.test.ts` at the layers of the ground and the soft patches. Leave at least 2 cm between two faces of different colours, and nothing flat in the lowest centimetres above the ground, where the soft patches lie. `e2e/flicker.spec.ts` shows it in pictures.
- Behind the title, and after a run, `main.ts` works a little in every picture on the plan of the city where the next run will begin. Its start then only has to build what can be seen.
- `water.ts` is one sheet of rings around the hole for all open water in view. It sinks towards the hole, and what floats goes with it. Water can fill the whole picture, so the two lower levels of quality use a lighter version with one layer of waves and no shadows. Phones start with it.
- Two instanced batches of ground decals, small and bending ones, for contact shadows, light pools, cement, warnings and scars. `footprint.ts` reads from each model how round it is and how much of its plot it covers, and the soft patch follows, so nobody keeps a list of round things.
- A building opens in front of the hole only when it really covers it. `curtain.ts` follows rays from the camera to a few places in the hole, now and a moment ahead, through a coarse grid of heights of each model. Once enough of the hole is covered, the things that cover it open within a quarter of a second, and they close soon after; what stands beside or behind the hole, or covers only the ground near it, stays solid. A large hole has to be covered more before that happens, and gets a narrower rim. How much of the hole is covered also decides how large the opening is: at a corner it is hardly wider than the hole. That goes for everything that is drawn, trains, buses and ships as well. A dozen things can be open at once, and the shader finds them by their place. The opening itself is a round porthole cut in the shader of the city, which needs no sorting, no transparency and no further draw call: `cutShare` says how much of a place is gone, with soft edges, and `sieve` turns that into fine dots. It has the same size in the picture at any height. What reaches up to the camera is left out as a whole, whether it covers the hole or not: a cut through a tower would leave half a roof hanging over the street. In things that are open nothing is drawn on the first half of the way to the hole, with a short step at the end, because a wide one turns a tower into a veil. The camera itself knows nothing of buildings and may pass through a tower: that keeps it calm along a row of houses. Shadows have a material of their own and stay whole. The other openings have a smaller porthole, see `GAP_CITY`. `tests/view.test.ts` drives holes past towers, through yards and along platforms, sends rays through the models and fails if the hole is hidden, or if much is open that need not be. It repeats the rule of the shader, so change both together; the numbers of the rule stand only in `PORT`. `veil.ts` measures from each model how large a hole it can hide: lamps, signs, people and other thin or small things always stay whole. Narrow things such as trees are often the next bite, so they turn into a fine screen instead of vanishing. Narrow but long ones, such as the roof of a platform, open like a building.

People are drawn apart from everything else:

- `gait.ts` works out all movements once at the start, as a table of turns for 17 bones that the vertex shader reads from a texture. No bones are moved by the processor. `tailor.ts` builds bodies, hair, clothes and things to hold from a few shapes, and `wardrobe.ts` turns a number, a job and an age into a choice of those with colours.
- Who somebody is and what they wear are kept apart. Gender expression (woman, man, either), skin tone, hair, a covered head, beard, glasses, build and face each come from a number of their own (`hash01` with its own salt), never from the generator that picks clothes. So neither the job nor the place can lean any of them one way. Clothes come from a second generator that also knows the number of the outfit (`Look.outfit`), and somebody who looks too much like a neighbour changes only that one. `Look.mane` and `Look.cover` say what is on the head by nature, `cap` in `wardrobe.ts` is the only place that decides how it goes with a hat. Hats contain no hair: what is seen below the edge is a small piece of the same kind of hair in `Look.under`, drawn in the place of the left hand. Faces are a few flat patches on the near body, moved a little by two bytes per person in the vertex shader, so they cost no draw call.
- `figures.ts` puts everybody into four instanced batches: people, and what goes along with them (dogs, prams, wheelchairs), each once near and once far. The far figure has less than half the triangles, and `detail` in `quality.ts` says at how many pixels per metre it takes over. There is no allocation per frame.
- `folk.ts` picks the movement from what the simulation says and from how far somebody has really moved since the last picture. The step follows that distance, so feet do not slide, and a change of movement is always blended.
- `stage.ts` still keeps an instance for each person, which is never drawn. It tells how large people are drawn beside the hole, as for all other kinds.

What is worn can be shown on the rim, with a switch in the settings that is off by default: `charms.ts` merges one small model per mutation into at most three meshes, rebuilt only when something is added, and the shader lifts them onto the land. The icons are single paths in `ui/mutations.ts`.

`rehearsal.ts` draws whatever waits hidden, such as the barrier of a level crossing, once before the first picture behind the title. A change of quality makes new shaders, and then they follow one in each picture. Every thing is drawn alone, right before the real picture covers it. Direct3D finishes a program only when it is drawn with for the first time, which stopped the game for up to 0.2 s in the middle of a run.

Coordinates sent to the GPU are relative to an origin that jumps every 1024 m, so precision is the same at any distance. The far edge of the loaded city is hidden by fog in the colour of the sky.

`quality.ts` has four levels that change resolution, shadow size, crowd density, particles and water. In automatic mode the governor steps down after about a second and a half of slow frames, and does not return to a level that turned out too expensive. Each level also has a limit for the pixels of the whole picture, for very large screens. Another level or another window gives the canvas another size, and that empties it. So `View.resize` only takes note, and the size changes right before the next picture. Otherwise the page behind it would be seen for a moment, like a flash.

`picture.ts` asks for the graphics context before the renderer does. The name of the card and the faults that this browser had before decide with which level the automatic mode begins. A context that is lost while the page is visible counts as a fault: the run stops, `ui/gone.ts` covers everything, and if the context comes back the run goes on one level lower. Ten minutes of play take one fault back. That memory has a key of its own in local storage and is not part of a save.

## Seasons

`sim/seasons.ts` turns one number, the year position from 0 to 4, into everything that depends on the season: leaves, blossom, crops, autumn colours, snow, ice, clothes and what drifts through the air. All of it is read off curves that go round without a jump, so a long run passes from one season to the next by itself. The game keeps the result in `world.weather`.

`render/season.ts` copies that into a few uniforms once per frame. The shaders do the rest: which parts of a model are leaves, needles or fruit is part of its geometry, and the bare branches are always inside the crown. No instance and no ground mesh is written again. What people wear is chosen in `suit` (`wardrobe.ts`) when somebody comes into view, on top of the clothes that they would wear on a mild day. Petals, leaves, flakes and fireflies are one instanced batch (`drift.ts`) in a box fitted to the picture. Slush lies on strips along the kerbs. The painter of a chunk lays them out together with the streets (`Tile.drifts`), so they follow every bend, and the ground shader leaves them out while there is no snow.

`snowAt(weather, x, y, z)` is the only answer to "is there snow here", and `SNOW_AT` is the same function for the shaders. Besides the season it knows a height above which there is snow (`weather.snowLine`) and up to two places with a winter of their own (`weather.spots`). Ground, roofs and trees follow. The height is always that of the land: a tower is not a mountain. The snow line goes up in summer and down to the foot of the mountains in winter, and nothing else in the game draws snow.

`Land.still` tells how still some water is: lakes freeze from shore to shore, rivers only along their banks, and the sea not at all. `relief.ts` hands that number to the water shader next to the height of the land. The ice is a part of the water, broken open around the hole. `World.frozen` is the same for the simulation: no boat sets out on a frozen lake, and those that are out stay where they are until spring.

`seasonal.ts` puts picnics, ice cream carts, piles of leaves or snowmen near trees when a chunk loads. They are no part of the plan. In the list of a chunk they come after everything that the plan put there, and their places are the same in every season, because eaten things are remembered by their number. Things only change with the season when their chunk loads again, out of sight. On the title nobody has seen them yet, so `World.redress` swaps them at once.

`tintOf` in `ui/map.ts` gives the colours of the map a touch of the season when it opens.

## The rich light

High and Ultra can be drawn with a better light. It is a switch in the settings (`rich`), off from the start, and only counts when the level was chosen by hand: Automatic never uses it, because nobody has measured yet what it costs on real graphics cards. The code is loaded when it is asked for.

- `surfaces.ts` says what things are made of. `furnish` gives every corner of a model four bytes: roughness, metal, varnish and a pattern such as tiles or leaves. They follow from the category and the colour, so a new model needs nothing. `dress` takes the shader of a material as `materials.ts` wrote it and replaces pieces of it. `undress` gives the old one back. If a piece cannot be found because `materials.ts` has changed, `tests/shaders.test.ts` names it.
- `lustre.ts` draws a picture in steps: the sky into a small cube, twice a second; the pools of all lamps from above; the city into a buffer that knows more than white; dark corners, found from the distances; the glow of what is bright; and the finish. `LEVELS` in `quality.ts` says how much of it a level gets (`light`).
- On Ultra, water and puddles mirror the town as well as the sky. `inPast` in `surfaces.ts` follows the mirrored ray through the picture before this one, which `lustre.ts` keeps at half its size. What is not in that picture cannot be mirrored, so the ray fades out there and the sky takes its place. `light.uWet` says how wet the streets are, and nothing in the game depends on it.
- `shower.ts` lets it rain now and then, only in the rich light. When it rains follows from the seed and the second of the run (`showerAt`), so a run that is taken up again finds the same weather. The simulation knows nothing of it. In the cold it stays dry, because then there is snow. All drops are one draw call. With reduced motion there are fewer of them, they fall slowly, and leave no rings.
- `hours.ts` says how golden the light is at a time of day. At dawn and dusk the sun gets warmer, shadows get bluer, and bright things glow a little more. These are only numbers for shaders that run anyway.
- Behind the title, Ultra blurs what is much nearer or further away than the hole (`uBlur` in `lustre.ts`). In a run everything is sharp, because everything matters there.
- `extras.ts` holds all of this that costs time: how much a level gets (`SPLENDOUR`), and what can be left out by itself (`Extras`), with a limit for pictures per second (`Pace`). The settings have a page for them, `ui/effects.ts`. The limit counts for the plain light as well. Whoever judges how fast a device is gets `Pace.strain` instead of the time between two pictures, or a device that waits on purpose would be taken for a slow one.

It must never leave a broken picture behind:

- All its programs are made and checked while the plain light goes on (`set` and `ready`), those of up to three materials at a time where the browser can do that in the background (`abreast`). The report about frame times says how many seconds it took. Only when every one is good, the materials change over, from one picture to the next.
- A program that fails later, or a first picture of one flat colour, switches it off, and the plain picture is drawn in the same frame. `View.glow` says how it is doing, and the settings show it.
- Before it is tried, a note is left in the memory of `picture.ts`, and taken back after three seconds of pictures. A page that finds such a note begins without it. So does one whose graphics card has stopped.

`meter.ts` shows how long pictures take, and `timing.ts` turns that into the report that can be saved. Both are only loaded when somebody switches them on. The time between two pictures is never shorter than the screen allows, so the time on the graphics card says more, where the browser tells it.

`npm run shots -- light` takes the same places in both lights, next to each other.

## The map

`ui/map.ts` draws the city map on a canvas of its own while the run stands still and the scene is not drawn. Areas, water, streets, rails and contours come as outlines, one sheet per face of the plan, and are painted from the middle outwards, only as many per frame as fit in a few milliseconds. Names, stations, crews and the hole are drawn on top in every frame that changes something. All tiles are given back when the map closes.

A name belongs to the site its district grew around, which is why names stay put while the paper moves. The three dots under it, and the card at the bottom, compare the size of the hole with a short list of what that district has to offer (`FARE` in `atlas.ts`). A chosen destination lives in `main.ts` and is only a point: an arrow with the distance, a flag once it is in view, and it is over when the hole gets there.

## Sound, saving and offline use

The simulation knows nothing about sound. What it announces goes through the hooks in `main.ts`; everything else (engines, bus doors, brakes, trains, bells, birds, the growling stomach) is noticed by `ears.ts`, which looks at the city ten times a second.

- `cues.ts` is the list of all sounds with their level, importance and limits, what every object is made of, and when each loop is heard.
- `director.ts` decides what is really played. Every group has a few places, important sounds take the place of unimportant ones, everything gets quieter while a lot is falling in, and music and ambience step back for the big moments. It has no clock and no chance of its own, so it can be tested.
- `changes.ts` says which of these sounds a mutation makes, at which pitch. Mutations have no recordings of their own.
- `sound.ts` is the only file that touches Web Audio.

Bites get lower with the size of what goes down. The chain does not change them: it adds quiet notes of its own that fit the music. The music is one piece in five layers of the same length that always run together; size, danger and night only change how loud each layer is.

The sounds are in three files in `src/audio/packs`, 2.5 MB together. The effects are fetched a moment after the first picture, the music and the ambience after the first tap. All three are part of the offline copy. Nothing waits for them: until they are there, the game is quiet, and if one cannot be loaded the settings say which.

`tools/sound` makes these files out of recordings, and measures them. It needs Python with numpy and scipy, and ffmpeg. Where the recordings come from is in [sound-credits.md](sound-credits.md).

### Adding a sound

1. Find a CC0 recording and add it to `tools/sound/sources.json`: number, file, author, page, licence and the day you checked it. No other licence.
2. Write a recipe in `tools/sound/effects.py`: a function with the name of the sound that cuts, layers and returns one or more takes. The tool brings all of them to the same loudness.
3. Add a line with the same name to `CUES` in `cues.ts`. Its gain is what makes it loud or quiet in the game.
4. Run `effects.py`, `check.py`, `pack.js` and `credits.py`. With the name of the sound `effects.py` makes only that one, and `pack.js` takes all others as they are now. `record.js` and `judge.py` record a minute of the built game and measure it. The tests fail if a sound has no file, or if all of them get larger than 3.5 MB.
5. Play it with `sound.play('name', where)` from a hook in `main.ts`, or from `ears.ts` if the game does not announce it.

A new object that can be swallowed gets its material in `OF`, a new area its line in `AIR` in `ears.ts`. For traffic there are already `doors`, `air` (brakes of buses and lorries), `horn`, `toot` and `brake`.

`save.ts` stores settings, best runs, totals and the chosen look in local storage. Every field is checked when it is read; damaged data falls back to defaults field by field. The collection of mutations is the list of ids that the permits keep anyway (`feats.mutations`), so it moves to another device with everything else. The collection page skips ids it does not know.

`vite.config.ts` writes a service worker (`sw.template.js`) with the list of files in the build. The list is made from what was built and what is in `public/`, and the build stops if a file in `dist/` is missing from it. Two things stay out of the copy: the pictures in `public/store`, which a browser shows while somebody installs the game, and the maps of real cities, which the worker keeps once somebody has opened them. On the first visit the worker downloads all of them, sounds included, and stores them only when every one has arrived, so there is never half a copy. After that the only requests are for `sw.js` (or `version.json` where workers are not allowed), to find out whether there is a new version. Files in `assets/` carry their content in their name: an update takes those that have not changed from the old copy.

`offline.ts` keeps track of that copy for the line in the settings. At every start the worker counts its files and gets back what the browser has thrown away. A first download that fails is tried again after half a minute, then less and less often. The same file asks for lasting storage after the first run that is worth filing.

It also knows how this browser can install the game: with a window of its own, by hand, or not at all. On Android the title offers it at every visit, until somebody says not now or the game is installed. Everywhere else it is a line in the settings. A browser does not tell a page that the game is installed already, so the installed game leaves a note in the storage that both share.

`update.ts` looks for one at the start, when the game comes back to the front or online, every 15 minutes, and from a button in the settings. The new worker downloads the complete set of files into a cache of its own, checks that page and files carry the same stamp, and waits. On the title screen the page switches at once and reloads one time. During a run it only shows a slip, and switches when the run is over or the player taps it. A failed download leaves the old version untouched, and a version that a reload did not bring is not tried again by itself for ten minutes: the button in the settings says that it is here and starts it. Versions from before `update.ts` are recognised by the name of their cache and moved over by the worker itself.

A run that is cut off, by an update or because the phone dropped the page, can be continued from the title screen. `kept.ts` keeps it beside the save, and `sim/frozen.ts` says what of a run is kept. If it does not fit the version any more, its score goes to the records. The format, and the rules for joining the states of two devices, are in [saving.md](saving.md).

## Permits and progress

`permits.ts` is the list: what each permit asks for, its steps, and how far a save has come. `ledger.ts` watches a run through the hooks in `main.ts`, looks at the game twice a second, and stamps what has been earned. Most goals read the totals of the save plus the counts of the run in progress, so nothing is counted twice. What the totals do not know is kept in `feats`, which is written directly while playing.

The ids, the names in `FEATS` and the steps are on the devices of the players: add new ones, never change or reuse one. A snapshot in `tests/permits.test.ts` guards this. A stamp is never taken back.

`transfer.ts` turns the whole save into a text that can be copied or stored as a file. What comes in goes through the same `parseSave` as the save on the device, so a damaged or foreign text cannot do harm.

## Testing hooks

Opening the page with `?debug` exposes `window.abyss` with the running game and a way to run the simulation ahead. Other parameters, all needing `debug`: `seed=7`, `at=2000,-500` (start position in metres), `mass=300` (start size), `season=winter`, `date=12-24` (the day it is: with Christmas from 10 December to 6 January, without it on all others), `auto` (plays by itself), `fixed` (no automatic quality; `fixed=low` picks the level), `light=1` or `light=0` (with or without the rich light, whatever the settings say), `without=corners,glow,mirror,rain` (leaves these out of it), `pictures=30` (no more than that in a second), `nosw` (no service worker).
