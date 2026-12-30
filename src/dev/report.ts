/** Everything somebody else needs to see the same thing, as a text to paste next to a picture. */
import { seedOfCity } from '../core/rng';
import { rendererName } from '../picture';
import type { Handle } from '../tools';
import { BUILD, BUILD_LABEL } from '../update';
import { $tune, type Value, type Values } from './numbers';
import { session } from './session';

/** A day in the middle of each event. */
const DAY_OF = { visits: '04-15', launches: '07-15', night: '10-31' } as const;

const round = (n: number, digits = 1): string => n.toFixed(digits);

export const valueText = (v: Value, colour = false): string => (colour ? `#${Number(v).toString(16).padStart(6, '0')}` : typeof v === 'number' ? String(Number(v.toPrecision(6))) : v ? 'on' : 'off');

/** One line for each changed value: what it was, and what it is. */
export function changeList(): string {
  return [...$tune.dials.values()].filter((d) => d.mine).map((d) => `${d.id}: ${valueText(d.normal, d.kind === 'colour')} -> ${valueText(d.read(), d.kind === 'colour')}`).join('\n');
}

/** The changed values, for `parsePreset`. */
export const presetText = (values: Values): string => JSON.stringify({ game: 'Downtown Abyss', build: BUILD_LABEL, values }, null, 1);

export function faultReport(h: Handle): string {
  const { game: g, view } = h;
  const { hole } = g;
  const s = view.stats();
  const at = `${round(hole.x)},${round(hole.z)}`;
  const link = new URL(location.pathname, location.origin);
  link.search = `?dev&debug&seed=${g.seed}&at=${at}&mass=${round(g.mass, 2)}&season=${g.season}&date=${g.plan.christmas ? '12-24' : g.feast ? DAY_OF[g.feast] : '06-24'}`;
  const changes = changeList();
  const gl = h.app.querySelector('canvas')?.getContext('webgl2');
  return [
    `Version: ${BUILD_LABEL}${BUILD ? ` (${BUILD})` : ''}`,
    // The tools can go to another city than the one in the settings.
    `City: ${h.city && seedOfCity(h.city) === g.seed ? h.city : 'no name'}, number ${g.seed}`,
    `Place: ${at}, ${g.district}`,
    `Hole: radius ${round(hole.r, 2)} m, mass ${round(g.mass)}, level ${g.level}, score ${g.score}`,
    `State: ${h.mode}, fullness ${round(g.hunger, 0)}, stamps ${round(g.attention)}, mode ${g.mode}`,
    `Mutations: ${[...g.owned].map(([id, n]) => (n > 1 ? `${id} ${n}` : id)).join(', ') || 'none'}`,
    `Time: ${round(g.time, 0)} s, day ${g.day}, ${round(g.dayPhase * 100, 0)}% of it, ${g.season}`,
    `Picture: ${view.quality.name}, ${s.calls} calls, ${s.triangles} triangles, ${g.people.count} people, ${g.traffic.count} vehicles, ${g.bodies.count} falling`,
    `Screen: ${innerWidth}x${innerHeight}, ${devicePixelRatio} pixels each`,
    `Device: ${navigator.userAgent}`,
    `Graphics: ${gl ? rendererName(gl) : 'unknown'}`,
    `Used: ${[...session.used].join(', ') || 'nothing'}`,
    `Changed values:${changes ? `\n${changes}` : ' none'}`,
    `Same place: ${link.href}`,
  ].join('\n');
}
