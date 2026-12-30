/** The pictures that players can choose: things that the hole likes to eat. The service only knows their names. */
import { el, icon } from '../ui/dom';
import { svg } from '../ui/icons';

const DRAWN = {
  pigeon: '<path d="M4 9l3-1a4 4 0 0 1 7 1c0 2 6 4 7 8h-8a7 7 0 0 1-7-7zM11 17v4M14 17v4M9 8v.1"/>',
  cat: '<path d="M5 21V4l4 4h6l4-4v17zM9 12v.1M15 12v.1M10.500 16l1.500 1 1.500-1"/>',
  duck: '<path d="M3 9l4-1a4 4 0 0 1 8 0c0 2-1 3-1 4l7-1c0 6-3 9-8 9s-8-3-6-9zM10 7v.1"/>',
  cone: '<path d="M10 3h4l4 17H6zM3 20h18M8.500 10h7M7.300 15h9.400"/>',
  lamp: '<path d="M8 21V7a4 4 0 0 1 8 0v1M13 8h6v3h-6zM5 21h6M15 14v1M17 14v1"/>',
  tram: '<path d="M6 7h12v11H6zM6 12h12M12 7V3M8 3h8M9 15v.1M15 15v.1M4 21h16"/>',
  hydrant: '<path d="M8 21V9a4 4 0 0 1 8 0v12M6 21h12M6 9h12M5 13h3M16 13h3M12 13v3"/>',
  bench: '<path d="M4 7h16M4 11h16M3 15h18M6 15v5M18 15v5M6 7v8M18 7v8"/>',
  stamp: '<path d="M9 13V9a3.500 3.500 0 1 1 6 0v4h4v4H5v-4zM5 20.500h14"/>',
  kiosk: '<path d="M4 9l2-5h12l2 5zM6 9v12h12V9M9 9v5h6V9M4 21h16"/>',
  statue: '<circle cx="12" cy="5" r="2"/><path d="M9 16V9h6v7M9 10l-3 3M15 10l4-3M7 16h10v5H7z"/>',
  helicopter: '<path d="M5 5h14M12 5v4M8 9h6a5 5 0 0 1 5 5v1h-9a4 4 0 0 1-4-4L3 9.500M9 19h10M12 15v4M16 15v4"/>',
} as const;

export type Avatar = keyof typeof DRAWN;
export const AVATARS = Object.keys(DRAWN) as Avatar[];
/** What the service calls it. */
export const idOf = (a: Avatar): string => `avatar-${a}`;
export const sign = (a: Avatar): string => svg(DRAWN[a]);

/** Only for the eye: the name stands beside it. One that this version does not know is the first letter of the name. */
export function picture(avatar: string, name: string): HTMLElement {
  const known = AVATARS.find((a) => idOf(a) === avatar);
  const e = known ? icon(sign(known), 'avatar icon') : el('span', 'avatar', [...name][0]?.toUpperCase() ?? '');
  e.setAttribute('aria-hidden', 'true');
  return e;
}
