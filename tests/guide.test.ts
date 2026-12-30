/** What the first runs explain, in which order, and that it never gets in the way or comes back. */
import { expect, test } from 'vitest';
import { Guide, STEPS, joinLearned, parseLearned, veteran, type GuideOptions, type Learned, type Scene } from '../src/guide';
import { parseSave } from '../src/save';
import { Game } from '../src/sim/game';
import { wipe } from '../src/transfer';

const NOTHING: Scene = { time: 0, moved: 0, eaten: 0, larger: 0, fits: 3, hunger: 100, gulps: 0, reach: 0, maps: 0, level: 1, cards: false, variety: 0, stamps: 0, files: 0, threat: 'none', seen: false, afloat: false, fire: false, permits: 0 };
const ALL: GuideOptions = { hunger: true, cards: true, marks: true };

/** Plays for some seconds and lists what was shown. */
function play(g: Guide, s: Scene, seconds: number, act: (s: Scene, step: string) => void = () => undefined): string[] {
  const seen: string[] = [];
  for (let t = 0; t < seconds; t += 0.1) {
    s.time += 0.1;
    if (g.update(0.1, s) && g.step) seen.push(g.step.id);
    if (g.step) act(s, g.step.id);
  }
  return seen;
}

/** Somebody who does what they are told. */
const obey = (s: Scene, step: string): void => {
  if (step === 'move') s.moved += 1;
  if (['eat', 'signs', 'hunger', 'grow', 'chain'].includes(step)) s.eaten += 0.1;
  if (step === 'gulp') s.gulps = 1;
  if (step === 'grow') s.larger = 1;
  if (step === 'chain') s.variety = 4;
  if (step === 'map') s.maps = 1;
};

test('goes through the first things in order, each once', () => {
  const g = new Guide({}, ALL);
  const s = { ...NOTHING, hunger: 60, reach: 1, variety: 2 };
  expect(play(g, s, 120, obey)).toEqual(['move', 'eat', 'signs', 'hunger', 'gulp', 'grow', 'chain', 'map']);
  s.cards = true;
  expect(play(g, s, 5)).toEqual(['cards']);
  s.cards = false;
  play(g, s, 1);
  expect(g.step).toBeNull();
  expect(g.early).toBe(false);
  expect(g.finished).toBe(false);
});

test('waits for ever for the first two, and shows nothing else before them', () => {
  const g = new Guide({}, ALL);
  const s: Scene = { ...NOTHING, stamps: 1, fire: true, threat: 'lid' };
  expect(play(g, s, 60)).toEqual(['move']);
  s.moved = 100;
  s.fits = 0;
  play(g, s, 10);
  expect(g.step).toBeNull();
  s.fits = 1;
  expect(play(g, s, 60)).toEqual(['eat']);
});

test('what was not done makes room for the others, and comes back until it is done, also in the next run', () => {
  const learned: Learned = { move: 9, eat: 9, signs: 9, hunger: 9, grow: 9, chain: 9, cards: 9 };
  const s = { ...NOTHING, reach: 1 };
  expect(play(new Guide(learned, ALL), { ...s }, 200)).toEqual(['gulp', 'map', 'gulp', 'map', 'gulp']);
  expect(play(new Guide(learned, ALL), { ...s }, 100)).toEqual(['gulp', 'map', 'gulp']);
  expect(play(new Guide(learned, ALL), { ...s }, 200, obey)).toEqual(['gulp', 'map']);
  expect(play(new Guide(learned, ALL), { ...s }, 200)).toEqual([]);
});

test('one thing at a time, with a rest in between', () => {
  const g = new Guide({}, ALL);
  const s = { ...NOTHING, hunger: 60, reach: 1, variety: 2, stamps: 1, fire: true, afloat: true, permits: 1 };
  let gap = Infinity;
  let least = Infinity;
  for (let t = 0; t < 200; t += 0.1) {
    s.time += 0.1;
    const before = g.step;
    g.update(0.1, s);
    if (g.step) obey(s, g.step.id);
    if (before && g.step) expect(g.step).toBe(before);
    if (!before && g.step) least = Math.min(least, gap);
    gap = g.step ? 0 : gap + 0.1;
  }
  expect(least).toBeGreaterThan(1.4);
});

test('cards come first and are explained while they lie there, also in the middle of something else', () => {
  const g = new Guide({ move: 9, eat: 9 }, ALL);
  const s = { ...NOTHING };
  play(g, s, 3);
  expect(g.step?.id).toBe('signs');
  s.cards = true;
  play(g, s, 0.3);
  expect(g.step?.id).toBe('cards');
  // Leaving them there is an answer as well.
  s.cards = false;
  play(g, s, 0.1);
  expect(g.step).toBeNull();
  // What was interrupted comes back.
  expect(play(g, s, 5)).toEqual(['signs']);
});

test('dangers and places are explained when they are met, over several runs', () => {
  const learned: Learned = {};
  for (const s of STEPS) if (s.core) learned[s.id] = 9;
  expect(play(new Guide(learned, ALL), { ...NOTHING }, 60)).toEqual([]);
  expect(play(new Guide(learned, ALL), { ...NOTHING, stamps: 1, threat: 'lid' }, 60)).toEqual(['lid', 'stamp']);
  expect(play(new Guide(learned, ALL), { ...NOTHING, stamps: 2, threat: 'lid', afloat: true }, 60)).toEqual(['water']);
});

test('a relaxed run without cards leaves out what it does not have, and the next one brings it', () => {
  const learned: Learned = {};
  const s = { ...NOTHING, eaten: 5, hunger: 60, reach: 1, variety: 2 };
  const g = new Guide(learned, { hunger: false, cards: false, marks: true });
  expect(play(g, s, 150, obey)).not.toContain('hunger');
  expect(g.early).toBe(false);
  expect(play(new Guide(learned, ALL), { ...NOTHING, hunger: 60 }, 20)).toEqual(['hunger']);
});

test('without signs on things nobody explains them', () => {
  const g = new Guide({ move: 9, eat: 9 }, { ...ALL, marks: false });
  expect(play(g, { ...NOTHING }, 30)).toEqual([]);
});

test('what somebody does by themselves is never explained', () => {
  const g = new Guide({}, ALL);
  const s = { ...NOTHING, moved: 20, eaten: 5, gulps: 2, maps: 1, files: 1, stamps: 1, variety: 5, reach: 1, time: 100 };
  expect(play(g, s, 60)).toEqual(['signs']);
});

test('a danger takes the place of what can wait, which comes back, and is gone with its reason', () => {
  const learned: Learned = { move: 9, eat: 9 };
  const g = new Guide(learned, ALL);
  const s: Scene = { ...NOTHING };
  play(g, s, 3);
  expect(g.step?.id).toBe('signs');
  expect(g.tells('lid')).toBe(true);
  s.threat = 'lid';
  play(g, s, 0.3);
  expect(g.step?.id).toBe('lid');
  // Gone before anybody could read it.
  s.threat = 'none';
  play(g, s, 0.2);
  expect(g.step).toBeNull();
  expect(g.tells('lid')).toBe(true);
  expect(play(g, s, 3)).toEqual(['signs']);
  s.threat = 'lid';
  play(g, s, 3);
  s.threat = 'none';
  play(g, s, 0.2);
  expect(g.tells('lid')).toBe(false);
});

test('leaves a second danger to the news while the first is explained', () => {
  const g = new Guide({ move: 9, eat: 9 }, ALL);
  play(g, { ...NOTHING, threat: 'mixer' }, 1);
  expect(g.step?.id).toBe('mixer');
  expect(g.tells('mixer')).toBe(true);
  expect(g.tells('lid')).toBe(false);
});

test('no danger is explained before moving and eating', () => {
  const g = new Guide({}, ALL);
  expect(g.basic).toBe(false);
  expect(g.tells('lid')).toBe(false);
  expect(play(g, { ...NOTHING, threat: 'lid' }, 10)).toEqual(['move']);
});

test('time only counts while the step can be read', () => {
  const g = new Guide({ move: 9, eat: 9, signs: 9 }, ALL);
  const s = { ...NOTHING, reach: 1 };
  play(g, s, 2);
  for (let t = 0; t < 30; t += 0.1) g.update(0.1, s, false);
  expect(g.step?.id).toBe('gulp');
  play(g, s, 20);
  expect(g.step).toBeNull();
});

test('what was done while something else covered the step does not come out again', () => {
  const g = new Guide({}, ALL);
  const s = { ...NOTHING };
  play(g, s, 1.5);
  s.moved = 20;
  expect(g.update(0.1, s, false)).toBe(true);
  expect(g.step).toBeNull();
});

test('whoever has played before knows everything', () => {
  expect(new Guide(veteran(), ALL).finished).toBe(true);
});

test('an old save has nothing to learn, a new one everything, and forgetting the progress changes neither', () => {
  expect(parseSave(null).learned).toEqual({});
  expect(parseSave('{"taught":true}').learned).toEqual(veteran());
  expect(parseSave('{"totals":{"runs":3}}').learned).toEqual(veteran());
  // Asked to be shown everything again.
  expect(parseSave('{"taught":false,"totals":{"runs":3},"learned":{}}').learned).toEqual({});
  const save = parseSave('{"taught":true,"learned":{"move":9,"map":1}}');
  wipe(save);
  expect(save.learned).toEqual({ move: 9, map: 1 });
});

test('while somebody learns to move, waiting starves nobody and the Department looks away', () => {
  const after = (gentle: boolean): Game => {
    const game = new Game({ seed: 7, density: 0 });
    game.prepare();
    game.gentle = gentle;
    game.hunger = 40;
    game.attention = 2;
    for (let t = 0; t < 30; t += 0.1) game.update(0.1, 0, 0);
    return game;
  };
  const calm = after(true);
  expect(calm.hunger).toBeCloseTo(35);
  expect(calm.attention).toBeLessThan(1);
  expect(after(false).hunger).toBeLessThan(35);
});

test('the eye on the folder is explained while it is open, and only once', () => {
  const learned = veteran();
  delete learned['seen'];
  const g = new Guide(learned, ALL);
  const s = { ...NOTHING };
  expect(play(g, s, 5)).toEqual([]);
  s.seen = true;
  expect(play(g, s, 5)).toEqual(['seen']);
  s.seen = false;
  expect(play(g, s, 5)).toEqual([]);
  expect(g.step).toBeNull();
  s.seen = true;
  expect(play(g, s, 5)).toEqual([]);
  expect(g.finished).toBe(true);
});

test('can be skipped at any moment, and starts again from nothing', () => {
  const g = new Guide({}, ALL);
  play(g, { ...NOTHING }, 5);
  g.skip();
  expect(g.finished).toBe(true);
  expect(play(g, { ...NOTHING }, 30)).toEqual([]);
  expect(play(new Guide({}, ALL), { ...NOTHING }, 5)).toEqual(['move']);
});

test('a save keeps only what it knows, and two devices know what either knows', () => {
  expect(parseLearned({ move: 9, eat: 1.7, nonsense: 3, map: 'yes', lid: -1, fire: 400 })).toEqual({ move: 9, eat: 1, fire: 9 });
  expect(parseLearned(null)).toEqual({});
  expect(parseLearned('x')).toEqual({});
  expect(joinLearned({ move: 9, eat: 1 }, { eat: 9, map: 1 })).toEqual({ move: 9, eat: 9, map: 1 });
});
