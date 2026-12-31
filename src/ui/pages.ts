import { LEVELS } from '../sim/difficulty';
import { LEVEL_ICON, levelName } from './difficulty';
/** What is in the files on the title screen: permits, mutations, sights, looks and records. */
import { holeSize, number, t } from '../lang';
import { LOOKS, type Look } from '../looks';
import { MODES, split, together, type Mode, type Split } from '../modes';
import { ALL_STAMPS, GROUPS, PERMITS, countStamps, stampOf, tally, type Feat, type Group, type Live, type Permit } from '../permits';
import { elsewhere, type RunRecord, type Save, type Totals } from '../save';
import { CATEGORIES } from '../sim/archetypes';
import { KINDS, MUTATIONS, type Kind, type Mutation } from '../sim/mutations';
import { FINDS, type Find } from '../sim/plan/finds';
import { binder, headCount, type Card, type Leaf } from './binder';
import { el, icon } from './dom';
import { CATEGORY_ICON, DISTRICT_PATH, ICON, MAP_PATH, svg } from './icons';
import { rarity, sticker } from './mutations';
import { bar, tabs } from './parts';
import { PERMIT_ICON, SEALED_ICON } from './permit-icons';
import { amountText, clockText, effectText, goalText, lookGoal, wholeText } from './texts';
import { MODE_ICON } from './title';

/** The stamp of a permit in the colour of its step. */
export const seal = (p: Permit, step: number): HTMLElement => el('span', `seal ${step > 0 ? stampOf(p, step) : 'blank'}`, icon(PERMIT_ICON[p.id] ?? ICON.lock));

/** A cross-section swatch of a look: its layers, seen from the side. */
export function swatch(look: Look): HTMLElement {
  const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
  const s = el('span', 'swatch');
  const stops = [0, 14, 32, 54, 76, 100];
  s.style.background = `linear-gradient(${look.strata.map((c, i) => `${hex(c)} ${stops[i]}% ${stops[i + 1]}%`).join(', ')})`;
  const eyes = el('span', 'swatch-eyes', el('i'), el('i'));
  eyes.style.color = hex(look.eyes);
  s.append(eyes);
  return s;
}

/** A bar with its numbers beside it. */
function measure(share: number, text: string): HTMLElement {
  const b = bar('');
  b.set(share);
  b.el.setAttribute('aria-hidden', 'true');
  return el('div', 'measure', b.el, el('span', '', text));
}

/** The card that is closest to its next step, so that a page opens with something to do. */
function nearest(cards: readonly Card[]): string {
  const open = cards.filter((c) => c.share !== undefined);
  return (open.length ? open.reduce((a, b) => (b.share! > a.share! ? b : a)) : cards[0]!).id;
}

const GROUP_SIGN: Record<Group, string> = {
  growth: PERMIT_ICON['level']!,
  food: ICON.eat,
  places: ICON.city,
  skill: PERMIT_ICON['chain']!,
  department: CATEGORY_ICON.civic,
  changes: ICON.cards,
  sealed: ICON.lock,
};

/** Everything the Department has issued, and what it is still waiting for. */
export function permitPage(save: Save, live: Live | null): { count: HTMLElement; body: HTMLElement[] } {
  const issued = save.permits;
  const sums = tally(save, live);
  const card = (p: Permit): Card => {
    const step = issued[p.id] ?? 0;
    if (p.group === 'sealed' && step === 0) {
      return { id: p.id, cls: 'permit shut', name: t('permits.shut'), sign: () => el('span', 'seal blank', icon(SEALED_ICON)), more: () => [el('p', '', t('permits.shut_note'))] };
    }
    const done = step === p.steps.length;
    const next = p.steps[Math.min(step, p.steps.length - 1)]!;
    const have = Math.min(p.have(sums), next);
    const many = p.steps.length > 1;
    const dots = el('span', 'dots', ...p.steps.map((_, k) => el('i', k < step ? stampOf(p, k + 1) : '')));
    dots.setAttribute('role', 'img');
    dots.setAttribute('aria-label', many ? t('permits.dots', { n: step, all: p.steps.length }) : done ? t('permits.issued') : t('permits.missing'));
    return {
      id: p.id,
      cls: `permit${step > 0 ? ' has' : ''}`,
      name: t(`permit.${p.id}`),
      sign: () => seal(p, step),
      ...(done ? {} : { share: have / next }),
      state: dots,
      more: () => [
        el('p', '', goalText(p, done ? step : step + 1)),
        !done && next > 1 ? measure(have / next, t('permits.of', { n: amountText(p, have), all: wholeText(p, next) })) : null,
        step > 0 ? el('em', '', t(`permit.${p.id}_remark`)) : null,
      ],
    };
  };
  const leaves = GROUPS.map((group): Leaf => {
    const all = PERMITS.filter((p) => p.group === group);
    const cards = all.map(card);
    const sum = [all.reduce((n, p) => n + (issued[p.id] ?? 0), 0), all.reduce((n, p) => n + p.steps.length, 0)] as const;
    return { id: group, name: t(`permits.${group}`), sign: GROUP_SIGN[group], sum, cards, first: nearest(cards) };
  });
  return { count: headCount(countStamps(issued), t('permits.of_stamps', { all: ALL_STAMPS })), body: binder('permits', t('page.permits'), leaves, el('p', 'aside', t('permits.looks'))) };
}

const KIND_SIGN: Record<Kind | 'evolved', string> = {
  move: ICON.course,
  body: ICON.looks,
  gulp: ICON.gulp,
  taste: ICON.eat,
  guard: CATEGORY_ICON.civic,
  chain: PERMIT_ICON['chain']!,
  dare: svg(`<path d="${MAP_PATH.fire}"/>`),
  place: ICON.city,
  odd: ICON.look,
  evolved: svg(`<path d="${MAP_PATH.event}"/>`),
};

/** Every mutation there is: what it does if it has been worn once, and a hint if not. */
export function mutationPage(save: Save): { count: HTMLElement; body: HTMLElement[] } {
  const found = new Set(save.feats.mutations);
  const card = (m: Mutation): Card => {
    const known = found.has(m.id);
    // The halves of an evolved one are named once they have been worn themselves.
    const [one, two] = (m.from ?? []).filter((k) => found.has(k)).map((k) => t(`mutation.${k}`));
    const from = !m.from ? '' : one && two ? t('album.both_seen', { one, two }) : one ? t('album.one_seen', { one }) : t('album.two_unseen');
    return {
      id: m.id,
      cls: known ? 'known' : 'unknown',
      name: t(known ? `mutation.${m.id}` : 'album.unseen'),
      sign: () => sticker(m, known),
      state: rarity(m),
      more: () => [
        el('p', '', known ? effectText(m, 1) : from || t(`mutation.${m.id}_remark`)),
        known && m.max > 1 ? el('p', '', t('album.top', { n: m.max, effect: effectText(m, m.max) })) : null,
        known && from ? el('em', '', from) : null,
      ],
    };
  };
  const leaves = ([...KINDS, 'evolved'] as const)
    .map((kind): Leaf => {
      const all = MUTATIONS.filter((m) => (kind === 'evolved' ? m.from : m.kind === kind && !m.from));
      const cards = all.map(card);
      const seen = all.find((m) => found.has(m.id));
      return { id: kind, name: t(`album.${kind}`), sign: KIND_SIGN[kind], sum: [all.filter((m) => found.has(m.id)).length, all.length], cards, first: (seen ?? all[0])?.id ?? '' };
    })
    .filter((l) => l.cards.length > 0);
  const n = MUTATIONS.filter((m) => found.has(m.id)).length;
  return { count: headCount(n, t('page.of', { all: MUTATIONS.length })), body: [n === 0 ? el('p', 'aside', t('album.none')) : null, ...binder('mutations', t('page.mutations'), leaves)].filter((e) => e !== null) };
}

/** What counts how often it came to the worst at each of the rare places. */
const FATE = { dam: 'dams', funfair: 'wheels', launch: 'launches', mall: 'malls', stadium: 'matches', branch: 'offices', bureau: 'closings' } as const satisfies Record<Find, Feat>;

/** The places there are few of: a silhouette and a hint until one has been found, in any run. */
export function findPage(save: Save): { count: HTMLElement; body: HTMLElement[] } {
  const { areas, n } = save.feats;
  const cards = FINDS.map((k): Card => {
    const known = areas.includes(k);
    const times = n[FATE[k]];
    return {
      id: k,
      cls: known ? 'known' : 'unknown',
      name: t(known ? `area.${k}` : 'finds.unseen'),
      sign: () => icon(svg(`<path d="${DISTRICT_PATH[k]}"/>`), `icon sticker place${known ? '' : ' unknown'}`),
      more: () => [el('p', '', t(known ? `area.${k}_note` : `finds.${k}_hint`)), known && times > 0 ? el('em', '', t(`finds.${k}_fate`, { n: times })) : null],
    };
  });
  const found = FINDS.filter((k) => areas.includes(k));
  const all = FINDS.length;
  const leaf: Leaf = { id: 'finds', name: t('page.finds'), sign: ICON.city, sum: [found.length, all], cards, first: found[0] ?? FINDS[0]! };
  const foot = found.length === 0 ? t('finds.none') : found.length === all ? t('finds.all') : t('finds.some', { n: found.length, all });
  return { count: headCount(found.length, t('page.of', { all })), body: binder('finds', t('page.finds'), [leaf], el('p', 'aside', foot)) };
}

/** What the inside of the hole can look like. A tap puts it on. */
export function lookPage(save: Save, wear: (id: Look['id']) => void): { count: HTMLElement; body: HTMLElement[] } {
  const cards = LOOKS.map((l): Card => {
    const open = l.unlocked(save);
    const worn = save.look === l.id;
    const [have, need] = l.progress(save);
    const share = Math.min(1, have / need);
    return {
      id: l.id,
      cls: `look ${worn ? 'on' : open ? '' : 'locked'}`.trim(),
      name: t(`look.${l.id}`),
      sign: () => {
        const s = swatch(l);
        if (!open) s.append(icon(ICON.lock, 'icon padlock'));
        return s;
      },
      ...(open ? {} : { share }),
      state: open ? el('small', '', t(worn ? 'looks.worn' : 'looks.wear')) : el('span', 'sr-only', t('looks.locked', { goal: lookGoal(l, need) })),
      more: () => [
        el('p', '', open ? t(worn ? 'looks.worn' : 'looks.wear') : lookGoal(l, need)),
        open ? null : measure(share, t('permits.of', { n: amountText(l, Math.min(have, need)), all: wholeText(l, need) })),
      ],
      ...(open && !worn ? { tap: () => wear(l.id) } : {}),
    };
  });
  const open = LOOKS.filter((l) => l.unlocked(save)).length;
  const leaf: Leaf = { id: 'looks', name: t('page.looks'), sign: ICON.looks, sum: [open, LOOKS.length], cards, first: save.look };
  return { count: headCount(open, t('page.of', { all: LOOKS.length })), body: binder('looks', t('page.looks'), [leaf], el('p', 'aside', t('looks.note'))) };
}

/** One number with its sign and its name. */
export const fact = (sign: string, name: string, value: string): HTMLElement => el('div', '', el('dt', '', icon(sign), name), el('dd', '', value));

/** What nobody has counted is a dash, and no zero. */
export const known = (n: number | null, as: (n: number) => string = number): string => (n === null ? '-' : as(n));

const sums = (of: Totals | Split): HTMLElement[] => [
  fact(ICON.flag, t('records.runs'), known(of.runs)),
  fact(PERMIT_ICON['hours']!, t('records.time'), known(of.time, clockText)),
  fact(PERMIT_ICON['size']!, t('over.widest'), holeSize(of.bestRadius)),
  fact(PERMIT_ICON['meal']!, t('over.meals'), known(of.meals)),
  fact(PERMIT_ICON['helicopter']!, t('over.downs'), known(of.downs)),
  fact(PERMIT_ICON['cork']!, t('over.corks'), known(of.corks)),
];

/** The best runs of every mode, and what has come together over the years. */
export function recordPage(save: Save): HTMLElement[] {
  const row = (r: RunRecord): HTMLElement => {
    const run = { time: clockText(r.time), size: holeSize(r.radius) };
    return el('li', '', el('b', '', number(r.score)), ' ', el('span', '', r.city ? t(elsewhere(r.world) ? 'records.row_old' : 'records.row_city', { ...run, city: r.city }) : t('records.row', run)), r.completed ? el('span', 'done', t('records.completed')) : null);
  };
  const played = MODES.filter((m) => m.records(save).length > 0 || (split(save, m.id).runs ?? 0) > 0);
  // Somebody who only knows one mode has no use for its name, or for the same sums twice.
  const several = played.length > 1 || played.some((m) => m !== MODES[0]);
  const results = (m: Mode): HTMLElement[] => {
    const list = m.records(save);
    const own = split(save, m.id);
    const page: HTMLElement[] = [];
    for (const level of LEVELS) {
      const runs = list.filter(r => (r.lowest ?? 'normal') === level);
      if (runs.length) page.push(el('h3', 'leaf level-head', icon(LEVEL_ICON[level]), levelName(level)), el('ol', 'records', ...runs.map(row)));
    }
    if (!list.length) page.push(el('p', 'empty', t('records.none')));
    if (!several || (list.length === 0 && own.runs === 0)) return page;
    page.push(el('dl', 'facts', ...sums(own)));
    if (own.since) page.push(el('p', 'aside', t('records.since')));
    return page;
  };
  const all = together(save);
  const years = [
    several ? el('h3', 'leaf', t('records.together')) : null,
    el('dl', 'facts', ...sums(all)),
    el('h3', 'leaf', t('records.sums')),
    el('dl', 'facts', ...CATEGORIES.map((c) => fact(CATEGORY_ICON[c], t(`food.${c}`), number(all.swallowed[c])))),
  ].filter((k) => k !== null);
  if (!several) return [...results(MODES[0]!), ...years];
  const last = played.find((m) => m.id === save.settings.mode) ?? played[0]!;
  const book = tabs(t('mode.label'), MODES.map((m) => ({ id: m.id, name: t(`mode.${m.id}`), sign: MODE_ICON[m.id], page: () => results(m) })), last.id);
  book.tabs.classList.add('mode-tabs');
  return [book.tabs, book.page, ...years];
}
