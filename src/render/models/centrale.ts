/** Messina Centrale. Repeat along local x every eight metres, including the platform. */
import type { Geo } from '../geometry';
import { LAMP, LIGHT, STONE, YELLOW } from './parts';

const TRAVERTINE = 0xe7d9be;
const PLINTH = 0x88847e;

export const CENTRALE = {
  centralebay(g: Geo) {
    // One concrete pier per bay. Keep both edges clear for boarding.
    g.box(0, 0, 0, 8, 0.66, 7.1, PLINTH).box(0, 0.66, 0, 8, 0.14, 7.2, STONE);
    for (const s of [-1, 1]) g.box(0, 0.8, s * 3.06, 8, 0.03, 0.22, YELLOW);
    g.box(0, 0.8, 0, 1.18, 0.46, 1.44, PLINTH).box(0, 1.26, 0, 1.1, 3.2, 1.36, TRAVERTINE);
    g.box(0, 2.58, 0, 1.16, 0.09, 1.42, PLINTH);

    // The soffit slopes up from the centre to a thin continuous lip.
    g.box(0, 4.46, 0, 8, 0.46, 1.36, TRAVERTINE, 0, 0, 1, 5);
    g.box(0, 4.92, 0, 8, 0.18, 7.2, TRAVERTINE).box(0, 5.1, 0, 8, 0.1, 7.06, 0xb9b5ae);
    for (const s of [-1, 1]) {
      g.box(0, 4.49, s * 1.45, 2.1, 0.19, 0.26, PLINTH).box(0, 4.43, s * 1.45, 1.96, 0.06, 0.2, LIGHT, 0, LAMP);
    }
  },
};
