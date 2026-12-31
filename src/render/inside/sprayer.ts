/* eslint-disable @typescript-eslint/no-unused-vars -- what it will need, so that its callers are written already */
/**
 * What the sprayer shows while it works: its cone and its lamp. For now nothing. The machine itself is a thing of
 * the hall like the others, and scene.ts turns it.
 */
import { Group } from 'three';
import type { Sprayer } from '../../sim/inside/sprayer';

/** In the scene of the hall, at 0, 0, 0. */
export const cone = new Group();

export function drawSprayer(_sprayer: Sprayer): void {}
