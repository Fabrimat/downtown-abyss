/** How long pictures take, as a graph, and how much there is in them. */
import type { Handle } from '../tools';

const WIDE = 180;
const HIGH = 64;
/** Milliseconds at the top of the graph. */
const TOP = 50;

export class Pulse {
  private readonly times = new Float32Array(WIDE);
  private at = 0;
  private last = 0;

  /** Once per picture. */
  beat(now: number): void {
    const ms = now - this.last;
    this.last = now;
    // Another tab, or the first one.
    if (ms > 1000) return;
    this.times[this.at++ % WIDE] = ms;
  }

  private get kept(): Float32Array {
    return this.times.slice(0, Math.min(this.at, WIDE)).sort();
  }

  draw(canvas: HTMLCanvasElement): void {
    if (canvas.width !== WIDE) Object.assign(canvas, { width: WIDE, height: HIGH });
    const pen = canvas.getContext('2d')!;
    pen.clearRect(0, 0, WIDE, HIGH);
    const y = (ms: number): number => HIGH - (Math.min(ms, TOP) / TOP) * HIGH;
    for (let k = 0; k < WIDE; k++) {
      const ms = this.times[(this.at + k) % WIDE]!;
      pen.fillStyle = ms > 34 ? '#ff6a5a' : ms > 17.5 ? '#ffd84a' : '#6fe07a';
      pen.fillRect(k, y(ms), 1, HIGH);
    }
    pen.fillStyle = '#fff8';
    for (const ms of [1000 / 60, 1000 / 30]) pen.fillRect(0, y(ms), WIDE, 1);
  }

  rows(h: Handle): string[] {
    const t = this.kept;
    const share = (p: number): string => (t[Math.min(t.length - 1, Math.floor(t.length * p))] ?? 0).toFixed(1);
    const s = h.view.stats();
    const g = h.game;
    const { memory } = performance as { memory?: { usedJSHeapSize: number } };
    return [
      `Pictures: half within ${share(0.5)} ms, 95 of 100 within ${share(0.95)} ms, slowest ${share(1)} ms`,
      `${s.calls} draw calls, ${s.triangles.toLocaleString('en')} triangles`,
      `${s.geometries} shapes, ${s.textures} textures, ${s.programs} programs on the graphics card`,
      `Memory: ${memory ? `${Math.round(memory.usedJSHeapSize / 1048576)} MB` : 'this browser does not tell'}`,
      `${g.people.count} people, ${g.traffic.count} vehicles, ${g.trains.list.filter((k) => k.active).length} trains, ${g.trams.count} trams, ${g.boats.list.filter((k) => k.active).length} boats, ${g.bodies.count} falling`,
      `${g.world.chunks.size} squares loaded, ${g.world.strays.length} things lying around`,
    ];
  }
}
