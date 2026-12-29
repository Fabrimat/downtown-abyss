/** Takes all progress from one device or address to another, as a text or as a file. */
import { parseKept, type Kept, type State } from './kept';
import { dump, parseMuseum, type Museum } from './museum';
import { cityOf, defaultSave, parseSave, type Save } from './save';

/** In front of every copy, so that no other text is taken for one. */
const HEAD = 'ABYSS1:';
/** Far more than any save will ever need, with a long run in it. */
const LIMIT = 200_000;

export const FILE_NAME = 'downtown-abyss-progress.txt';

/** Everything that a copy brings. */
export interface Copy extends State {
  /** Null in a copy from before there was one. It says nothing about the one that is here. */
  museum: Museum | null;
}

/** The run that was left goes along, and the museum. Versions that do not know them leave them out. */
export function pack(save: Save, kept: Kept | null = null, museum: Museum | null = null): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...save, open: kept ? save.open : null, run: kept, ...(museum ? { museum: dump(museum) } : {}) }));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return HEAD + btoa(s);
}

/** Null when the text is not a copy, or only a part of one. */
export function unpack(text: string): Copy | null {
  // Mail and chat programs like to break long lines.
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(HEAD) || t.length > LIMIT) return null;
  try {
    const bytes = Uint8Array.from(atob(t.slice(HEAD.length)), (c) => c.charCodeAt(0));
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || !('version' in data) || !('totals' in data)) return null;
    const save = parseSave(raw);
    return { save, kept: 'run' in data ? parseKept(data.run) : null, museum: 'museum' in data ? parseMuseum(data.museum, save) : null };
  } catch {
    return null;
  }
}

/** Puts another save in the place of this one. Everybody keeps the same object, and the device its name. */
export function replace(save: Save, by: Save): void {
  Object.assign(save, by, { device: save.device, world: cityOf(save, by) });
}

/** Forgets everything that was achieved. Settings are not progress, and nobody has to learn the controls again. */
export function wipe(save: Save): void {
  const { settings, settingsMark, taught, learned, world, device } = save;
  Object.assign(save, defaultSave(), { settings, settingsMark, taught, learned, world, device });
}
