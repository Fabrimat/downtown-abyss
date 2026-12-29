/** A museum in which somebody and a car were eaten, and nobody has looked at the car yet. */
import type { Page } from '@playwright/test';
import { MUSEUM_KEY } from '../src/museum';

const EATEN = { v: 1, opened: '2026-12-01', late: true, kinds: { person: [41, '2026-12-28', 'Gravelton', 0], car: [3, '2026-12-28', 'Gravelton', 1] } };

/** Before the page is opened. */
export const eaten = (page: Page): Promise<unknown> => page.addInitScript(([key, all]) => (localStorage[key as string] ??= JSON.stringify(all)), [MUSEUM_KEY, EATEN] as const);
