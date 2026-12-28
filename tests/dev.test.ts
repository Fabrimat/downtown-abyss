import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tune, tuning } from '../scripts/tuning';
import type * as ActionsModule from '../src/dev/actions';
import type * as GroupsModule from '../src/dev/groups';
import type * as NumbersModule from '../src/dev/numbers';
import type * as SessionModule from '../src/dev/session';
import type * as ShelfModule from '../src/dev/shelf';
import type * as ToolsModule from '../src/dev/tools';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import type * as GameModule from '../src/sim/game';
import type * as RulesModule from '../src/sim/rules';

/** A storage like that of a browser, which outlives the modules. */
class Drawer {
  readonly items = new Map<string, string>();
  getItem = (k: string): string | null => this.items.get(k) ?? null;
  setItem = (k: string, v: string): void => void this.items.set(k, v);
  removeItem = (k: string): void => void this.items.delete(k);
}
let drawer: Drawer;

/** The copy of the game as a freshly loaded page has it. */
async function page() {
  vi.resetModules();
  const { $tune } = (await import('../src/dev/numbers?tune')) as typeof NumbersModule;
  const rules = (await import('../src/sim/rules?tune')) as typeof RulesModule;
  const game = (await import('../src/sim/game?tune')) as typeof GameModule;
  const { session } = (await import('../src/dev/session?tune')) as typeof SessionModule;
  return { $tune, rules, game, session };
}

beforeEach(() => {
  drawer = new Drawer();
  vi.stubGlobal('localStorage', drawer);
});

const VALUES = 'downtown-abyss dev values';
const TRIAL = 'downtown-abyss dev trial';
const now = (): 'now' => 'now';

describe('the copy with numbers that can be changed', () => {
  it('leaves files alone that have nothing to tune', () => {
    const code = 'export const SIZE = 3;\n';
    for (const file of ['core/math', 'ui/ui', 'save', 'sim/frozen', 'render/models/port']) expect(tune(file, code, now)).toBe(code);
  });

  it('keeps the lines where they are', () => {
    const code = '// one\nconst A = 1;\nconst B = {\n  c: 2,\n};\nfunction f(x: number) {\n  return x * 3.5;\n}\n';
    const out = tune('sim/rules', code, now);
    expect(out.split('\n')).toHaveLength(code.split('\n').length);
    expect(out).toContain('let A = 1;');
    expect(out).toContain('const B = {');
    expect(out).toContain('return x * $lines[0];');
  });

  it('leaves alone what counts or addresses something', () => {
    const code = 'const f = (a: number[], n: number): number => {\n  for (let k = 0; k < 16; k++) n += a[7]! + (n % 12) + (n & 255) + rng.int(5);\n  return n === 9 ? 0 : 1;\n};\n';
    expect(tune('sim/rules', code, now)).toBe(code);
  });

  it('plays exactly the same run while nothing is changed', async () => {
    const { game, session } = await page();
    const runs = [Game, game.Game].map((G) => {
      const g = new G({ seed: 7 });
      g.prepare();
      const auto = new Autoplayer(g as Game);
      for (let t = 0; t < 600; t++) {
        auto.update(1 / 30);
        if (g.choice) g.choose(g.choice[0]!);
        g.update(1 / 30, auto.ix, auto.iz);
      }
      return [g.score, g.mass, g.hunger, g.hole.x, g.hole.z, g.attention, g.people.count, g.traffic.count];
    });
    expect(runs[1]).toEqual(runs[0]);
    expect(runs[0]![0]).toBeGreaterThan(0);
    expect(session.marked).toBe(false);
  });

  it('finds the numbers by itself, with names, comments and the moment from which they count', async () => {
    const { $tune } = await page();
    const { grouped, matches, titleOf } = (await import('../src/dev/groups?tune')) as typeof GroupsModule;
    const d = (id: string) => $tune.dials.get(id)!;
    expect($tune.dials.size).toBeGreaterThan(1000);
    expect(d('sim/rules START_RADIUS')).toMatchObject({ normal: 0.85, kind: 'number', when: 'now' });
    expect(d('sim/rules CLOSING_TIME').doc).toContain('Seconds a starving hole survives');
    expect(d('sim/rules speedFor() 6.2').line?.join('6.2')).toContain('(6.2 + 1.15 * radius)');
    expect(d('sim/boats KINDS.tug.pace')).toBeDefined();
    expect(d('sim/mutations MUTATIONS.ice.dose.0')).toMatchObject({ normal: 20 });
    expect(d('sim/archetypes ARCHETYPES.bus.need')).toMatchObject({ when: 'run' });
    expect(d('sim/plan/yards RAMP')).toMatchObject({ when: 'run' });
    // Sizes the code is built around, and names for 0, 1, 2 and so on.
    expect(d('sim/terrain CH')).toBeUndefined();
    expect([...$tune.dials.keys()].filter((k) => k.startsWith('sim/signals PHASE') || k.startsWith('sim/plan/ground SURFACE'))).toEqual([]);
    const groups = grouped($tune.dials.values());
    expect(groups.reduce((n, g) => n + g.dials.length, 0)).toBe($tune.dials.size);
    expect(titleOf(d('sim/rules START_RADIUS'))).toBe('Start radius');
    expect(matches(d('sim/rules START_RADIUS'), ['hole', 'radius'])).toBe(true);
    expect(matches(d('sim/rules START_RADIUS'), ['tug'])).toBe(false);
  });
});

describe('reading files', () => {
  it('stays inside the source of the game', () => {
    const load = tuning().load as unknown as (id: string) => { code: string } | null;
    const root = process.cwd().replaceAll('\\', '/');
    expect(load(`${root}/src/sim/rules.ts?tune`)?.code).toContain('$tune');
    for (const id of ['/etc/passwd', `${root}/package.json`, `${root}/vite.config.ts`, `${root}/src/../vite.config.ts`, `${root}/src/ui/style.css`, `${root}/src/sim/rules.ts?tune`]) expect(load(`${id}?tune`), id).toBeNull();
  });
});

describe('numbers that only count', () => {
  it('are left out, and what is worked out from others follows them', async () => {
    const { $tune } = await page();
    for (const id of ['sim/trains STEP', 'sim/field STAKES', 'sim/bodies MAX_BODIES']) expect($tune.dials.get(id), id).toBeUndefined();
    // Both groups of a junction have green once.
    const cycle = $tune.dials.get('sim/signals CYCLE')!;
    const before = cycle.read() as number;
    $tune.set({ 'sim/signals GREEN': ($tune.dials.get('sim/signals GREEN')!.normal as number) + 2 });
    expect(cycle.read()).toBeCloseTo(before + 4);
    expect(tune('sim/rules', 'const T = [1, 2];\nconst ALL = T.reduce((a, b) => a + b, 0);\n', now)).toContain('let ALL = ');
    // Who drives where.
    expect($tune.dials.get('sim/fleet MIXES.downtown.bus')).toBeDefined();
  });
});

describe('changing them', () => {
  it('counts at once, marks the session and can be taken back', async () => {
    const { $tune, rules, session } = await page();
    const speed = rules.speedFor(1);
    expect($tune.set({ 'sim/rules speedFor() 6.2': 12.4, 'sim/rules START_RADIUS': 2 })).toEqual([]);
    expect(rules.speedFor(1)).toBeCloseTo(speed + 6.2);
    expect(rules.radiusForMass(0)).toBe(2);
    expect(session.marked).toBe(true);
    expect($tune.changes).toEqual({ 'sim/rules speedFor() 6.2': 12.4, 'sim/rules START_RADIUS': 2 });
    $tune.reset($tune.dials.values());
    expect(rules.speedFor(1)).toBe(speed);
    expect($tune.changes).toEqual({});
    expect(drawer.getItem(VALUES)).toBeNull();
  });

  it('works out again what follows from a changed number', async () => {
    const { $tune } = await page();
    const read = (id: string): number => $tune.dials.get(id)!.read() as number;
    const before = read('sim/signals CYCLE');
    $tune.set({ 'sim/signals GREEN': read('sim/signals GREEN') + 10 });
    expect(read('sim/signals CYCLE')).toBeCloseTo(before + 20);
    $tune.reset([$tune.dials.get('sim/signals GREEN')!]);
    expect(read('sim/signals CYCLE')).toBeCloseTo(before);
  });

  it('takes no nonsense', async () => {
    const { $tune, rules } = await page();
    expect($tune.set({ 'sim/rules START_RADIUS': NaN, 'sim/rules FEAST': true, nobody: 1 })).toEqual(['sim/rules START_RADIUS', 'sim/rules FEAST', 'nobody']);
    expect($tune.changes).toEqual({});
    $tune.set({ 'sim/rules START_RADIUS': 1e12, 'sim/rules FEAST': -4 });
    expect(rules.START_RADIUS).toBe(85);
    expect(rules.FEAST).toBe(0);
  });

  it('is still there after the page has been loaded again', async () => {
    const first = await page();
    first.$tune.set({ 'sim/rules START_RADIUS': 3 });
    first.$tune.trust();
    const { $tune, rules, session } = await page();
    expect(rules.START_RADIUS).toBe(3);
    expect($tune.dials.get('sim/rules START_RADIUS')).toMatchObject({ mine: true, normal: 0.85 });
    expect(session.marked).toBe(true);
  });
});

describe('a value that breaks the game', () => {
  it('is not tried again when the page did not survive it, and the ones before it are', async () => {
    const first = await page();
    first.$tune.set({ 'sim/rules FEAST': 12 });
    first.$tune.proven(2);
    expect(drawer.getItem(TRIAL)).toBeNull();
    first.$tune.set({ 'sim/rules START_RADIUS': 0 });
    // Here the page hangs and is closed by force.
    const { $tune, rules } = await page();
    expect(rules.START_RADIUS).toBe(0.85);
    expect(rules.FEAST).toBe(12);
    expect($tune.aside).toEqual({ 'sim/rules START_RADIUS': 0 });
  });

  it('is put aside when the game cannot even start with it', async () => {
    drawer.setItem(VALUES, '{"sim/rules START_RADIUS":0}');
    await page();
    const { $tune, rules, session } = await page();
    expect(rules.START_RADIUS).toBe(0.85);
    expect($tune.aside).toEqual({ 'sim/rules START_RADIUS': 0 });
    expect(session.marked).toBe(false);
  });

  it('is taken back while the game runs', async () => {
    const { $tune, rules } = await page();
    $tune.set({ 'sim/rules FEAST': 12 });
    $tune.proven(2);
    $tune.set({ 'sim/rules START_RADIUS': 0 });
    expect($tune.takeBack()).toEqual({ 'sim/rules START_RADIUS': 0 });
    expect(rules.START_RADIUS).toBe(0.85);
    expect(rules.FEAST).toBe(12);
    // Without anything new it is somebody else's fault.
    expect($tune.takeBack()).toEqual({});
  });

  it('survives damaged notes', async () => {
    drawer.setItem(VALUES, '{{{');
    drawer.setItem(TRIAL, 'x');
    const { $tune } = await page();
    expect($tune.changes).toEqual({});
  });
});

describe('a session that does not count', () => {
  it('tells the next visit nothing about its faults with the picture', async () => {
    await page();
    const { tools } = (await import('../src/dev/tools?tune')) as typeof ToolsModule;
    const { mark } = (await import('../src/dev/session?tune')) as typeof SessionModule;
    tools!.storage.setItem('downtown-abyss picture', 'before');
    mark('a test');
    tools!.storage.setItem('downtown-abyss picture', 'broken');
    expect(tools!.storage.getItem('downtown-abyss picture')).toBe('broken');
    expect(drawer.getItem('downtown-abyss picture')).toBe('before');
  });

  it('leaves everything on the device as it was, except for the settings', async () => {
    const { session } = await page();
    const { shelf } = (await import('../src/dev/shelf?tune')) as typeof ShelfModule;
    const { mark } = (await import('../src/dev/session?tune')) as typeof SessionModule;
    const save = { settings: { sound: 1 }, totals: { runs: 3 }, look: 'a', open: { id: 'x' } };
    expect(shelf.write('downtown-abyss', JSON.stringify(save))).toBe(true);
    shelf.write('downtown-abyss run', 'the run');
    let kept = false;
    session.before = () => {
      kept = !session.marked;
    };
    mark('a test');
    expect(kept).toBe(true);
    shelf.write('downtown-abyss', JSON.stringify({ settings: { sound: 0 }, totals: { runs: 9 }, look: 'b', open: null }));
    shelf.remove('downtown-abyss run');
    // The game sees what it has written.
    expect(JSON.parse(shelf.read('downtown-abyss')!)).toMatchObject({ totals: { runs: 9 } });
    expect(shelf.read('downtown-abyss run')).toBeNull();
    expect(JSON.parse(drawer.getItem('downtown-abyss')!)).toEqual({ ...save, settings: { sound: 0 }, look: 'b' });
    expect(drawer.getItem('downtown-abyss run')).toBe('the run');
    // Another window has other settings by now, and this one has not touched its own again.
    drawer.setItem('downtown-abyss', JSON.stringify({ ...save, settings: { sound: 0.5, distance: 1 }, look: 'c' }));
    shelf.write('downtown-abyss', JSON.stringify({ settings: { sound: 0 }, totals: { runs: 10 }, look: 'b' }));
    expect(JSON.parse(drawer.getItem('downtown-abyss')!)).toMatchObject({ settings: { sound: 0.5 }, look: 'c' });
    // The distance of the camera has limits that can be changed, so it stays.
    shelf.write('downtown-abyss', JSON.stringify({ settings: { sound: 0.2, distance: 9 }, look: 'b' }));
    expect((JSON.parse(drawer.getItem('downtown-abyss')!) as { settings: unknown }).settings).toEqual({ sound: 0.2, distance: 1 });
    // One setting there, another one here: both stay.
    drawer.setItem('downtown-abyss', JSON.stringify({ ...save, settings: { sound: 0.2, distance: 1, lang: 'it' } }));
    shelf.write('downtown-abyss', JSON.stringify({ settings: { sound: 0.2, distance: 9, shake: false }, look: 'b' }));
    expect((JSON.parse(drawer.getItem('downtown-abyss')!) as { settings: unknown }).settings).toEqual({ sound: 0.2, distance: 1, lang: 'it', shake: false });
  });
});

describe('actions', () => {
  it('still find what they reach for inside the game', async () => {
    const { inside } = (await import('../src/dev/actions?tune')) as typeof ActionsModule;
    const i = inside(new Game({ seed: 3 }));
    expect([i.game.menuIndex, i.crews.spawnTimer, i.services.shift, i.field.outside, i.field.rest, i.tender.afloat, i.tender.rest].every(Number.isFinite)).toBe(true);
    expect([i.game.party, i.game.gravy, i.traffic.knock].every((f) => typeof f === 'function')).toBe(true);
  });

  it('do what they say', async () => {
    const { game, rules } = await page();
    const { Actions, HOURS } = (await import('../src/dev/actions?tune')) as typeof ActionsModule;
    const g = new game.Game({ seed: 7 });
    g.prepare();
    const act = new Actions({ game: g } as unknown as ConstructorParameters<typeof Actions>[0]);
    act.size(6);
    expect(g.hole.r).toBeCloseTo(6);
    expect(rules.massForLevel(g.level)).toBeLessThanOrEqual(g.mass);
    expect(rules.massForLevel(g.level + 1)).toBeGreaterThan(g.mass);
    for (let k = 0; k < 30; k++) g.update(1 / 30, 0, 0);
    expect(g.hole.r).toBeCloseTo(6, 0);
    act.mutate('ice', 1);
    expect(g.owned.get('ice')).toBe(1);
    act.mutate('ice', -1);
    expect(g.owned.has('ice')).toBe(false);
    act.hour('midnight');
    expect(g.dayPhase).toBeCloseTo(HOURS.midnight);
    act.fullness(3);
    act.keepFull(true);
    act.hold();
    expect(g.hunger).toBe(100);
    act.threat('helicopter');
    g.update(1 / 30, 0, 0);
    expect(g.crews.heli.active).toBe(true);
    act.threat('accident');
    expect(g.traffic.cars.some((c) => c.active && c.crash > 0)).toBe(true);
    act.threat('cork');
    for (let k = 0; k < 900 && g.crews.air.siege.phase === 'none'; k++) {
      act.hold();
      g.update(1 / 30, 0, 0);
    }
    expect(g.crews.air.siege.phase).toBe('warn');
  });
});
