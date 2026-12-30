/**
 * Which side of a thing the museum shows first. In the city a thing stands as its street wants it; here
 * it shows whatever it is known by. The models stay as they are: this is only by how much each of them
 * is turned on its pedestal.
 */
import type { PieceKey } from '../museum';

/**
 * A model faces +z, and as it is that side looks at the viewer, a little to the left unless it lies flat. `side` is for
 * whatever is hard to know from its front alone: the long side, with the front to the right of it.
 * `back` and `other` are for models whose telling side is behind, or opposite to `side`.
 */
export const TURN = { front: 0, side: Math.PI / 2, back: Math.PI, other: -Math.PI / 2 } as const;
export type Side = keyof typeof TURN;

const words = (s: string): PieceKey[] => s.trim().split(/\s+/) as PieceKey[];

/** Every piece is in one of these lists, see tests/museum.test.ts. */
export const SHOWN: Record<Side, readonly PieceKey[]> = {
  front: words(`
    person jogger worker reveller
    shoal
    bush flowers bloom tree pine poplar bigtree rock crag log leafpile snowman lilies
    haystack scarecrow trough sprinkler churn beehive wheat corn cabbage pumpkin sunflower vine appletree bale coop barn greenhouse windmill
    can boxes bag cone hydrant bin postbox bench lamp signal sign busstop stopsign cyclesign barrel pallet crate railing planter fountain billboard charger cup paper suitcase
    table picnic beertable menuboard garland pizza doughnut burger gelato taco maki loaf burgersign conesign doughnutsign pizzasign icekiosk chestnuts
    pizzabox hamburger hotdog chips kebab sandwich ringdoughnut apple noodles popcorn drink
    pizzeria bakery cafe gelateria burgerbar kebabhouse sushibar noodlebar taqueria trattoria fishgrill brewery inn farmshop diner
    stall kiosk cornershop parcel supermarket mall fuelroof fuelshop pump priceboard pylon flowerkiosk marketstall xmasstall
    bike car sedan taxi mini estate suv sports cabrio classic pickup electric police motorhome
    straddle harvester
    gate buffers platform points railsignal trammast wirepole tramsign tramshelter tramdeck station terminus
    container containers buoy post mole lighthouse beacon ferryhall harbourmaster bollard fishhall icehouse smokehouse fishhut netrack nets pots fishbox boatlift crane boxbay ferryflap
    parasol towel deckchair beachhut lifeguard beachbar sandcastle volleynet surfboards beachball driftwood
    campfire backpack washline bigtent awning campbar coolbox gasbottle grill pitchsign powerpost reception washhouse
    trampoline swing hedge shed cabin house villa rowhouse slab stilthouse
    timberhouse townwall walltower towngate belfry well chalet woodpile maypole cheesestand pretzelcart pretzel gingerhouse yuletree giftpile gift candycane cocoastand nutcracker
    gazebo warehouse factory chimney tank office tower spire cinema
    turbinehall coolingtower powerpylon transformer solarpanel windturbine trashheap compactor shellhouse scaffold sitehut fence bricks sandpile hospital policestation firehouse prisonwall prisongate watchpost cellblock school playtower goal football grandstand floodlight scoreboard grave crypt ghost controltower hangar lightplane windsock
    damwall buttress damblock powerhouse winchhouse sirenmast steeple
    fairgate ticketbooth fairstall balloonstand carousel droptower coaster coasterpost ferriswheel wheelframe fusebox
    rocket rocketstage launcharm launchtower fueltank launchbutton launchboard bunker assemblyhall rocketcarrier radardish spyglass
    lid stake parksign roadpost routesign roadpier signbridge tollgate servicehouse grillhall grillwing roadmast
    stand stadiummast matchboard stadiumgate matchball
    puck finisharch cauldron highbar padwall foulpole dugout rinkboard hockeygoal hallroof hallcorner
    courtball courthoop tennisball goalfork tennisnet umpirechair
    penguin parrot zoofence zoosign zoowall zoomural zooservice zoogate birdhouse
    woolball woolroof cuckoohouse domino prideboard pancake tallgnome gnome topsyhouse tinymuseum
    fashionshop toyshop soundshop gardenshop stockroom mallgate mallend glassroof glasspost mallfountain saleboard podium palmpot clothesrack
    motorhall helihangar corkworks bigcork guardhut flagpole bigstamp hqwing hqarchive hqtower sightsign meteorite
    official riser trestle zonepost balloon
    ufo alien
    wokdish starpost cardrocket stargazer moonlantern broomrack
    basketball banner hoop weights inverter solarrow visitors roundtower stonehouse keep reactor`),
  side: words(`
    gazer farmer
    crimson crimsoncar escalator
    roadspan crashrail jersey
    hen cow sheep pig horse gull swan dolphin whale reindeer
    statue tool pizzaslice cheesewheel icecart trolley shopping
    cycle familybike cargobike racer scooter motorbike cruiser delivery
    caravan campervan tourer minibus coach schoolbus bus ambulance
    van truck tractor trailer postvan icevan mover tipper tanker transporter refuse sweeper plough towtruck engine excavator stacker
    loco carriage gravy flatcar express expresscar railcar railcoach steamer oldcoach boxcar tankcar hopper shunter railcrane oldtram tramcab tramcar worktram tramwire
    boat barge jetty rowboat pedalo sailboat tug trawler ferry freighter gantry containership quaycrane yardcrane carferry cradle pontoon yacht canoe
    church onionchurch sleigh tent
    towercrane coastercar swingship fuelhose
    javelin baseball icemachine gridball yarn frypan
    elephant giraffe lion zebra kangaroo flamingo
    mixer chopper carrier crawler tender
    goldwagon
    chapel`),
  back: words('phone croissant stadiumwall hallwall'),
  other: words('foodtruck silo stairs linkspan'),
};

const turns = new Map<string, number>((Object.keys(SHOWN) as Side[]).flatMap((side) => SHOWN[side].map((key) => [key, TURN[side]] as const)));

/**
 * What lies flat would show only its edge: one looks down on these from higher up, and straight from
 * the front, because from up there a pedestal at an angle seems to tilt.
 */
export const FLAT: readonly PieceKey[] = words('pretzel pizza pizzaslice pizzabox doughnut ringdoughnut croissant picnic towel lid lilies shoal sunflower canoe tramdeck');

const flat = new Set<string>(FLAT);

/** How far above a thing the eye is, as an angle. */
export const above = (key: string): number => (flat.has(key) ? 0.75 : 0.36);

/** Everything else is seen a little from the side. */
export const aslant = (key: string): number => (flat.has(key) ? 0 : -0.62);

/** By how much a thing is turned before anybody touches it. */
export const facing = (key: string): number => turns.get(key) ?? 0;
