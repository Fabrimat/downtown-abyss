# Maps of real cities

The code of this game is under the MIT licence, also the code in this folder. The other files here are not: the maps, which are all files `*.json` except `messina_buses.json`, and the public transport data in `messina_buses.json`.

The maps contain information from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, which is made available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each map is a database derived from it and is made available under the same licence: you may copy, change and use it, also commercially, as long as you name the source and share your changes to the map under the ODbL.

Heights of Messina: Regione Siciliana, SITR, digital terrain model 2013, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), averaged and measured from the level of the quay.

Heights of the buildings of Messina: Ministero dell'Ambiente e della Sicurezza Energetica, Piano Straordinario di Telerilevamento, LiDAR models of the surface and of the terrain, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), turned into floors.

Heights of Gent: Digitaal Hoogtemodel Vlaanderen II, DTM 1 m. Bron: Digitaal Vlaanderen, [Modellicentie Gratis Hergebruik](https://data.vlaanderen.be/id/licentie/modellicentie-gratis-hergebruik/v1.0), averaged and measured from the level of the quays.

The public transport data of Messina in `messina_buses.json` are not covered by the MIT licence of the code. That file is not one of the maps.

The files `*_around.json` show what lies around the cities. They are made from the same sources with `tools/cities/around.ts`, in simpler shapes.

What was changed: `tools/cities/convert.ts` cuts out a part, joins carriageways outside of the centre, leaves out streets that the game cannot use, cuts buildings into rectangles and guesses the floors where nobody measured and the map does not know them. `tools/cities/transit.ts` lays the tram into the streets and rounds their corners, with the corrections in `tools/cities/messina_tram.json`. `tools/cities/buses.ts` writes down which streets of the map the bus lines use and where they stop. The same files give the same map again.
