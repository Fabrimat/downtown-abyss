# Accessibility

What the game offers, how it is checked, and what is still missing. The measure is WCAG 2.2, level AA, where it can be applied to a game. None of these aids closes permits or records.

## What there is

Everything is in *Settings*, under *Accessibility*. What the device already asks for (less motion, more contrast) is followed without a setting.

**Seeing**

- Text from 100 to 200 percent. Up to 125 percent everything grows, beyond that only the texts do.
- More contrast: black on white, or white on black in the dark theme, stronger lines, a ring around the hole and signs over the Department.
- Colour is never the only sign. The states of the Department differ in word, pattern and number of marks, stamps in shape, rarity in its name. *Signs over food* puts an arrow over what fits and a cross over what does not.

**Hearing**

- *Signs for sounds* shows from which side a siren, the helicopter, a train or the machines of the Department are coming.
- Effects, music and ambience have volumes of their own, and *Mono sound* gives both ears the same.

**Moving**

- Everything works by touch with one thumb, by mouse, by keyboard and with a gamepad.
- Keys can be changed. The arrows, Space and Escape always work as well, so nobody can lock themselves out. Space is always the gulp, and F is kept for full screen.
- With a gamepad the lower button gulps and presses, the right one goes back, the upper one opens the map and the left one the case file. The left shoulder goes around a landmark that is near, like the key V. On the map the left one goes through its buttons.
- *Steer without holding*: the hole goes on until it is steered again. The same key, a finger that rests, or the right button of a gamepad stops it. Nothing has to be tapped fast.
- *Left hand* moves the button, *Way of the thumb* sets how far the thumb has to go. Targets are at least 44 by 44 pixels.

**Understanding and comfort**

- The tutorial can be followed without reading. Each step has a moving picture, how to steer is shown on the running game, and the words below stay for those who want them and for screen readers. With less motion the pictures are still ones that follow each other.
- *Game speed* from 100 down to 50 percent.
- *Between Meals* is a mode without hunger.
- The run pauses when its window goes to the background. News on the title stays until it is put away.
- Less motion: no shaking and no bobbing, papers are there at once, and the long things that break in the hole come apart into two parts at most, which hardly spin, without dust.
- Nothing is meant to flash: the light of a siege turns about once in four seconds, and the hazard lights of a crashed car go on and off 1.25 times a second. In a thunderstorm the light grows a little at every bolt, over a tenth of a second, and falls back over half a second. There are at least four seconds between two of them. With less motion the light stays as it is, and only the bolt is there and fades. Three times a second is the limit.

## What does not work

- **Playing without seeing.** Menus, settings, cards and reports have names and can be used with a screen reader. The city itself cannot: where food, streets and dangers are is only drawn. A run cannot be steered by ear.
- Car horns and ship horns have no sign. They are never a danger.
- On light ground, such as snow and pale pavements, about a fifth of the rim of the hole has less contrast than 3 to 1. Its dark inside still shows where it is, and *More contrast* puts a ring around it.
- Flashes are measured in the busiest scenes, and not in everything that can happen in a run.
- Switch control has not been built for, beyond what the keyboard gives.

## How it is checked

- `e2e/access.spec.ts` opens the title, all its pages, the run and its papers, in usual text and at 200 percent, checks it against the rules that a program can check (axe) and walks through it with Tab: everything is reached, in sight and shows that it has the focus.
- `e2e/title.spec.ts`, `e2e/pages.spec.ts` and `e2e/slips.spec.ts` also run with text at 200 percent, on a phone held upright and on its side.
- `tests/interface.test.ts` measures the contrast of the colours by day, at night, with more contrast, and as people with the three kinds of colour blindness see them. `tests/dark.test.ts` does it for the dark theme, and `e2e/dark.spec.ts` measures it there on the pages behind the title, the news, and the slips of a run.
- `e2e/contrast.spec.ts` measures what lies straight on the city, on pictures of it: on snow, in summer and at night, in the dark theme and with more contrast, each on the darkest, a middling and the brightest place. Letters need 4.5 to 1, signs 3 to 1 along their outline.
- `e2e/flashes.spec.ts` records chases, sieges, a launch, a starving hole and gulps without a break, and counts flashes of light and of red by the rule of WCAG 2.3.1. It takes long and is run by hand: `npx playwright test --project shots flashes`.

Only a person with a real device can check VoiceOver, TalkBack, switch control, a gamepad in the hand and how the settings feel in a long run. That has not been done yet. Reports are welcome in the issues.
