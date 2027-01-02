/**
 * What may be painted on the ground of a block. The converter writes their numbers into the map, so a new one goes at the end.
 * `lawn` has a kerb, `step` is the edge of a step, `slabs` are light and dark in turn, `flight` is a street of steps, which has
 * half its width, the number of its steps and its middle line instead of corners. `isle` is a lawn that lies on a pavement.
 * `tar` is asphalt that lies over the pavement and any street for people, and `paint` lies on it.
 * `nose` is red paving that lies over the street as `tar` does, at the end of a strip between two carriageways.
 */
export const FLOORS = ['lawn', 'stone', 'step', 'slabs', 'flight', 'grey', 'earth', 'pond', 'paint', 'red', 'rubber', 'isle', 'dark', 'pink', 'stripe', 'tar', 'walk', 'cross', 'rust', 'mat', 'nose', 'lava'] as const;
