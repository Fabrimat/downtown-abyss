/** Football: six on each side, on grass. */
import { FIELD, GOAL, GOAL_HALF } from '../plan/stadium';
import type { Rules } from './goals';

export const FOOTBALL: Rules = {
  thing: 'matchball',
  dress: ['home', 'guest', 'keeper'],
  field: FIELD,
  edge: [FIELD[0] + 0.6, FIELD[1] + 2],
  goal: GOAL,
  half: GOAL_HALF,
  high: 2,
  run: 5.4,
  pass: 11,
  shot: 17,
  roll: 3.4,
  lift: [3, 3.6],
  range: 13,
  saved: 0.7,
  lineup: [[-25.6, 0], [-14, -5.6], [-14, 5.6], [-3, 0], [7, -5], [7, 5]],
};
