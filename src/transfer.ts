/** Takes all progress from one device or address to another, as a text or as a file. */
import { defaultSave, parseSave, type Save } from './save';

/** In front of every copy, so that no other text is taken for one. */
const HEAD = 'ABYSS1:';
/** Far more than any save will ever need. */
const LIMIT = 200_000;

export const FILE_NAME = 'downtown-abyss-progress.txt';

export function pack(save: Save): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...save, open: null }));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return HEAD + btoa(s);
}

/** Null when the text is not a copy, or only a part of one. */
export function unpack(text: string): Save | null {
  // Mail and chat programs like to break long lines.
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(HEAD) || t.length > LIMIT) return null;
  try {
    const bytes = Uint8Array.from(atob(t.slice(HEAD.length)), (c) => c.charCodeAt(0));
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || !('version' in data) || !('totals' in data)) return null;
    return parseSave(raw);
  } catch {
    return null;
  }
}

/** Puts another save in the place of this one. Everybody keeps the same object. */
export function replace(save: Save, by: Save): void {
  Object.assign(save, by);
}

/** Forgets everything that was achieved. Settings are not progress, and nobody has to learn the controls again. */
export function wipe(save: Save): void {
  const { settings, taught, world } = save;
  Object.assign(save, defaultSave(), { settings, taught, world });
}
