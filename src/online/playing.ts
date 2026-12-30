/** Which windows have a run in them. Each of those holds a lock, which the browser lets go when the window closes. */

const PLAYING = 'downtown-abyss playing ';
/** Milliseconds until a window notices that its run is over. */
const LOOK = 2000;

export class Windows {
  private readonly name = PLAYING + crypto.randomUUID();
  private held = false;

  constructor(
    private readonly locks: LockManager | undefined,
    private readonly playing: () => boolean,
  ) {}

  /** A run begins or goes on here. */
  hold(): void {
    if (this.held || !this.locks || !this.playing()) return;
    this.held = true;
    const wait = async (): Promise<void> => {
      while (this.playing()) await new Promise((go) => setTimeout(go, LOOK));
    };
    void this.locks.request(this.name, wait).then(
      () => {
        this.held = false;
        // The next run may have begun just then.
        this.hold();
      },
      // Where the browser keeps nothing for this page it refuses, and it would again. The next run asks once more.
      () => void (this.held = false),
    );
  }

  /** Does somebody play in another window? */
  async elsewhere(): Promise<boolean> {
    const { held = [] } = (await this.locks?.query()) ?? {};
    return held.some(({ name = '' }) => name.startsWith(PLAYING) && name !== this.name);
  }
}
