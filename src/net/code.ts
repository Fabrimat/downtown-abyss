/** The code of a shared city. In a file of its own, so that the title can read one before the rest is there. */

/** What a code is made of: nothing that looks like something else. */
export const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE = 6;

/** A code as somebody has typed it, or null. */
export function readCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}
