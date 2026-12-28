/** Ice hockey: five on each side, smaller goals, and everything faster. The puck stays low and comes back from the boards. */
import { BEND, RINK } from '../plan/stadium';
import type { Rules } from './goals';

export const HOCKEY: Rules = {
  thing: 'puck',
  field: [RINK[0] - 1.6, RINK[1] - 1.2],
  edge: [RINK[0] - 0.7, RINK[1] - 0.7],
  goal: RINK[0] - 3,
  half: 1.35,
  high: 1.3,
  run: 7.2,
  pass: 14,
  shot: 21,
  roll: 1.6,
  lift: [1.6, 0],
  range: 11,
  saved: 0.58,
  // Behind the goals there is ice as well.
  behind: true,
  bend: BEND - 0.7,
  held: 'hockeystick',
  dress: ['skater', 'skaterguest', 'goalie'],
  lineup: [[-18, 0], [-10, -4], [-10, 4], [3, -4.5], [4, 3.5]],
};
