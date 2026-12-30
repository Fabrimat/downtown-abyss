# Playing with a friend

Two holes in the same city: the same houses, the same cars, people, trains and animals. What one eats is gone for both. The code has room for four.

There is none of it, unless whoever builds the game names a session server:

```sh
SESSION_ADDRESS=https://sessions.example npm run build
```

The address is a host and nothing behind it, with https (or `http://localhost:8093` while developing). Without it `__SESSION__` in the code is empty, and the game has no entry for it, no code and asks nobody. `tests/friends.test.ts` builds the game and looks for what would give it away.

To try it out, the development server can be the session server as well, for pages on the same computer:

```sh
SESSION=1 npm run dev -- --host 127.0.0.1
```

## The rules

- On the title the button for playing with a friend stands beside the one that starts a run, and is there at once. It has two ways: open a city, or a code. Whoever opens one gets a code of six characters, and a link with its QR code. The other joins with any of them. There is no list of players or cities.
- Everybody has a name, which the others read above the hole. Without an account it is one from our list (`src/net/names.ts`), kept on the device, and one can draw another. Only its number goes over the line, so nobody can write anything to anybody. A session server that knows an account server can use the name of a profile instead, which comes with a signed ticket. Two players in one city never have the same name: the second one gets the next of the list.
- The run begins when the second one is there, or when the first one does not want to wait. The friend can still come later, and appears beside the other hole.
- Each hole has its own hunger and its own points. The points are added up for the team, those of somebody who has left as well. Holes pass through each other.
- Whoever closes opens again after 15 seconds beside the other, at most half as large as that one, with all points. When all are closed the run is over.
- There are four signs and no other way to talk: here, help, thanks, look.
- Whoever loses the connection has two minutes to come back. The hole stands still and is safe. A page that is loaded again finds its place as well. For the rules somebody who is away still counts as open.
- Nothing stops the city: it goes on behind the map, the pause and the cards.
- Each player has mutation cards of their own. At a new level no page opens: a button says how many times there is something to choose, and waits (or Enter, or the left shoulder of a gamepad). Whoever looks at the cards stands still and does not get hungry, but everything else goes on, the Department as well. They can be put aside again, and a hole that closes keeps them. There is no time limit.
- Not every card is dealt. Those that open a second hole, reach further than a gulp, take what is too large, or change what people, trains and boats do are only there for somebody who plays alone (`alone` in `src/sim/mutations.ts`): the friends would have to see it, and the session would have to know of it. However many cards make a hole faster, it gets no further than 2.2 times its usual speed.
- Each hole has a file of its own and pursuers of its own. Whoever hides is lost only for themselves. The page alone decides how much somebody is wanted, and the session only sends as many mixers as it is told. They are called back at 0.65 of 5 and not at 1, or the same mixer would come and go around the first stamp. A hole that is closed, or whose page is away or in the background, is not hunted.
- When the big operation begins around one hole, three orange trucks come to it. Each one that a friend eats holds the cork up for ten seconds, and with the last one the operation is over. Those that the hunted hole eats itself are replaced. The trucks are smaller when the friend is small, but never less than 0.6 of their size.
- Meanwhile vans drive to the friend and put fences across the way there. A fence holds a hole back until it is eaten, or one goes round.
- When two are highly wanted at once (4 of 5), the Department opens one file for both and wants to close them together: the big operation begins around each of them. None of them is kept away then. As long as they are less than 40 metres apart, everything comes at them: four mixers each, and corks that follow each other quickly. Further apart than 60 metres it has to divide itself: two mixers each, and slower corks. A truck that one eats around the other holds up both corks, and with the last truck it is over for both.
- If the operation was on around one of them already, it gets reinforcements: all of its time again, and a cork that takes two more bites. It does not get new trucks.
- Whoever brings down the helicopter or holds out is through with it. If only one is left, that is a big operation like any other, and the friend can help.
- Points, permits and records are those of playing alone and stay as they are. Only the museum gets what was eaten.

A shared city has a page load of its own, with `#play=` and the code behind the address, and a storage that writes nothing (`src/net/scratch.ts`). So it cannot touch the run that somebody has left. Until the window is closed the place and the state of the hole are in the session storage, under `downtown-abyss visit`.

## Who does what

| File | Does |
| --- | --- |
| `src/net/protocol.ts` | the messages: packed by hand for holes and bites, JSON for the players |
| `src/net/names.ts` | what the players are called |
| `src/net/moves.ts` | the message about everything that moves |
| `src/net/session.ts` | one city from the first player to the last, with the rules above. No sockets |
| `src/net/referee.ts` | decides what is gone from the city, and where a hole can be |
| `src/net/street.ts` | the streets of the session: one city in which everything moves, and what each page is told about it |
| `src/net/company.ts` | the way in, and the other holes, as one page has them |
| `src/net/cast.ts` | everybody who moves, as one page shows them |
| `src/coop/` | the way in from the title (`door.ts`), the page where one waits with the QR code of the link (`qr.ts`), the points, signs, names and arrows, with their own words in every language |
| `src/sim/chase.ts` | the vehicles of the Department: mixers for each hole, the trucks of a site, the vans that keep friends away |
| `src/sim/cordon.ts` | the fences on the way to a friend |
| `src/sim/around.ts` | several holes in one city: which one is closest, and where the next car comes |
| `scripts/session.ts` | the sockets, inside the development server |

The real session server runs by itself, takes `src/net/session.ts` from here, and adds the sockets, the codes and the limits. `PROTOCOL` and `WORLD` have to be the same on both sides, or a page is told to load again.

Every page builds the city from its seed, as always. Ten times a second it reports where its hole is and what is gone. The referee asks the plan whether that thing stands there, is still there, is close enough and small enough, and passes on what counts. A thing is named by its chunk, its number in it and its kind.

The hole of somebody else is a `Gap` of the kind `friend`, shown 0.15 seconds late. It has the eyes of `src/render/eyes.ts` like our own, and the cover of its player. What it eats falls into it on every page, and only counts on its own.

## What a page cannot do

A session believes nothing that it can work out itself.

- **Move or grow at will.** A hole gets no further than two and a half times its speed allows, and grows by at most 1.5 m a second up to the largest there is. What is reported from further away does not count.
- **Make work.** Only the plan of chunks that are loaded is asked at once. Bites in others wait, and one chunk is worked out in every second step.
- **Clear the city.** Things that are knocked over count against a supply that fills up slowly.
- **Talk too much.** About sixteen messages a second, more after a pause. More than that, or anything that cannot be read, breaks the line.

It does believe the points and the hunger. There is nothing to win with them but the respect of a friend.

## The streets

The session runs one `Game` without a hole of its own, twenty steps a second, see `Game.tend`. It begins while the first player waits: the streets fill up and live for ten seconds, so what is slow the first time is done before anybody looks. It has an `Eye` for each player: their hole and a `Lens` that sees what their page shows. Whatever moves looks at the hole that is closest to it, and comes and goes only where none of the players looks.

A page does not drive anybody itself. Ten times a second it is told who is new around its hole, who has left, and who has gone another way than straight on. Both sides work out the rest in the same way, so whoever stands still or drives along a street costs nothing. Those far away may be a little further off than those close by.

Whoever falls into the hole of a page is gone there at once and reported by number. The session checks the distance and the size and takes them out for all. If that cannot be, they come back on the page that has sent it.

People who sit or stand somewhere belong to a chunk until they get up. The session tells the pages that their place is empty, or that it is empty for a while: that is how a car gets from its place in the queue onto a ferry.

## What it costs

Measured with `Autoplayer` in one process, one minute each, on an i5-8400:

| Players | To each page | From each page | Session, share of one core |
| --- | --- | --- | --- |
| 1 | 2.0 kB/s | 0.2 kB/s | 8 % |
| 2, side by side | 2.3 kB/s | 0.2 kB/s | 7 % |
| 2, 800 m apart | 2.1 kB/s | 0.3 kB/s | 9 % |
| 2, side by side, radius 6 m | 3.9 kB/s | 0.3 kB/s | 9 % |
| 4, 300 m apart | 1.9 kB/s | 0.2 kB/s | 10 % |

The run with one player took half a minute. A page needs about 0.1 ms in each step for it, and does not work out the traffic itself.

These were measured with thirty steps a second. A step usually takes 2 ms. The longest ones come while a new part of the city is loaded, one chunk at a time: up to 0.16 s on that machine when a player runs away from the other at full speed, and up to 0.28 s on one that is about four times slower. A page shows everything 0.15 s late and lets it go straight on after that, so a car may take a corner late, but nothing stands still.

## The Department

The page keeps the file of its hole and works out what is thrown at it: cement, lids, the cork, the crawler, fences. So a friend does not see the helicopter over somebody else. Only the vehicles are in the streets of the session. A page says in each report how many mixers it should have and whether the big operation is on, and the session sends them. It decides as well whether a truck of a site was eaten, and by whom.

What a page says about its file is taken with care: a new operation at most every ten seconds, and none that lasts longer than five minutes. A pause of less than half a minute does not count as an end. After a lost connection the site has as many trucks as before.

The common file is kept by the session (`Chase.joint`): it alone knows that both are highly wanted, and how far they are from each other. It tells all pages who is in it. Those pages begin the operation at once, each with a helicopter of its own.

The Department can be closed together: what one eats of its offices and of the headquarters is gone for both. A page notices that when it has that part of the city loaded, so a friend who is far away is hunted until they come by. What was gone before a page has seen it brings no last stand there. The points go to whoever was there. Nobody is asked whether the run is complete: it goes on until both holes have closed.

The police, the harbour tender, the balloon and the inspection that closes streets do not come in a shared city.

## What is missing on purpose

- What a card changes about the look of a hole is only seen on its own page.
- Fires, ambulances and the police do not come. Nor do meteorites, thunderstorms, the golden train, the visitors from above, the streets that are closed on quiet days, the events of the year and those who bring something to a door. The animals of a zoo stay behind their fences when those are gone, and the largest ball of wool, the cuckoo clock and the row of dominoes stay as they are. Dams, amusement parks, rockets, matches and the shopping centre are still a matter of each page: what falls over there is gone for all, but each page sees it happen by itself.
- The prisoners who run and the lamps that go out are only there on the page of whoever ate the prison or the power station. Nobody dances in the street, and there are no gravy trains.
- Long things and large ships do not break up. They go down whole, or not at all.
- There are no real cities: a shared one is always made up from its seed. For a real one the first page would have to name it, and the session would have to pass the name on and build its streets from the same map, which it does not have today. The page of the friend would have to load that map before it goes in, and both sides would have to refuse a map of another version.
- Things that were knocked over by a page lie around only there.
- Railway signals stay red, and the bright doors of trains are not shown. Animals do not beat their wings.
- When two eat the same thing at once, both get the points on their own page. The referee knows who was first.
- What the referee refuses of the things of a chunk stays gone on the page that sent it. That happens when two were at it at once.
- After 4000 chunks everybody forgets what was taken from the oldest ones, see `REMEMBERED`. That is hours of play: two automatic players eat from 1200 in half an hour.
- Which parked cars stand there depends on the hour at which a chunk is loaded. The hour of a page and that of the session differ a little, so now and then one has a parked car that the other has not.
- Pages need the same browser engine: a few chunks of some cities are numbered differently in others.

`tests/coop.test.ts` plays several holes in one process: what is gone is the same on all pages and at the referee, everybody who moves is at the same place on both, and no vehicle comes or goes where one of them looks. It also goes through closing, coming back, and what a page must not be able to do.
