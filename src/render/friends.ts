/**
 * The faces of the other holes in a shared city. They are the same eyes in the same place as those of
 * the own hole, see eyes.ts. A friend is an opening like any other for everything else that is drawn.
 */
import { Group } from 'three';
import { LOOKS } from '../looks';
import type { Gap } from '../sim/gaps';
import type { Terrain } from '../sim/terrain';
import { Face } from './eyes';

export class Friends {
  readonly group = new Group();
  private readonly faces = new Map<Gap, { face: Face; at: Group }>();
  /** Those that nobody has at the moment. */
  private readonly spare: { face: Face; at: Group }[] = [];

  /** (ox, oz) is where scene space begins, `tilt` that of the camera. */
  update(dt: number, clock: number, gaps: readonly Gap[], land: Pick<Terrain, 'surface'>, tilt: number, ox: number, oz: number, calm: boolean): void {
    for (const [g, f] of this.faces) {
      if (g.active && g.kind === 'friend') continue;
      this.faces.delete(g);
      this.group.remove(f.at);
      this.spare.push(f);
    }
    for (const g of gaps) {
      if (!g.active || g.kind !== 'friend') continue;
      let f = this.faces.get(g);
      if (!f) {
        f = this.spare.pop() ?? this.make();
        this.faces.set(g, f);
        this.group.add(f.at);
        f.face.eyes.setLook(LOOKS[g.look] ?? LOOKS[0]!, false);
      }
      f.at.position.set(g.x - ox, land.surface(g.x, g.z), g.z - oz);
      f.face.eyes.blink.calm = calm;
      f.face.update(dt, clock, g, tilt);
    }
  }

  private make(): { face: Face; at: Group } {
    const [face, at] = [new Face(), new Group()];
    at.add(face.eyes);
    return { face, at };
  }
}
