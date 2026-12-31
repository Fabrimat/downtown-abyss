/**
 * The real cities that have an address of their own: `messina/` below that of the game. The build writes a page
 * there, which is the page of the game with words and a picture of its own, see vite.config.ts. One more city is
 * one more line here, and its picture in public/store/.
 */
export const CITY_PAGES = [
  { city: 'messina', title: 'Downtown Abyss: Messina', description: 'Messina, seen by the hole under it. Eat the streets around the Duomo, in your browser.' },
] as const;

/** Where the game is published: whoever shows a page to others wants whole addresses. */
export const PUBLISHED = 'https://fabrimat.github.io/downtown-abyss/';
