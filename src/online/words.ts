/**
 * The texts of the online part. They are not in src/lang because a game without an address for it
 * does not have them. The rules are those of docs/languages.md.
 */
import { spoken, wanted, type Lang } from '../lang';

const en = {
  title: 'Account',
  in: 'Signed in',
  out: 'Not signed in',
  since: 'Account made on {day}',
  why: 'The game is the same with and without an account.',
  sign_in: 'Sign in',
  sign_in_test: 'Sign in with an invented name',
  sign_out: 'Sign out',
  sign_out_note: 'Only on this device. The account stays.',
  remove: 'Delete the account',
  remove_note: 'At once and for good.',
  remove_do: 'Delete',
  remove_sure: 'Delete the account?',
  remove_what: 'The account and everything stored with it are deleted at once. This cannot be undone.',
  remove_stays: 'Your progress on this device stays.',
  again: 'Try again',
  test: 'Only a test.',
  test_note: 'This sign-in is invented. Type any name on the next page, but not your own. There is no password, and anybody can use the same name. Everything here may be deleted at any time.',
  asking: 'Asking the counter...',
  signing_in: 'Signing in...',
  signed_in: 'You are signed in.',
  signed_out: 'You are signed out.',
  signed_out_here: 'You are signed out on this device. The counter did not answer, so it has not heard of it.',
  gone: 'The account is deleted.',
  away: 'The counter does not answer. The game goes on without it, and nothing on this device is lost.',
  busy: 'Too many requests. Try again in a few minutes.',
  over: 'The sign-in has ended. Sign in again if you like.',
  over_before: 'The sign-in had ended already. If the account still exists, sign in again to delete it.',
  no: 'Signing in is not possible at the moment. The game goes on without it.',
  cancelled: 'Nobody was signed in.',
  late: 'That took too long, or began in another browser. Please sign in again.',
  room: 'This browser does not let the game keep a sign-in. Private windows often do not.',
  failed: 'Signing in did not work. Please try again.',
  kept: 'The counter did not confirm it, so the account may still be there. Please try again later.',
};

type Words = Record<keyof typeof en, string>;

const it: Words = {
  title: 'Account',
  in: 'Accesso effettuato',
  out: 'Accesso non effettuato',
  since: 'Account creato: {day}',
  why: 'Il gioco è lo stesso con o senza account.',
  sign_in: 'Accedi',
  sign_in_test: 'Accedi con un nome inventato',
  sign_out: "Esci dall'account",
  sign_out_note: "Solo su questo dispositivo. L'account resta.",
  remove: "Elimina l'account",
  remove_note: 'Subito e per sempre.',
  remove_do: 'Elimina',
  remove_sure: "Eliminare l'account?",
  remove_what: "L'account e tutto ciò che contiene vengono eliminati subito. Non si può tornare indietro.",
  remove_stays: 'I progressi su questo dispositivo restano.',
  again: 'Riprova',
  test: 'Solo una prova.',
  test_note: "Questo accesso è finto. Nella prossima pagina scrivi un nome qualsiasi, ma non il tuo. Non c'è password, e chiunque può usare lo stesso nome. Tutto ciò che c'è qui può essere eliminato in qualsiasi momento.",
  asking: 'Chiediamo allo sportello...',
  signing_in: 'Accesso in corso...',
  signed_in: "L'accesso è riuscito.",
  signed_out: "Uscita dall'account effettuata.",
  signed_out_here: "Uscita dall'account effettuata su questo dispositivo. Lo sportello non risponde, quindi non ne ha saputo nulla.",
  gone: "L'account non esiste più.",
  away: 'Lo sportello non risponde. Il gioco va avanti lo stesso, e su questo dispositivo non si perde nulla.',
  busy: 'Troppe richieste. Riprova tra qualche minuto.',
  over: "L'accesso è scaduto. Se vuoi, accedi di nuovo.",
  over_before: "L'accesso era già scaduto. Se l'account esiste ancora, accedi di nuovo per eliminarlo.",
  no: 'Al momento non è possibile accedere. Il gioco va avanti lo stesso.',
  cancelled: 'Accesso annullato.',
  late: "È passato troppo tempo, o l'accesso è iniziato in un altro browser. Accedi di nuovo.",
  room: "Questo browser non permette al gioco di ricordare l'accesso. Le finestre private spesso non lo permettono.",
  failed: "L'accesso non è riuscito. Riprova.",
  kept: "Lo sportello non ha confermato, quindi l'account potrebbe esserci ancora. Riprova più tardi.",
};

export const WORDS: Record<Lang, Words> = { en, it };

export type Word = keyof typeof en;

/** The words for a key, in the language that the game speaks now. */
export const say = (key: Word): string => WORDS[wanted(spoken())][key];
