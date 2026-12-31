import type { Branch } from './plan/offices';

export type OfficeState = 'quiet' | 'alarmed' | 'fighting' | 'won' | 'lost';

/** Null is headquarters. Only victories persist between visits. */
export class Offices {
  private readonly states = new Map<Branch | null, OfficeState>();

  state(place: Branch | null): OfficeState {
    return this.states.get(place) ?? 'quiet';
  }

  alarm(place: Branch | null): void {
    this.states.set(place, 'alarmed');
    // Until there is a battle, the hole wins at once.
    this.states.set(place, 'won');
  }
}
