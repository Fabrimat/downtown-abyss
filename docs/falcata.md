# Zona Falcata placement guide

Proposed centres in Messina metres (x east, z south). Turn is the game yaw in degrees, from +z towards +x. Sizes are local width × depth × height at scale 1. Only the last two marks already exist. Check the other anchors against the final blocks and remove displaced filler before placing them.

| Piece | x, z | Turn | Size in metres |
| --- | --- | ---: | --- |
| drydock | 1149, -17 | 277 | 14 × 26 × 7.5 |
| slipway | 1180, -178 | 190 | 8 × 20.1 × 4.29 |
| shiphall | 1324, 105 | 253 | 16 × 24 × 13.7 |
| gantry | 1182, -11 | 277 | 11 × 22 × 23 |
| steelplates | 1250, -77 | 353 | 6 × 3 × 1.44 |
| hullsection | 1275, -74 | 353 | 11.4 × 4 × 7 |
| scaffold | 1274.6, -71 | 353 | 6.8 × 1.4 × 7.6 |
| warehouse | 1240, -130 | 173 | 16 × 12 × 7.5 |
| fence (yard centre) | 1212, -130 | 353 | 4 × 0.2 × 1 |
| basewall | 1420, -304 | 323 | 8 × 0.68 × 2.82 |
| basegate | 1426.55, -299.06 | 323 | 8 × 0.8 × 3.02 |
| basewing | 1460, -367 | 323 | 22 × 9 × 5.9 |
| bastion | 1076, 389 | 43 | 14 × 5 × 7.12 |
| bastion | 1091, 390 | 315 | 14 × 5 × 7.12 |
| sanraineri | 1721.7, -151.4 | 163 | 17 × 17 × 40.7 |
| lettera (round fort and column) | 720.8, -478.3 | 20 | 12 × 12 × 51 |

Keep the dock gate and the low end of the ramp towards the water. Keep all footprints inland and the berth lanes clear. The dock uses raised steps around a floor above grade. The hull is a cross section on blocks. The scaffold falls separately.

For the yard centred at (1212, -130), use fence runs in local coordinates. Place five sections at x = -8, -4, 0, 4, 8 on each of z = ±6.2, omitting the middle section on +z. Turn the ends another 90° and place three sections each at x = ±10.2 and z = -4, 0, 4. Stock the yard with steelplates. Extend the base wall in 8 m steps away from the gate. Base pieces are generic scenery.

## The old fortress in parts

Three pieces follow the outline of the ruins. They stand on level ground and look outwards along their turn.

| Piece | Size in metres | Where |
| --- | --- | --- |
| rampart | 10 × 6.4 × 7 | along an edge, its middle 3.1 m inside the outline |
| rampartgap | 10 × 7.8 × 5.5 | in place of a rampart, about one in four |
| rampartcorner | 8.2 × 8.2 × 7.6 | on an outer corner, its middle 4 m inside, turned between the two edges |

Along an edge that is no multiple of ten metres the pieces may overlap a little. Leave no space between them. The bastion is for a loose ruin elsewhere.

Anchors estimated from the [2013 regional orthophoto](https://map.sitr.regione.sicilia.it/gis/rest/services/ortofoto/ortofoto_2013_25cm_sicilia/MapServer) and the [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) shoreline in the Messina data (ODbL 1.0). The marks use the repository coordinates. No imagery is included.

## The Real Cittadella

Built in the map as it is today: the two pointed bastions of Santo Stefano and San Diego, the walls beside them and the outworks. The demolished half stays demolished. All of it is one entry of `gardens` in `tools/cities/messina.json`, with its beds as the rough meadow and every piece under `stands`. The yard with the parked cars of today is an entry of `paving`.

Three more pieces belong to it:

| Piece | Size in metres | Where |
| --- | --- | --- |
| polveriera | 16 × 16 × 12 | the round powder store at 1211, 414, turn 300 |
| rovina | 16 × 12 × 9 | four in each of the two long buildings without a roof, centres 1093, 435 and 1144.5, 404.5, long side turned 121, made narrower to fit |
| bifora | 10 × 2 × 10 | 1072, 452, turn 231. Where the window really is, is not known |

The walls follow the outlines of OpenStreetMap (ways 160678518 to 160678535), a piece every ten metres or less, 3.1 m inside. Each is made a little higher or lower, wider and turned, higher on the two bastions than on the outworks. Pieces closer than 7.5 m to a street are left out, so Via San Raineri stays free. Bushes and wild flowers are strewn over the meadow for a small hole. The incinerator with its two chimneys is not built.

The landmark is "Real Cittadella": the camera tour goes round the powder store and the buildings near it, not round the walls, which are too long for that.


## The Rigoletto

A car carrier built in 1955, lying off the beach of the fortress since 1980. The game shows it **with its bow standing out of the water**, as in the years before it fell; today the bow lies under water. Bow tip 1200, 573, turn 223, 78 m long. The bow is 18 m off the beach of the game, the rest of the hull runs away from it.

| Model | Size | What |
| --- | --- | --- |
| rigoletto | 10 × 35 × 10 | the bow: forecastle, leaning, and the torn sides behind it, at 1211.6, 585.4 |
| rigopoppa | 13 × 44 × 6 | the rest of the hull at the surface: broken sides, ribs, open holds, bridge and funnel, at 1238.2, 613.9 |
| roundcar | 1.7 × 3.8 × 1.5 | the small round old car: three in the holds, three on the shore beside the bow |

The bow and the hull are two things of their own: to leave the bow out, take its line out of the recipe. Both break and founder like the large ships (`slices.ts`, `founder.ts`). The first bite into the hull makes six more of the old cars pop out of the water (`unload` in `game.ts`). The landmark is "Rigoletto" and belongs to the hull.
