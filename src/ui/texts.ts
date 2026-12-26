/** Everything the Department of Subsidence has to say. */
import type { CityEvent } from '../sim/game';
import type { Area } from '../sim/plan/face';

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
  water: ['Open water', 'Deeper than you, so far'],
};

export const EVENT_TEXT: Record<CityEvent, [title: string, note: string]> = {
  rush: ['Rush hour', 'Everyone is late. Some will be later'],
  party: ['Street party', 'Bring a dish. Or be one'],
  gravy: ['The gravy train', 'It exists, and it is on the tracks now'],
};

export const arrivedText = (name: string): [title: string, note: string] => ['You have arrived', `${name}. The Department would rather you had not`];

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
  ['Issue', 'A second mixer, and both reload faster'],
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
  'Passenger trains stop at every platform. Freight trains never do.',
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
