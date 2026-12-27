/**
 * Which key does what. The arrows, Space and Escape always steer, gulp and pause, so nobody can lock
 * themselves out: the keys in here come on top, and go first when they meet.
 */
export const ACTS = ['up', 'left', 'down', 'right', 'gulp', 'map', 'case', 'pause'] as const;
export type Act = (typeof ACTS)[number];
export type Keys = Record<Act, string>;

export const USUAL_KEYS: Readonly<Keys> = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', gulp: 'Space', map: 'KeyM', case: 'KeyC', pause: 'KeyP' };
const ALWAYS: Readonly<Record<string, Act>> = { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right', Space: 'gulp', Escape: 'pause' };

/** Those with a meaning of their own, here or in the browser, stay what they are. */
export const usable = (code: string): boolean =>
  code !== '' && (code === 'Space' || !(code in ALWAYS)) && !/^(Tab|Enter|NumpadEnter|F\d+|(Meta|Control|Alt|Shift|OS)(Left|Right)|CapsLock|NumLock|ContextMenu|Unidentified)$/.test(code);

export function actOf(code: string, keys: Keys): Act | null {
  return ACTS.find((a) => keys[a] === code) ?? ALWAYS[code] ?? null;
}

/** The city map knows its own keys. This is the one of them that means the same. */
const SAME: Partial<Record<Act, string>> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', gulp: 'Space', map: 'Escape' };
export function onMap(code: string, keys: Keys): { act: Act | null; code: string } {
  const act = actOf(code, keys);
  return { act, code: (act && SAME[act]) ?? code };
}

/** One of the player's own choice, or Space: not an arrow and not Escape. */
export const isOwn = (code: string): boolean => code === 'Space' || !(code in ALWAYS);

/** Gives a key to something. Whatever had it before gets the other one in exchange. */
export function assign(keys: Keys, act: Act, code: string): boolean {
  if (!usable(code)) return false;
  const other = ACTS.find((a) => keys[a] === code);
  if (other) keys[other] = keys[act];
  keys[act] = code;
  return true;
}

/** Keys from a save. One that is not possible, or there twice, brings all the usual ones back. */
export function parseKeys(v: Record<string, unknown>): Keys {
  const out: Keys = { ...USUAL_KEYS };
  for (const a of ACTS) {
    const code = v[a];
    if (typeof code === 'string') out[a] = code;
  }
  const fine = ACTS.every((a) => out[a].length < 24 && usable(out[a])) && new Set(Object.values(out)).size === ACTS.length;
  return fine ? out : { ...USUAL_KEYS };
}

/** What is printed on the keys of this keyboard, where the browser tells. */
let printed: ReadonlyMap<string, string> | null = null;

export async function readKeyboard(): Promise<void> {
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } };
  printed = (await keyboard?.getLayoutMap?.().catch(() => null)) ?? null;
}

export const keyName = (code: string): string => (printed?.get(code) ?? code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')).toUpperCase();
