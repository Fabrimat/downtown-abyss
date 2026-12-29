# The online part

There is none, unless whoever builds the game names a service that it may ask:

```sh
ONLINE_ADDRESS=https://online.example npm run build
```

The address is a host and nothing behind it, with https (or `http://localhost:3000` while developing). Without it `__ONLINE__` in the code is empty, the branches behind it are thrown away, and the game has no entry for it, asks nobody and is the same file for file as if `src/online` were not there. `tests/online.test.ts` builds the game and looks for what would give it away.

The service needs an address of its own, not the one of the game: the service worker answers every page there with the game. It has to know the address of the game as the one to come back to, exactly as it is without `index.html` and without anything behind it.

With an address the title has one more file, the account. There one can sign in, sign out and delete the account, choose a name and a picture, and open the leaderboards. The rest of the game waits for nothing.

| File | |
| --- | --- |
| `src/online/client.ts` | talks to the service and keeps the session |
| `src/online/index.ts` | the entry on the title, the page of the account, and what the game tells |
| `src/online/profile.ts`, `src/online/avatars.ts` | the page for the name and the picture |
| `src/online/boards.ts` | the page of the leaderboards |
| `src/online/ranked.ts` | keeps and sends the runs that count for them |
| `src/online/words.ts` | its texts, in every language. They are not in `src/lang`, or every build would have them |
| `src/online/online.css` | its few styles |

## Rules

- Nobody is asked before the player opens the page, comes back from signing in, or ends a run that counts for the boards. A result that could not be sent is tried again when the game starts, when another run begins and after signing in. An answer that takes more than five seconds is none.
- A page only shows what the service has: without names or boards there is no way to them.
- When the service is away the page says so, and nothing else changes.
- The session is under `downtown-abyss session` in the storage of the browser, in none of the saves and in no copy of the progress. It is sent in the header `Authorization` and appears in no address, message or log. The service worker leaves other addresses alone, so no answer gets into the offline copy.
- An answer of 401 means that the session has ended. The game forgets it and goes on.

## Signing in

The game makes a random text, the verifier, keeps it for ten minutes under `downtown-abyss signing-in`, and opens `/v1/auth/google` with its SHA-256 and the address to come back to. The way back has `#signin=` with a code or `#signin-error=` with a reason behind the address. The game takes that away and exchanges the code, together with the verifier, for a session. So a code that somebody else has seen, or sent, is worth nothing.

A service for trying things out gives `fake` as its `playClientId`. The page then says that the sign-in is invented.

## Runs that count

Only runs that are begun on the page of the leaderboards count for them, never an ordinary one. The page says what is sent before the run begins. The service chooses the city and gives a ticket for it; for the city of the day there is one a day. The rest is as in any run with hunger: it can be left and taken up again, and it is in the records of this device.

Beside the save, under `downtown-abyss ranked`, stands what such a run has reached so far, written whenever the run is kept. When it is over it is sent: points, time, mass, level, meals, helicopters, lids, what was eaten by kind, the version of the city and that of the game. A run is also over when another one begins. A result that cannot be sent waits, and one of another account waits until that is signed in again. Whether it comes too late is for the service to say, because the clock of the device may be wrong; a week after the end of its ticket the game gives it up. It is in no copy of the progress. The city of the day cannot be begun again after the first point, only gone on with. The name under which the next ticket is asked for is under `downtown-abyss next-ticket` until a run begins with it, so that turning back uses up no ticket. The tools and the autoplayer cannot begin such a run.

The name of another player can be reported with the button behind it. Nothing is hidden by that alone.

## Tests

`npm run e2e` only checks that an ordinary build asks nobody, and so do the checks of a pull request. The tests of the page play the service themselves. They need a build with an address and are run by hand after a change in `src/online` or on the title:

```sh
export ONLINE_ADDRESS=https://online.example
npm run build
npx playwright test --project=smoke e2e/online.spec.ts e2e/boards.spec.ts e2e/title.spec.ts
```
