# Interface

Everything a player sees over the city is made of the same few parts, in the same few sizes.

```
src/ui/tokens.css   colours, type, space, targets and times: the only place with such numbers
src/ui/dark.css     what keeps the ink of the day in the dark theme
src/ui/parts.css    how the parts look, in all their states
src/ui/parts.ts     the parts: buttons, tiles, choices, bars, tabs, drawn numbers
src/ui/hud.css      the play view: receipt, slips, chain, folder, buttons
src/ui/reading.ts   how long news stays, and what happens when there is more of it than one can read
src/ui/folder.ts    the Department: the folder in the corner and the case file (folder.css)
src/ui/eye.ts       whether somebody sees the hole: the eye on the folder, the marks at the rim
src/ui/casefile.ts  what the case file says about a run, without any page
src/ui/title.ts     the title: the form for the next run, and the files (title.css)
src/ui/install.ts   the offer to install the game on Android: a card on the title, a line on the report
src/ui/pages.ts     permits, mutations, looks and records: tabs and cards of binder.ts (pages.css)
src/ui/museum.ts    the museum: a binder with a picture of everything that was eaten (museum.css, museum.md)
src/ui/slips.ts     what lies over a run: pause, choice of a mutation, report, questions (slips.css)
src/ui/map.ts       the city map, a survey sheet that is drawn, with slips on it (map.css)
e2e/parts           a page with each part once, for tests and for looking at them
```

A slip is signed at its lower edge: the button for what one does next is in sight without scrolling, however long the slip is. `e2e/title.spec.ts`, `e2e/pages.spec.ts` and `e2e/slips.spec.ts` check that on all shapes of screen, and take pictures with `SHOTS=1`.

The look is the paperwork of the Department of Subsidence: a receipt for the gauges, manila folders, pink letters from the Department, yellow slips from the city, round stamps in rust. `SCREEN=phone SCENE=night npx playwright test --project=shots interface.spec.ts` takes pictures of the play view, see the top of that file.

`npm run dev`, then open `/e2e/parts/index.html`. `?text=200` doubles the text, `?lang=it` and `?lang=xx` change the language, `?calm` takes the movement out.

## A step of the tutorial

`ui.guide(note, skip)` shows a step and `ui.guide(null)` takes it away. It is one slip in the column of the news, with a picture that moves above the words, and always with "Skip tutorial" and its sign. News goes first; the step comes back after it. A ring stands around the part that `note.at` names. The hole, a threat and a place are in the city, so `ui.guideAt(x, y, r)` says where they are, in every frame. The arrows on what fits are their own marker, and a step about the cards stands on their page.

The text has 32 characters at most and the note 45, in every language, or the slip gets too high for a small phone.

Nobody should have to read. What a step is about is shown, and the words are there for those who want them and for screen readers. A picture without words has to be understood by somebody who has never seen the game.

What is explained, and when, is in these files:

- `src/guide.ts` has the steps in `STEPS`: the reason to show each one, and how it is done. It knows nothing about the page or the city.
- `src/coach.ts` watches a run for it, and knows where the thing is that a step is about.
- `src/ui/steps.ts` has the words, for a finger, a mouse or the keyboard.
- `src/ui/scenes.ts` has the picture of each step: a drawing with named parts, and the poses each part goes through. The cards need none, they lie there themselves.
- `src/demo.ts` shows how to steer while nobody does: it moves the stick, keys, the mouse or a gamepad, and the hole follows. It gives way at once and comes back after three seconds without the player. Meanwhile nothing falls in, hunger waits and so does the Department (`game.fasting`), and the way the hole goes does not count as learned.
- `src/ui/acting.ts` draws that over the running game, with the real stick and the keys the player has, and presses the real button in a step about one. A touch is a ring that closes. There are no hands in it: they are always somebody's, and never everybody's.

With less movement the pictures are still ones that follow each other, and the hole stays where it is.

A step goes away when the player has done it, and somebody who does it already never sees it. Steps that can wait make room after 20 seconds for the others and come back a minute later, until they are done. Steps with `core` belong to the first run, the others wait until there is a reason, also in later runs. An `urgent` one takes the place of what can wait, and then the news about the same thing stays silent. No time passes for a step while something else is in its place.

A new feature that needs explaining gets a row in `STEPS`, a picture in `SCENES`, two texts in every language (`lesson.<id>` and `lesson.<id>_note`), and a line in `where()` of the coach if it is in the city.

## The eye

The eye on the folder is open while somebody keeps the file open, is about to strike, or would report the next bite, and closed otherwise. Who that is comes from `watchers` in `src/sim/watch.ts`, which reads the same conditions as the rules: a patrol that looks on, a mixer that can pour from where it is, a helicopter that is after the hole, a crawler or a tender that takes aim, and people on foot or behind a wheel who see the hole. The last ones are decided right there, see [tuning.md](tuning.md). A bite that nobody would report has a closed eye beside its points. `tests/watch.test.ts` compares those who keep the file open or strike with the rules while the game is played, and has single cases for the rest. Whoever gets a rule of this kind goes into that list, and the eye follows.

It opens after 0.3 seconds and closes after 0.9, so it does not blink. The flag has one size, open or closed. Up to three marks at the rim point to those who look, the most dangerous first. It makes a sound when somebody of the Department begins to look, and not again within 8 seconds; people in the street open it without one. A screen reader finds it in the name of the folder; it is not called out.

## Rules

- **Colour.** Text is ink on paper, or chalk on ink. Text has a contrast of at least 4.5 to 1, edges and signs of 3 to 1. `tests/interface.test.ts` measures it. Orange belongs to the Department and means danger.
- **Night.** The papers dim with the city (`:root.night` in `tokens.css`), the ink does not. A paper is `--sheet`, `--ledger`, `--manila`, `--pink` or `--yellow`; `--chalk` is for letters and lines and never dims.
- **Dark theme.** `:root.dark` in `tokens.css` lets paper and ink change places: papers are dyed dark, the writing on them is pale, and only yellow and orange keep their light. A slip in a bright colour, and what is drawn straight onto the city, keeps the ink of the day: `dark.css` is the one list of those, and a new bright part has to go into it. What marks something filled with ink is `--spark`, not `--yellow`. The city does not change. `index.html` sets the class before the first picture and repeats two of the colours, `map.ts` repeats those of its drawing; `tests/dark.test.ts` compares them and measures the contrast, and that every bright part is on the list; `e2e/dark.spec.ts` measures it on the pages and the slips of a run.
- **Never colour alone.** A state also has a word, a shape, a pattern or a line. The folder of the Department gets louder in four steps: another word and one more exclamation mark each time, a frame from the third on, and stripes for the last.
- **The left edge flows.** Receipt, operation and slips stand below each other in one column and push each other down. Nothing there has a place of its own on the screen, so nothing can lie on anything.
- **Type.** Six sizes, in `rem`, so that they follow the text size of the player. Headings, the score and nothing else are in the lettering of the game.
- **Targets.** At least 44 by 44 pixels, whatever the text size is.
- **Words.** One idea to a line. Details come with a tap. All words are in `src/lang`, see [languages.md](languages.md).
- **Movement** answers a finger or shows what has changed. It takes its times from the tokens, which are nearly nothing with reduced motion.
- **Slips leave.** No slip in the left column vanishes at once or jumps. Whoever takes a slip away does it inside `passing.change()` and calls `passing.leave()` right before (`passing.ts`): a copy that nobody can touch or hear fades out to the side, and the others move up. With reduced motion it only fades.
- **News stays as long as it takes to read.** The time of large lettering (`ui.shout`) and of a slip follows the length of its text, up to 6 seconds (`reading.ts`). It only runs while the news can be seen, not during a pause. There is one large message at a time, and a second one goes on as a slip. What is about this very moment (`now`), or matters more than other news (`lead`), takes the place at once, and then the first one goes on as a slip, unless it was only about its moment. An urgent slip takes the place of large lettering as well, because no slip is seen behind it.
- **What counts stands still.** A box whose text changes while it is shown has its size from the start: digits of equal width, and `reserve()` in `parts.ts` holds the room for the longest text it can get, in the language that is on. `e2e/steady.spec.ts` measures the operation from its first to its last word.
- **Keyboard.** The focus is always visible, in two colours, so that one of them stands out on any ground. Arrow keys move inside a choice and between tabs.
- **Screen readers.** A part brings its own name, role and state. What only decorates is hidden from them.
- **The hole keeps the middle.** Nothing that stays may cover it or the food around it, on any shape of screen.

## Landmarks

Near a building that is worth a look a button appears that lets the camera go once around it. If all of the building fits well into the picture together with the hole, the camera also steps back for it. If not, it stays where it is, and the button turns orange with the name of the building beside it.

- `src/sim/sights.ts` knows the landmarks: those put into the map of a real city by hand, their parts taken together as one building with one name, and single kinds such as chapels and keeps in every other city. Neither the ordinary church nor the onion-domed one of the mountains is among them: they stand in too many places. A new model for a landmark belongs into `WHOLES` or `SINGLE`. The hole is near within `NEAR.in` metres and stays so until `NEAR.out`, so nothing swings at the border. A building of which most is gone counts no more.
- `src/sim/framing.ts` works out the place of the camera, and `Lens.lookAt` in `src/sim/lens.ts` glides there. It is all or nothing (`Lens.suits`): a part of a roof is worse than the usual picture. The hole keeps at least the share `SPECK` of the shorter side of the picture and stays in its middle part (`CALM`), away from cards and buttons, and the building fills no more than about the share `FULL`. So a hole of 1 m steps back for a chapel but not for a cathedral. At the limit it does not go to and fro (`SLACK`, `REST`).
- It turns towards the front as well, by `YAW` at most, which is 13 degrees. `Lens.steer` turns what the player steers by the same angle, so right stays right on the screen. Whatever asks what is in the picture has to go through the lens and not assume that it looks north.
- It does not happen while the Department is close (`Game.pressed`) or something large goes on, for `WARY` seconds after that, with less motion, or when *Step back for landmarks* is off.
- `src/render/tour.ts` is the way around. The run stands still (mode `tour`), the city around the building is loaded, and the camera rises above roofs that are in the way. Any key, touch or button of a gamepad ends it; the name is a button too, for those who need one. With less motion it is a still picture of the front.
- More city in the picture is more to draw: a hole of 3 m beside the cathedral of Messina goes from 0.3 to 1.7 million triangles and from 106 to 199 calls. So the way out is shorter on lower graphics (`Lens.reach`), and shorter again when pictures get slow out there (`ease` in `main.ts`). The automatic graphics are not judged by those pictures.
