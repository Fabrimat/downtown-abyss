# Languages

Everything a player can read or hear read out comes from `src/lang`. English is the source, and the language of this repository.

```
src/lang/early.ts     the few texts needed before anything else is there, in every language
src/lang/en.ts        all other texts in English
src/lang/it.ts        the same in Italian
src/lang/index.ts     finds a text, fills it in, and writes numbers, lengths, times and days
src/lang/stretch.ts   a test language, longer than English and full of accents
```

English is part of the game. Every other language is a file of its own that is loaded when it is wanted. The offline copy has all of them.

## Adding a language

1. Add it to `EARLY` in `early.ts`, under its two letter code. That is also what puts it into the settings.
2. Copy `it.ts` to a file with that code, and translate it from `en.ts`.
3. Add a line to `LOAD` in `index.ts`.
4. Copy `public/manifest.it.webmanifest` and change `lang`, `description`, and the folder and `label` of every picture in `screenshots`. After a build, `npx playwright test --project=shots store.spec.ts` takes these pictures.
5. Add the terms to the table below.
6. Run `npm run typecheck` and `npx vitest run tests/languages.test.ts`. They tell you about missing, unknown and unused texts, and about names in braces that differ.
7. Add the code to the list in `e2e/languages.spec.ts` and run it. It opens every page on three screens with larger text and names whatever is cut off.

Open the game with `?debug&lang=it` to try a language without choosing it in the settings. `?debug&lang=xx` shows the test language: whatever is still plain English there does not come from a language file.

`node tools/texts.ts it > texts.md` puts all texts beside the English ones, for somebody who reads them in one go.

## How texts work

- A text is a whole sentence. Never put one together from pieces: other languages have another order.
- `{name}` is filled in by the game. It may stand anywhere in the sentence, but it has to be there.
- A text that depends on a number has a form for each case the language knows: `{ one: '{n} car', other: '{n} cars' }`. `other` is always needed. The names of the cases are those of [`Intl.PluralRules`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules).
- `*bold*` is bold.
- Numbers, lengths, times and days come from `Intl`. Do not write units or separators yourself.
- The player chooses metric or imperial units. A length that the game knows is filled in, and `src/measures.ts` decides about its unit and its digits. Where a measure is part of a joke, the text comes in two versions: `{ metric: 'Twenty kilos, on ice', imperial: 'Forty-four pounds, on ice' }`. A test finds measures that stay the same in both.
- Straight apostrophes and quotation marks, and no long dashes.
- The large headings are drawn, not set in a font. `src/ui/lettering.ts` has the letters A to Z, digits and the usual accents. A script it does not know needs its letters there first.

In the code, `t('hud.pause')` gives a text and `t('hud.swallowed', { n })` fills it in. The compiler knows every key and every name. The simulation in `src/sim` never writes sentences: it hands out names of things and numbers.

A choice of language must not change anything but words. Saved games and permits hold names of things, never texts, and a city name leads to the same city in every language.

## Genders

Many languages give nouns a gender, and other words agree with it. A word may only agree with a noun that the player sees beside it. "The hole" is not such a noun on a card headed by the Department: there a state says nothing about gender ("Caccia aperta", not "Braccata"), or brings its own noun ("Pratica archiviata"). The same holds for a word that labels many things (new, rare, open, one more), and for a sentence with a name put in: no article, preposition or participle may depend on the name. Say it another way, or put the name after a colon. The player has no gender either. The hole may have one where the text names it. For Italian, `tests/languages.test.ts` has the gender of every name that goes into a sentence: a new name needs an entry there.

## Tone

The joke is that nobody in the city finds this unusual. A municipal office deals with an abyss as it deals with everything: by form. Do not translate the jokes word for word. Look for what the offices in your own country would write.

Instructions talk to the player as to a friend. Letters and notices from the office may be formal. Words on buttons are short.

## Terms

These words stay the same everywhere. *Downtown Abyss* is never translated.

| English | Italian | |
| --- | --- | --- |
| hole | buca | what the city calls you |
| abyss | abisso | what you are |
| Department, Department of Subsidence | Ufficio, Ufficio Cedimenti | |
| permit | permesso | |
| stamp | timbro | |
| great seal | gran sigillo | |
| mutation | mutazione | |
| Gulp | Risucchia, il risucchio | the button, and the thing it does |
| case file | fascicolo | |
| case | pratica | |
| fullness | sazietà | |
| hunger | fame | |
| square meal | pasto completo | |
| short ton | write pounds: libbre | |
| chain | catena | |
| run | partita | |
| mode | modalità | |
| Bottomless, Between Meals | Senza fondo, Fuori pasto | the modes: at most 14 characters |
| look | rivestimento | how the hole is dressed, and nothing else |
| Next bite | Tra poco | |
| lid | coperchio | |
| cork, plug | tappo | |
| Operation Cork | Operazione Tappo | |
| carrier | aerogrù | |
| cement mixer | betoniera | |
| survey crawler | cingolato del catasto | |
| stake | picchetto | |
| harbour tender | pilotina del porto | |
| inspector | ispezione, auto del ministero | the office and the car, never whether it is a man or a woman |
| rising barrier, trestle | barriera a scomparsa, transenna | |
| lookout balloon | pallone di vedetta | |
| Closed for inspection | Chiuso per ispezione | a crossing that is closed off, never with a reason beyond the inspection |
| police | i vigili | |
| City survey | Mappa catastale | |
| Open up | Apri i lavori | |
| Filled in | Buca asfaltata | |
| Closed up | Chiusura per ferie | |
