/** Everything the Department of Subsidence has to say. */
import type { Aftermath } from '../sim/aftermath';
import type { CityEvent } from '../sim/game';
import type { FieldEvent } from '../sim/field';
import type { PlugEvent } from '../sim/tender';
import type { Area } from '../sim/plan/face';
import type { Season } from '../sim/seasons';

export const SEASON_NAME: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };

export const SEASON_TEXT: Record<Season, [title: string, note: string]> = {
  spring: ['Spring', 'Everything is opening up. So are you'],
  summer: ['Summer', 'The whole city is outside. Bring a cone'],
  autumn: ['Autumn', 'Things are coming down by themselves'],
  winter: ['Winter', 'The lakes are frozen. Holes can skate'],
};

export const DISTRICT_TEXT: Record<Area, [title: string, note: string]> = {
  suburbs: ['Suburbs', 'Quiet streets, well fed bins'],
  oldtown: ['Old Town', 'Charming. Structurally optimistic'],
  park: ['The Park', 'Please keep off the grass'],
  downtown: ['Downtown', 'High rents, deep foundations'],
  harbour: ['Harbour', 'Contains containers'],
  industrial: ['Works', 'Hard hats will not help'],
  mountain: ['Mountains', 'What goes up may roll down'],
  village: ['Village', 'Everybody knows everybody. For now'],
  fields: ['Farmland', 'Somebody has already dug here'],
  meadow: ['Meadows', 'Nothing to see, and plenty of it'],
  forest: ['Woods', 'If a tree falls, you were probably there'],
  shore: ['The shore', 'Mind the edge. It minds you'],
  beach: ['The beach', 'Sand gets everywhere. So do you'],
  fishing: ['Fishing village', 'The catch of the day is the village'],
  food: ['Food quarter', 'Eat where the locals eat. Then the locals'],
  camping: ['Camp site', 'Quiet hours from ten. Pitches from one bite'],
  water: ['Open water', 'Deeper than you, so far'],
};

export const EVENT_TEXT: Record<CityEvent, [title: string, note: string]> = {
  rush: ['Rush hour', 'Everyone is late. Some will be later'],
  party: ['Street party', 'Bring a dish. Or be one'],
  gravy: ['The gravy train', 'It exists, and it is on the tracks now'],
};

export const arrivedText = (name: string): [title: string, note: string] => ['You have arrived', `${name}. The Department would rather you had not`];

export const PATROL_TEXT: [title: string, note: string] = ['Police', 'Nothing to see here, they say, and look at you'];
export const FIRE_TEXT: [title: string, note: string] = ['Fire reported', 'Give way to the engine, or roll over the flames yourself'];

/** What the city misses. */
export const AFTERMATH_TEXT: Readonly<Record<Aftermath, [title: string, note: string]>> = {
  blackout: ['Power cut', 'The lights are out. Traffic will have to be polite'],
  police: ['Police station closed', 'Please report the missing police station to the police station'],
  engine: ['Fire station closed', 'Fires will have to go out by themselves for a while'],
  ambulance: ['Hospital has moved', 'Mostly downwards. Plasters are sold out'],
  jailbreak: ['Jailbreak', 'Several gentlemen in stripes are in a hurry'],
};

/** What the survey crawler does, for those steps that need words. */
export const FIELD_TEXT: Partial<Record<FieldEvent, [title: string, note: string]>> = {
  come: ['Survey crawler', 'No road, no problem. It has stakes with it'],
  mark: ['Site survey', 'Leave the circle before the stakes arrive'],
  taped: ['Taped off', 'Swallow a stake and the tape comes off'],
  cut: ['Site reopened', 'One stake is missing'],
  torn: ['The tape gave way', 'A stake would have been quicker'],
  empty: ['Out of stakes', 'The crawler goes home for more'],
};

/** And the harbour tender. */
export const PLUG_TEXT: Partial<Record<PlugEvent, [title: string, note: string]>> = {
  come: ['Harbour tender', 'To them you are a drain. They have brought the plug'],
  aim: ['Plug swinging', 'Leave the arc, slip in close to the boat, or gulp the plug'],
  hit: ['Plugged', 'It did not fit for long'],
  caught: ['Got the plug', 'And the chain is still on it'],
  sunk: ['Pulled the plug', 'One boat less'],
};

export const ATTENTION_UP: readonly string[] = [
  '',
  'Case opened. A cement mixer is on its way',
  'Case upgraded from "pothole" to "issue"',
  'Air support approved. Mind the lid',
  'The minister has asked what a hole is',
  'Operation Cork has been signed',
];

/** What each stamp means, for the case file. */
export const LEVEL_TEXT: readonly [title: string, note: string][] = [
  ['Case opened', 'A cement mixer follows you. Go around the wet patches, or gulp just before one lands to send it back'],
  ['Issue', 'A second mixer, and the police: while they look at you the file stays open. Away from the roads a survey crawler stakes you out, and on the water a tender swings a plug at you'],
  ['Air support', 'A helicopter drops lids. Swallow a lid while it is still on its cable, then pull away to drag the helicopter down'],
  ['Ministerial', 'Up to four mixers, and they hardly stop to reload'],
  ['Operation Cork', 'They try to plug you for good. Bite the cork to pieces, then drag its carrier down, or hold out until the budget is gone. Either way the case is closed for a while'],
];

export const SIEGE_TEXT = {
  warn: ['Operation Cork', 'The final plan. They are bringing something your size'],
  start: ['Here it comes', 'Dodge the cork, then roll under it to take a bite'],
  won: ['Uncorked', 'Case closed. The Department denies everything'],
  held: ['Budget spent', 'They have packed up the cork. For now'],
} as const;

export const ATTENTION_DOWN = 'The Department has lost your file. For now';

const TIPS: readonly string[] = [
  'A varied diet scores more. Five different kinds in one chain make a square meal.',
  'Long things tip in lengthwise. A bus needs less room than it looks.',
  'If a lid misses you, eat it while the cable is still on. Then pull.',
  'Gulp at the last moment and a falling lid becomes a snack on a string.',
  'Wet cement can be sent back. Gulp just before it lands.',
  'Tap the stamps of the Department to read your case file.',
  'Take the first carriage and the rest of the train follows its momentum.',
  'Gulp pulls in things that are slightly too big. Timing is everything.',
  'Everyone on board counts. A full bus is worth waiting for.',
  'Freight comes off piece by piece, long before the wagon fits.',
  'The map shows which districts suit your size. Tap one to set a course.',
  'Passenger trains stop at every platform, the express only at large stations. Freight trains never do.',
  'Behind survey tape? Go for a stake, not for the tape.',
  'The plug of the harbour tender hangs on a chain. Gulp it as it comes by, and the boat follows.',
  'A police car that can see you keeps your file open. It also fits.',
];

/** These only make sense while there is something to starve of. */
const HUNGRY_TIPS: readonly string[] = [
  'Wet cement slows you and makes you hungry. Go around, or scrape it off quickly.',
  'The Department files fewer reports at night, but you get hungry faster.',
  'Crumbs stop filling you up as you grow. Look for bigger neighbourhoods.',
];

export function tip(relaxed: boolean): string {
  const n = Math.floor(Math.random() * (TIPS.length + (relaxed ? 0 : HUNGRY_TIPS.length)));
  return TIPS[n] ?? HUNGRY_TIPS[n - TIPS.length]!;
}

export const RELAXED_TEXT: [title: string, note: string] = ['No hunger today', 'The run goes on until you end it in the pause menu'];

export const dawnText = (relaxed: boolean): string => (relaxed ? 'The city has decided to live with you' : 'The city is hungry too. Everything costs more');

/** Shown one by one during the first run. */
export const LESSONS = (touch: boolean, relaxed: boolean): readonly (readonly [title: string, note: string])[] => [
  [touch ? 'Drag anywhere to move' : 'Drag, or use the arrow keys, to move', 'Roll under small things to eat them'],
  ['An arrow means it fits', 'A cross means you have to grow first'],
  relaxed ? RELAXED_TEXT : ['Keep the Fullness bar up', 'When it is empty you have six seconds to eat'],
  [touch ? 'Tap to gulp' : 'Press space to gulp', 'It pulls in things from further away'],
  ['Mix your meals', 'Different kinds in a row multiply your score'],
];

/** One line of obituary, picked by how the run went. */
export function epitaph(run: { time: number; radius: number; people: number; buildings: number; nature: number; meals: number; day: number; relaxed: boolean }): string {
  if (run.time < 45) return 'Filed as a pothole and forgotten by lunch.';
  if (run.radius > 13) return 'Several maps now need to be redrawn.';
  if (run.day >= 3 && !run.relaxed) return 'Survived three budgets. The Department is sending flowers.';
  if (run.nature > run.buildings * 4 && run.nature > 60) return 'The parks committee would like a word.';
  if (run.people > 150) return 'Remembered fondly by nobody who met you.';
  if (run.meals >= 8) return 'Ate well. Ate everything.';
  if (run.radius > 6) return 'Residents describe the view as "deeper than before".';
  if (run.relaxed) return 'Left of its own accord. The Department is taking the credit.';
  return 'Traffic is moving again. Nobody will admit who signed this off.';
}
