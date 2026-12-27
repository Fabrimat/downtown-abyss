/**
 * The few texts that are needed before anything else is there, in every language: they are written
 * into the page itself, and shown when the game cannot start. Keep them short. This table is also
 * the list of languages.
 */
export const EARLY = {
  en: {
    /** The language in its own words, for the settings. */
    name: 'English',
    title: 'Downtown Abyss',
    description: 'You are a newborn abyss under an endless city. Stay hungry, or be filled in.',
    /** For the shop windows of browsers and phones, in manifest.webmanifest. */
    manifest: 'You are a newborn abyss under an endless city.',
    scene: 'A city seen from above, with a hole in it',
    boot: 'Digging...',
    stale: 'The city did not load.',
    again: 'Try again',
    noscript: 'Downtown Abyss needs JavaScript.',
  },
  it: {
    name: 'Italiano',
    title: 'Downtown Abyss',
    description: 'Sei un abisso appena nato sotto una città senza fine. Mangia, o ti asfaltano.',
    manifest: 'Sei un abisso appena nato sotto una città senza fine.',
    scene: "Una città vista dall'alto, con una buca in mezzo",
    boot: 'Scavi in corso...',
    stale: 'La città non si è presentata.',
    again: 'Riprova',
    noscript: 'Downtown Abyss ha bisogno di JavaScript.',
  },
};

export type Lang = keyof typeof EARLY;
export const LANGS = Object.keys(EARLY) as Lang[];

/**
 * The language to use: what the player has chosen, or the first one of the device that there is, or
 * English. Also runs inside the page, before everything else, so it can use nothing from outside.
 */
export function pick(chosen: string, device: readonly string[], known: readonly string[]): string {
  for (const tag of [chosen, ...device]) {
    const code = String(tag).toLowerCase().split('-')[0]!;
    if (known.includes(code)) return code;
  }
  return 'en';
}
