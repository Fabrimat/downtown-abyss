/**
 * What is heard, as signs around the hole, for whoever plays without sound: sirens, the
 * helicopter, trains and everything of the Department that is on its way. A sign stands on the side
 * the sound comes from, and only as long as its source is not in the picture.
 */
import { Ears } from '../audio/ears';
import type { Game } from '../sim/game';
import { el, icon } from './dom';
import { CATEGORY_ICON, ICON, MAP_PATH, svg } from './icons';

export const KINDS = ['siren', 'helicopter', 'mixer', 'crawler', 'tender', 'train', 'fire'] as const;
export type Kind = (typeof KINDS)[number];

export interface Heard {
  kind: Kind;
  x: number;
  z: number;
  /** As in Ears: the edge of the picture is about 1. */
  far: number;
}

const mapSign = (path: string): string => svg(`<path d="${path}"/>`);
export const SIGN: Readonly<Record<Kind | 'balloon', string>> = {
  siren: ICON.police,
  helicopter: mapSign(MAP_PATH.heli),
  mixer: mapSign(MAP_PATH.mixer),
  crawler: mapSign(MAP_PATH.crawler),
  balloon: mapSign(MAP_PATH.lookout),
  tender: mapSign(MAP_PATH.tender),
  train: CATEGORY_ICON.rail,
  fire: mapSign(MAP_PATH.fire),
};
/** Those that are after the hole. With more contrast they have their sign in the picture as well. */
const THREATS: ReadonlySet<Kind> = new Set<Kind>(['helicopter', 'mixer', 'crawler', 'tender']);
/** Beyond this, nothing is heard any more. */
const EARSHOT = 1.4;

/** The nearest one of every kind that can be heard right now. */
export function heard(g: Game): Heard[] {
  const best = new Map<Kind, Heard>();
  const add = (kind: Kind, x: number, z: number): void => {
    const { far } = Ears.where(g, x, z);
    if (far < EARSHOT && far < (best.get(kind)?.far ?? Infinity)) best.set(kind, { kind, x, z, far });
  };
  for (const c of g.traffic.cars) {
    if (!c.active) continue;
    if (c.hunter) add('mixer', c.obj.x, c.obj.z);
    else if (c.rushing) add('siren', c.obj.x, c.obj.z);
  }
  const { heli } = g.crews;
  if (heli.active) add('helicopter', heli.x, heli.z);
  const { rover } = g.field;
  if (rover.active && rover.obj) add('crawler', rover.obj.x, rover.obj.z);
  const { boat } = g.tender;
  if (boat?.active) add('tender', boat.obj.x, boat.obj.z);
  for (const train of g.trains.list) if (train.active && Math.abs(train.v) > 1) for (const o of train.cars) add('train', o.x, o.z);
  for (const f of g.services.fires) if (f.active && f.lit) add('fire', f.x, f.z);
  return KINDS.flatMap((k) => best.get(k) ?? []);
}

/** Where a sign stands: on a ring around the middle that the papers at the edges leave free. */
export function seat(dx: number, dz: number, w: number, h: number): { x: number; y: number; turn: number } {
  const turn = Math.atan2(dz, dx);
  return { x: w / 2 + Math.cos(turn) * Math.min(w / 2 - 34, 300), y: h / 2 + Math.sin(turn) * Math.min(h * 0.24, 220), turn };
}

/** The signs themselves. They are for the eye: a screen reader hears the sounds. */
export class Signs {
  readonly el = el('div', 'heard');
  private readonly all = new Map<Kind, HTMLElement>();
  /** Around the hole, with more contrast. */
  private readonly ring = el('div', 'hole-ring');
  private readonly spot = { x: 0, y: 0 };

  constructor() {
    this.el.setAttribute('aria-hidden', 'true');
    this.el.append(this.ring);
    for (const kind of KINDS) {
      const sign = el('div', `heard-${kind}`, icon(SIGN[kind]), el('i'));
      sign.hidden = true;
      this.all.set(kind, sign);
      this.el.append(sign);
    }
  }

  /** In every frame: `on` for what is heard, `stark` for what is seen. */
  update(g: Game, on: boolean, stark: boolean, w: number, h: number, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    this.around(g, stark, project);
    const now = new Map(on || stark ? heard(g).map((s) => [s.kind, s]) : []);
    for (const [kind, sign] of this.all) {
      const s = now.get(kind);
      const p = this.spot;
      const seen = s !== undefined && project(s.x, s.z, p) && p.x > 0 && p.y > 0 && p.x < w && p.y < h;
      const here = seen && stark && THREATS.has(kind);
      sign.hidden = !s || (seen ? !here : !on);
      if (!s || sign.hidden) continue;
      sign.classList.toggle('here', here);
      if (here) {
        sign.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - 52).toFixed(1)}px)`;
        continue;
      }
      const at = seat(s.x - g.hole.x, s.z - g.hole.z, w, h);
      sign.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      sign.style.setProperty('--turn', `${at.turn.toFixed(2)}rad`);
      // Closer is larger, and has a second ring.
      sign.classList.toggle('close', s.far < 0.9);
    }
  }

  private around(g: Game, on: boolean, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    this.ring.hidden = !on;
    if (!on) return;
    const { x, z, r } = g.hole;
    const p = this.spot;
    project(x - r, z, p);
    const left = p.x;
    project(x + r, z, p);
    const right = p.x;
    project(x, z - r, p);
    const top = p.y;
    project(x, z + r, p);
    const { style } = this.ring;
    style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    style.width = `${(right - left).toFixed(1)}px`;
    style.height = `${(p.y - top).toFixed(1)}px`;
  }
}
