"""Writes docs/sound-credits.md from sources.json and what effects.py reported.

usage: credits.py EFFECTS_JSON
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HEAD = """# Where the sounds come from

Every recording in the game is in the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Nobody asked for credit; they get it anyway, with thanks. Checked on {date}.

This file is written by `tools/sound/credits.py`. Do not edit it by hand.

## Music and instruments

The music was written for this game: the notes are in `tools/sound/scores.py`. It is played, as are the fanfares and the
other short tunes, with single notes recorded by Versilian Studios for two free libraries. The file `LICENSE` in each of
these repositories is the text of CC0 1.0:

| Library | Page | Licence | Used for |
| --- | --- | --- | --- |
| VSCO 2 Community Edition | https://github.com/sgossner/VSCO-2-CE | CC0 1.0 | tuba, horn, trumpet, clarinet, bassoon, strings |
| Versilian Community Sample Library | https://github.com/sgossner/VCSL | CC0 1.0 | drums, marimba, vibraphone, glockenspiel, small percussion, gong, tubular bell, hand bell, slapstick, toy train whistle |

## Recordings

All of them were taken from [FSD50K](https://zenodo.org/records/4060432), a research collection of clips that were first
published on Freesound. The collection as a whole is CC BY 4.0, but it states the licence of every clip
separately, and only clips it marks as CC0 were used.

What was checked, and where: file name, author and licence of each clip were read in the metadata that comes with the
collection. The pages listed here are the original pages of the clips; the links are made from their numbers. They were
**not** opened, so whether they still say the same has not been checked.

| File | Author | Page | Licence | Heard in |
| --- | --- | --- | --- | --- |
"""


def main():
    effects = json.load(open(sys.argv[1]))
    sources = json.load(open(f'{HERE}/sources.json'))
    use = {}
    for name, e in effects.items():
        for s in e['sources']:
            # These two are only heard as instruments of the band.
            use.setdefault(s, set()).add('music' if name in ('type', 'ding') else name)
            if name == 'stamp':
                use[s].add('music')
    unknown = sorted(set(use) - set(sources))
    if unknown:
        raise SystemExit(f'not in sources.json: {unknown}')
    cell = lambda s: s.replace('|', '/').strip()
    out = HEAD.format(date=max(s['checked'] for s in sources.values()))
    for k in sorted(use, key=int):
        s = sources[k]
        out += f'| {cell(s["file"])} | {cell(s["author"])} | {s["page"]} | {s["licence"]} | {", ".join(sorted(use[k]))} |\n'
    plain = sorted(n for n, e in effects.items() if e['kind'] == 'synthesis')
    band = sorted(n for n, e in effects.items() if not e['sources'] and e['kind'] != 'synthesis')
    out += f'\n## Not recorded\n\nMade by computer alone: {", ".join(plain)}. Played by the instruments above, with no other recording: {", ".join(band)}.\n'
    out += '\nThe finished sounds in `src/audio/packs` are, like the rest of this repository, under the [MIT licence](../LICENSE). The recordings themselves stay in the public domain.\n'
    open(f'{HERE}/../../docs/sound-credits.md', 'w').write(out)
    print(len(use), 'recordings listed')


main()
