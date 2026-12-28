/** Places that a city has only one of, or a few far apart. Nobody is told about them before they have been found once, in any run. */
import type { Area } from './face';

export const FINDS = ['dam', 'funfair', 'launch', 'mall'] as const satisfies readonly Area[];
export type Find = (typeof FINDS)[number];

export const isFind = (a: Area): a is Find => (FINDS as readonly Area[]).includes(a);

/** So close to one of them the map says that there is something, but not what. */
export const RUMOUR = 400;
