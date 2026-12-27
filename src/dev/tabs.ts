/** Two pages of the panel: one for what can be seen, one for what can be put into the city and where to go. */
import { ARCH, ARCHETYPES, type ArchKey } from '../sim/archetypes';
import type { Handle } from '../tools';
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { FreeCamera } from './camera';
import type { Glass } from './glass';
import { LAYERS, LEGEND, type Layer, type Overlay } from './overlay';
import { GOING, NOWHERE, floats, put, send, type Way } from './place';
import type { Pulse } from './pulse';
import { PLACES, type Place, type Search } from './search';
import { mark } from './session';
import { describe, nameOf } from './things';

/** What the pages take from the panel. */
export interface Kit {
  button(text: string, run: () => void, cls?: string): HTMLButtonElement;
  switch(text: string, on: boolean, set: (on: boolean) => void): HTMLLabelElement;
  section(title: string, ...kids: Node[]): HTMLElement;
  row(...kids: Node[]): HTMLElement;
  doing(run: () => unknown): void;
  copy(text: string): Promise<void>;
}

export interface Sight {
  readonly overlay: Overlay;
  readonly glass: Glass;
  readonly camera: FreeCamera;
  readonly pulse: Pulse;
}

const hint = (text: string): HTMLElement => el('p', 'hint', text);

/** Gives back what brings it up to date, twice a second. */
export function viewsPage(kit: Kit, h: Handle, { overlay, glass, camera, pulse }: Sight): { nodes: Node[]; live: () => void } {
  const legend = el('div');
  const tell = (): void => legend.replaceChildren(...[...overlay.on].map((k) => hint(`${LAYERS[k]}: ${LEGEND[k]}`)));
  tell();

  const what = el('pre', '');
  const about = (): void => {
    what.textContent = overlay.picked ? describe(h.game, overlay.picked).join('\n') : glass.picking ? 'Tap a thing in the city' : '';
    what.hidden = what.textContent === '';
  };
  glass.picked = about;
  about();

  const graph = el('canvas', 'graph');
  graph.setAttribute('role', 'img');
  graph.setAttribute('aria-label', 'Time of the last pictures');
  const rows = el('pre');
  const live = (): void => {
    about();
    pulse.draw(graph);
    rows.textContent = pulse.rows(h).join('\n');
  };
  live();

  const steer = kit.switch('Fingers move it', glass.moving, (on) => {
    glass.moving = on;
    glass.fit();
  });
  steer.hidden = !camera.on;
  return {
    live,
    nodes: [
      kit.section(
        'Look at a thing',
        kit.row(
          kit.switch('Tap to look', glass.picking, (on) => {
            glass.picking = on;
            if (!on) overlay.take(h.game, null);
            glass.fit();
            about();
          }),
          kit.button('Copy', () => void kit.copy(what.textContent)),
        ),
        what,
        hint('While this is on, a finger does not steer the hole. The keys and the buttons still work.'),
      ),
      kit.section(
        'Free camera',
        kit.row(
          kit.switch('On', camera.on, (on) => {
            if (on) {
              mark('free camera');
              camera.take(h.game);
            } else camera.on = false;
            steer.hidden = !on;
            glass.fit();
          }),
          steer,
          kit.button('Back to the hole', () => {
            if (camera.on) camera.take(h.game);
          }),
        ),
        hint('One finger moves it. Two fingers: closer, further, round, and up or down. With a mouse: drag, wheel, and the right button to turn. Only what is loaded around the hole can be seen.'),
      ),
      kit.section(
        'Drawn over the city',
        kit.row(
          ...(Object.keys(LAYERS) as Layer[]).map((k) =>
            kit.switch(LAYERS[k], overlay.on.has(k), (on) => {
              if (on) overlay.on.add(k);
              else overlay.on.delete(k);
              tell();
            }),
          ),
        ),
        legend,
      ),
      kit.section('Time for a picture', graph, rows, hint('The lines are 60 and 30 pictures per second. These tools take some time themselves, the drawings most of all.'), kit.row(kit.button('Copy', () => void kit.copy(pulse.rows(h).join('\n'))))),
    ],
  };
}

const WAYS: Readonly<Record<Way, string>> = { road: 'On the road', walk: 'On foot', rail: 'On rails', water: 'On the water' };
const RAIL: Readonly<Record<string, string>> = { passenger: 'Passenger train', freight: 'Freight train', gravy: 'Gravy train' };

export function worldPage(kit: Kit, h: Handle, act: Actions, search: Search): Node[] {
  const next = (k: Place): string => {
    const { hole, world } = h.game;
    const at = search.next(world, k, hole.x, hole.z);
    if (!at && search.late) return `${PLACES[k]}: no other one found in time. If one was shown before, the next tap begins again with the closest one`;
    if (!at) return `${PLACES[k]}: no other one within reach. The next tap begins again with the closest one`;
    const far = Math.hypot(at[0] - hole.x, at[1] - hole.z);
    act.jump(at[0], at[1]);
    return `${PLACES[k]}, ${Math.round(far)} m away, at ${at[0].toFixed(0)}, ${at[1].toFixed(0)}`;
  };

  const go = (k: Place): void => {
    // The words have to be on the screen before everything stands still.
    kit.doing(() => `Looking for it, this can take some seconds: ${PLACES[k]}`);
    setTimeout(() => kit.doing(() => next(k)), 60);
  };

  const which = el('select');
  which.setAttribute('aria-label', 'Thing to put here');
  const cats = [...new Set(ARCHETYPES.map((a) => a.cat))];
  which.append(
    ...cats.map((c) => {
      const g = el('optgroup');
      g.label = c;
      g.append(
        ...ARCHETYPES.filter((a) => a.cat === c)
          .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
          .map((a) => new Option(nameOf(a), a.key)),
      );
      return g;
    }),
  );
  which.value = 'car';
  const size = el('input');
  Object.assign(size, { type: 'number', value: '1', min: '0.1', max: '10', step: 'any', inputMode: 'decimal' });
  size.setAttribute('aria-label', 'Scale');

  return [
    kit.section('Go to the next', kit.row(...(Object.keys(PLACES) as Place[]).map((k) => kit.button(PLACES[k], () => go(k)))), hint('Every tap goes one further. There are no hospitals in this city.')),
    kit.section(
      'Put a thing in front of the hole',
      el(
        'div',
        'entry',
        which,
        size,
        kit.button('Put', () =>
          kit.doing(() => {
            const key = which.value as ArchKey;
            const by = Number.isFinite(size.valueAsNumber) ? Math.min(10, Math.max(0.1, size.valueAsNumber)) : 1;
            put(h.game, key, by);
            return floats(key) && h.game.world.land.ground(h.game.hole.x, h.game.hole.z) > 0 ? 'It belongs on the water, but there it is' : '';
          }),
        ),
      ),
      hint('It stands there and does nothing, but people run off. The second number is its scale.'),
    ),
    kit.section(
      'Send somebody on their way',
      ...(Object.keys(GOING) as Way[]).flatMap((w) => [
        el('h4', '', WAYS[w]),
        kit.row(
          ...GOING[w].map((k) =>
            kit.button(RAIL[k] ?? nameOf(ARCH[k as ArchKey]), () =>
              kit.doing(() => {
                const o = send(h.game, w, k);
                return o ? `${nameOf(o.arch)}, ${Math.round(Math.hypot(o.x - h.game.hole.x, o.z - h.game.hole.z))} m away` : NOWHERE[w];
              }),
            ),
          ),
        ),
      ]),
    ),
  ];
}
