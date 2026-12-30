# The online part

There is none, unless whoever builds the game names a service that it may ask:

```sh
ONLINE_ADDRESS=https://online.example npm run build
```

The address is a host and nothing behind it, with https (or `http://localhost:3000` while developing). Without it `__ONLINE__` in the code is empty, the branches behind it are thrown away, and the game has no entry for it, asks nobody and is the same file for file as if `src/online` were not there. `tests/online.test.ts` builds the game and looks for what would give it away.

The service needs an address of its own, not the one of the game: the service worker answers every page there with the game. It has to know the address of the game as the one to come back to, exactly as it is without `index.html` and without anything behind it.

With an address the title has one more file, the account. There one can sign in, sign out and delete the account, choose a name and a picture, and open the leaderboards. Progress and the run in progress are found again on every device that is signed in. The rest of the game waits for nothing.

| File | |
| --- | --- |
| `src/online/client.ts` | talks to the service and keeps the session |
| `src/online/index.ts` | the entry on the title, the page of the account, and what the game tells |
| `src/online/profile.ts`, `src/online/avatars.ts` | the page for the name and the picture |
| `src/online/boards.ts` | the page of the leaderboards |
| `src/online/ranked.ts` | keeps and sends the runs that count for them |
| `src/online/saves.ts` | brings the progress here and that of the account to the same state |
| `src/online/merge.ts` | makes one progress of two |
| `src/online/playing.ts` | in which windows somebody plays |
| `src/online/progress.ts` | when that is done, and what the page says about it |
| `src/online/words.ts` | its texts, in every language. They are not in `src/lang`, or every build would have them |
| `src/online/online.css` | its few styles |

## Rules

- Without an account nobody is asked before the player opens the page. With one, progress goes there and comes from there, see below, and so do the results of runs that count for the boards. A result that could not be sent is tried again when the game starts, when another run begins and after signing in. An answer that takes more than five seconds is none; for progress it is twenty.
- A page only shows what the service has: without names or boards there is no way to them.
- When the service is away the page says so, and nothing else changes.
- The session is under `downtown-abyss session` in the storage of the browser, in none of the saves, in no copy of the progress and not in what the account is told. It is sent in the header `Authorization` and appears in no address, message or log. The service worker leaves other addresses alone, so no answer gets into the offline copy.
- An answer of 401 means that the session has ended. The game forgets it and goes on.

## Signing in

The game makes a random text, the verifier, keeps it for ten minutes under `downtown-abyss signing-in`, and opens `/v1/auth/google` with its SHA-256 and the address to come back to. The way back has `#signin=` with a code or `#signin-error=` with a reason behind the address. The game takes that away and exchanges the code, together with the verifier, for a session. So a code that somebody else has seen, or sent, is worth nothing.

A service for trying things out gives `fake` as its `playClientId`. The page then says that the sign-in is invented.

## Runs that count

Only runs that are begun on the page of the leaderboards count for them, never an ordinary one. The page says what is sent before the run begins. The service chooses the city and gives a ticket for it; for the city of the day there is one a day. The rest is as in any run with hunger: it can be left and taken up again, and it is in the records of this device.

Beside the save, under `downtown-abyss ranked`, stands what such a run has reached so far, written whenever the run is kept. When it is over it is sent: points, time, mass, level, meals, helicopters, lids, what was eaten by kind, the version of the city and that of the game. A run is also over when another one begins. A result that cannot be sent waits, and one of another account waits until that is signed in again. Whether it comes too late is for the service to say, because the clock of the device may be wrong; a week after the end of its ticket the game gives it up. It is in no copy of the progress. The city of the day cannot be begun again after the first point, only gone on with. The name under which the next ticket is asked for is under `downtown-abyss next-ticket` until a run begins with it, so that turning back uses up no ticket. The tools and the autoplayer cannot begin such a run.

The name of another player can be reported with the button behind it. Nothing is hidden by that alone.

## Progress on every device

The service keeps one state for each account and never looks inside. It has a number that is another one after every change. A state that was not made from the last one is refused; then the game fetches that one, puts both together and sends again. So nothing is ever written over that nobody has seen.

What is sent is the save with the museum in it, without the name of the device and without the settings that belong to its screen, speaker or hands (`OF_DEVICE` in `merge.ts`). Beside it goes the run in progress, with its ticket if it counts for the boards. Nothing in it makes an entry on a board: only a result with a ticket does.

### When

- At the start, on the title, when somebody comes back to the window, after signing in and at the end of a run. The same is not asked twice within 15 seconds.
- During a run at most once a minute, on pause, and when the page goes into the background.
- Something new from there is only taken over on the title or on the page of the account, never under the hands of somebody who plays, here or in another window: a window with a run in it holds a lock (`navigator.locks`). All its parts are written as one: if the page closes in between, the next start does the rest (`downtown-abyss sync-plan`).

### How two states become one

`join()` in `kept.ts` takes the larger number of each side, because it cannot know what both have in common. Here that is known: under `downtown-abyss sync` stands what this device had when the account last heard from it (`was`). So what was earned here since then is added to what is there.

| Part | Rule |
| --- | --- |
| Totals, counts that add up (`ADDED`), the museum | there, and what came here since |
| Best values, permits | the better one |
| Records, areas, mutations, seasons | put together |
| Settings, look, language | what was changed here since then, or else what is there |
| The same run on both sides | the newer copy goes on. If it has ended in two places it counts once, with the result that came first |
| The run in progress, if this device has not touched it since the account got it | what the account has now, also when that is none |
| Two different runs | the player chooses; the other one counts with the score it had, and for the boards if it has a ticket |
| All progress deleted, or a copy brought in | takes the place of what is there. What another device has not sent yet is added again |

A counter for each device goes along in the state (`seen`). When an answer gets lost, or the page closes before it comes, that counter says whether the message had arrived, and nothing counts twice.

### Somebody who has played before

When there is progress here and in an account that this device has never met, the page asks whether it belongs together. Until then nothing changes. If it does, both are added, unless they have a run in common: then one is a copy of the other, and the larger numbers count. If not, the progress here is put aside under `downtown-abyss aside` and comes back after signing out, as soon as nobody plays.

When the progress here was saved with another account, the page asks as well, and says so. The other account may be gone, and then nothing else could bring it back. If it is put aside, it comes back when the other account signs in here.

After signing out the progress stays, unless there was one that was put aside. Whoever deletes it then, or brings in a copy, only changes this device: the account keeps what it has. While somebody is signed in, both questions say that they are about all devices. A question that did not say so, because the progress only became that of the account while it was open, changes nothing but this device. So does one that was about an account that is not signed in any more when it is answered.

If two accounts are joined and this device had put the progress of one of them aside, what was not sent of it before stays aside.

### Versions

`FORMAT` in `merge.ts` goes up when an older version would lose something of what is sent. An older game then sends nothing, says that it wants an update, and adds its part after that. `tests/saves.test.ts` notices a new part of the save, and a new permit, mutation, look or area: an older version drops what is not in its lists, and other devices would take it for deleted. A run from another version of the city stays in the account for whoever can go on with it, until another run takes its place; then its score counts.

The service takes 64 kB of progress and 128 kB of a run. A longer run stays on its device, and the rest is sent without it.

## Tests

`npm run e2e` only checks that an ordinary build asks nobody, and so do the checks of a pull request. The tests of the page play the service themselves. They need a build with an address and are run by hand after a change in `src/online` or on the title:

```sh
export ONLINE_ADDRESS=https://online.example
npm run build
npx playwright test --project=smoke e2e/online.spec.ts e2e/boards.spec.ts e2e/saves.spec.ts e2e/title.spec.ts
```
