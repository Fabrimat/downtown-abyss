/** The texts on the way in, see door.ts. All others are in words.ts. The rules are those of docs/languages.md. */
import type { Lang } from '../lang';

const en = {
  title: 'Play with a friend',
  alone: 'Alone',
  with: 'With a friend',
  open: 'Open a city',
  have_code: 'I have a code',
  code: 'Code from your friend',
  join: 'Join',
  bad_code: 'A code has 6 letters or numbers.',
  called: 'Your name:',
  other_name: 'Another name',
  how: 'How it works',
  why: 'Each hole has its own hunger, and the points are added up. What one of you eats is gone for both.',
  why_closed: 'Whoever closes opens again beside the other after 15 seconds. When both are closed it is over.',
  why_dept: 'When the Department brings the cork to your friend, eat the orange trucks around that hole.',
  why_cards: 'Each of you picks cards of your own, whenever you like. The city does not wait.',
  untouched: 'Your records and your own run stay as they are.',
};

const it: typeof en = {
  title: 'Gioca con un amico',
  alone: 'Da solo',
  with: 'Con un amico',
  open: 'Apri una città',
  have_code: 'Ho un codice',
  code: 'Codice del tuo amico',
  join: 'Entra',
  bad_code: 'Un codice ha 6 lettere o numeri.',
  called: 'Il tuo nome:',
  other_name: 'Un altro nome',
  how: 'Come funziona',
  why: 'Ogni buco ha la sua fame, e i punti si sommano. Quello che mangia uno sparisce per tutti e due.',
  why_closed: "Chi si chiude si riapre accanto all'altro dopo 15 secondi. Quando siete chiusi tutti e due è finita.",
  why_dept: 'Quando il Dipartimento porta il tappo dal tuo amico, mangia i camion arancioni intorno a quel buco.',
  why_cards: 'Ognuno sceglie le proprie carte, quando vuole. La città non aspetta.',
  untouched: 'I tuoi record e la tua partita restano come sono.',
};

export const DOOR: Record<Lang, typeof en> = { en, it };
