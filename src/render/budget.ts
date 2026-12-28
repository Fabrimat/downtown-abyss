/**
 * Keeps the rich light within the time that a picture has. When too many pictures come late, the
 * city is drawn a little smaller inside and enlarged by the last step, which costs far less than
 * dropping a level and is hardly seen. Knows nothing about the graphics card: it gets the time
 * between pictures and answers with a share of the size.
 */

/** Sides of the inner picture, as shares of the full ones. */
export const SHARES = [1, 0.9, 0.8, 0.7] as const;
/** A picture that took longer than this has missed its turn at 60 per second. */
const LATE = 0.02;
/** A longer gap is another tab, or a stop that has nothing to do with the size. Several in a row are a slow card. */
const GAP = 0.049;
/** Seconds that are looked at together, and the share of late pictures in them that is too much. */
const WINDOW = 1.5;
const MUCH = 0.06;
/** The smallest picture has to leave less than this part of the late ones, or the size is not the reason. */
const HELP = 0.6;
/** Seconds without trouble before a larger one is tried again. Doubles each time that was too early. */
const CALM = 25;
/** After a change the first pictures do not count. */
const SETTLE = 0.4;

export class Budget {
  private at = 0;
  private settle = SETTLE;
  private time = 0;
  private late = 0;
  private count = 0;
  private calm = 0;
  private wait = CALM;
  /** The picture before this one was a long one as well. */
  private long = false;
  /** Share of late pictures at full size. Of no use any more (0) once a smaller size was good enough. */
  private first = 0;
  /** The last step was one up, to see whether there is room again. */
  private tried = false;
  /** Smaller pictures do not help here: the processor is what is slow, or the screen is. */
  private useless = false;

  get share(): number {
    return SHARES[this.at]!;
  }

  /** Another level, or another size of the window: everything is open again. */
  reset(): void {
    this.wait = CALM;
    this.tried = this.useless = false;
    this.go(0);
  }

  /** Another run: a smaller picture may help now, even if it did not before. */
  again(): void {
    this.useless = false;
  }

  private go(at: number): true {
    this.at = at;
    this.time = this.late = this.count = this.calm = 0;
    this.settle = SETTLE;
    return true;
  }

  /** Feed the seconds between two pictures. True when the size has changed. */
  sample(dt: number): boolean {
    if (this.useless || !(dt > 0)) return false;
    const alone = dt > GAP && !this.long;
    this.long = dt > GAP;
    if (alone) return false;
    if (this.settle > 0) {
      this.settle -= dt;
      return false;
    }
    this.time += dt;
    this.count++;
    if (dt > LATE) this.late++;
    if (this.time < WINDOW) return false;
    const much = this.late / this.count;
    this.calm += this.time;
    this.time = this.late = this.count = 0;
    if (much > MUCH) {
      if (this.at === 0) this.first = much;
      if (this.tried && this.calm < CALM) this.wait *= 2;
      this.tried = false;
      this.calm = 0;
      if (this.at < SHARES.length - 1) return this.go(this.at + 1);
      // Only now it is certain: a screen that waits for whole pictures shows no progress on the way.
      this.useless = this.first > 0 && much > this.first * HELP;
      return this.useless && this.go(0);
    }
    this.first = 0;
    if (this.at === 0 || this.calm < this.wait) return false;
    this.tried = true;
    return this.go(this.at - 1);
  }
}
