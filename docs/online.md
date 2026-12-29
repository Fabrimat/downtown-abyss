# The online part

There is none, unless whoever builds the game names a service that it may ask:

```sh
ONLINE_ADDRESS=https://online.example npm run build
```

The address is a host and nothing behind it, with https (or `http://localhost:3000` while developing). Without it `__ONLINE__` in the code is empty, the branches behind it are thrown away, and the game has no entry for it, asks nobody and is the same file for file as if `src/online` were not there. `tests/online.test.ts` builds the game and looks for what would give it away.

The service needs an address of its own, not the one of the game: the service worker answers every page there with the game. It has to know the address of the game as the one to come back to, exactly as it is without `index.html` and without anything behind it.

With an address the title has one more file, the account. There one can sign in, sign out and delete the account. The rest of the game does not know about it and waits for nothing.

| File | |
| --- | --- |
| `src/online/client.ts` | talks to the service and keeps the session |
| `src/online/index.ts` | the entry on the title and the page |
| `src/online/words.ts` | its texts, in every language. They are not in `src/lang`, or every build would have them |
| `src/online/online.css` | its few styles |

## Rules

- Nobody is asked before the player opens the page, or comes back from signing in. An answer that takes more than five seconds is none.
- When the service is away the page says so, and nothing else changes.
- The session is under `downtown-abyss session` in the storage of the browser, in none of the saves and in no copy of the progress. It is sent in the header `Authorization` and appears in no address, message or log. The service worker leaves other addresses alone, so no answer gets into the offline copy.
- An answer of 401 means that the session has ended. The game forgets it and goes on.

## Signing in

The game makes a random text, the verifier, keeps it for ten minutes under `downtown-abyss signing-in`, and opens `/v1/auth/google` with its SHA-256 and the address to come back to. The way back has `#signin=` with a code or `#signin-error=` with a reason behind the address. The game takes that away and exchanges the code, together with the verifier, for a session. So a code that somebody else has seen, or sent, is worth nothing.

A service for trying things out gives `fake` as its `playClientId`. The page then says that the sign-in is invented.

## Tests

`npm run e2e` only checks that an ordinary build asks nobody, and so do the checks of a pull request. The tests of the page play the service themselves. They need a build with an address and are run by hand after a change in `src/online` or on the title:

```sh
export ONLINE_ADDRESS=https://online.example
npm run build
npx playwright test --project=smoke e2e/online.spec.ts e2e/title.spec.ts
```
