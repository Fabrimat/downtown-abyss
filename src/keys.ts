/**
 * Which key does what. The arrows, Space and Escape always steer, gulp and pause, so nobody can lock
 * themselves out: the keys in here come on top, and go first when they meet.
 */
export const ACTS = ['up', 'left', 'down', 'right', 'gulp', 'map', 'case', 'sight', 'pause'] as const;
export type Act = (typeof ACTS)[number];
export type Keys = Record<Act, string>;

export const USUAL_KEYS: Readonly<Keys> = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', gulp: 'Space', map: 'KeyM', case: 'KeyC', sight: 'KeyV', pause: 'KeyP' };
const ALWAYS: Readonly<Record<string, Act>> = { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right', Space: 'gulp', Escape: 'pause' };

/** Those with a meaning of their own, here or in the browser, stay what they are. F is for full screen. */
export const usable = (code: string): boolean =>
  code !== '' && (code === 'Space' || !(code in ALWAYS)) && !/^(KeyF|Tab|Enter|NumpadEnter|F\d+|(Meta|Control|Alt|Shift|OS)(Left|Right)|CapsLock|NumLock|ContextMenu|Unidentified)$/.test(code);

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

/** For what has lost its key to the gulp: one more than can be taken. */
const SPARE = [...Object.values(USUAL_KEYS).filter((k) => k !== 'Space'), 'KeyE', 'KeyQ'];

/** Gives a key to something. Whatever had it before gets the other one in exchange. */
export function assign(keys: Keys, act: Act, code: string): boolean {
  // Space presses the button that has the focus. With another meaning it would do both.
  if (!usable(code) || (code === 'Space' && act !== 'gulp')) return false;
  const other = ACTS.find((a) => keys[a] === code);
  const old = keys[act];
  keys[act] = code;
  if (other && other !== act) keys[other] = old === 'Space' ? SPARE.find((k) => !ACTS.some((a) => keys[a] === k))! : old;
  return true;
}

/** Keys from a save. One that is not possible, or there twice, brings all the usual ones back. */
export function parseKeys(v: Record<string, unknown>): Keys {
  const out: Keys = { ...USUAL_KEYS };
  for (const a of ACTS) {
    const code = v[a];
    if (typeof code === 'string') out[a] = code;
  }
  // It came later: whoever has given its key to something else keeps that.
  if (typeof v['sight'] !== 'string' && ACTS.some((a) => a !== 'sight' && out[a] === out.sight)) out.sight = SPARE.find((k) => !ACTS.some((a) => out[a] === k))!;
  const fine = ACTS.every((a) => out[a].length < 24 && usable(out[a]) && (out[a] !== 'Space' || a === 'gulp')) && new Set(Object.values(out)).size === ACTS.length;
  return fine ? out : { ...USUAL_KEYS };
}

/** What is printed on the keys of this keyboard, where the browser tells. */
let printed: ReadonlyMap<string, string> | null = null;

export async function readKeyboard(): Promise<void> {
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } };
  printed = (await keyboard?.getLayoutMap?.().catch(() => null)) ?? null;
}

export const keyName = (code: string): string => (printed?.get(code) ?? code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')).toUpperCase();
