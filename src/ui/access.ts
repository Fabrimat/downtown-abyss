/** The aids in the settings: a group of their own, and the page where the keys are chosen. */
import { t } from '../lang';
import { ACTS, USUAL_KEYS, assign, keyName, type Act } from '../keys';
import { TEXT_SIZES, type Settings, type TextSize } from '../save';
import { el } from './dom';
import { CATEGORY_ICON } from './icons';
import { button } from './parts';

/** The settings that are a yes or a no. */
export type Switch = 'haptics' | 'shake' | 'marks' | 'sights' | 'charms' | 'cards' | 'rich' | 'corners' | 'glow' | 'mirror' | 'rain' | 'meter' | 'stays' | 'leftHand' | 'mono' | 'signs' | 'fullscreen';

/** How the page of the settings writes its lines. */
export interface Lines {
  part(name: string, sign: string): void;
  toggle(label: string, key: Switch, note?: string): void;
  choice<T extends string>(label: string, value: T, options: readonly [T, string][], set: (v: T) => void, note?: string): void;
  /** Opens a page of its own. */
  door(label: string, note: string, open: string, go: () => void): void;
}

const SPEEDS = [1, 0.85, 0.7, 0.5] as const;
const WAYS = { short: 0.6, usual: 1, long: 1.4 } as const;

export function accessLines(s: Settings, to: Lines, keys: () => void): void {
  to.part(t('settings.part_access'), CATEGORY_ICON.people);
  to.choice(t('settings.big'), String(s.text), TEXT_SIZES.map((v) => [String(v), t('settings.percent', { n: v * 100 })]), (v) => (s.text = Number(v) as TextSize));
  to.choice(t('settings.contrast'), s.contrast, (['auto', 'usual', 'more'] as const).map((v) => [v, t(`settings.contrast_${v}`)]), (v) => (s.contrast = v), t('settings.contrast_note'));
  to.choice(t('settings.motion'), s.motion, (['auto', 'reduced', 'full'] as const).map((v) => [v, t(`settings.motion_${v}`)]), (v) => (s.motion = v), t('settings.motion_note'));
  to.toggle(t('settings.shake'), 'shake');
  if ('vibrate' in navigator) to.toggle(t('settings.haptics'), 'haptics');
  const near = SPEEDS.reduce((a, b) => (Math.abs(b - s.speed) < Math.abs(a - s.speed) ? b : a));
  to.choice(t('settings.speed'), String(near), SPEEDS.map((v) => [String(v), t('settings.percent', { n: v * 100 })]), (v) => (s.speed = Number(v)), t('settings.speed_note'));
  to.toggle(t('settings.stays'), 'stays', t('settings.stays_note'));
  const way = s.reach < 0.8 ? 'short' : s.reach > 1.2 ? 'long' : 'usual';
  to.choice(t('settings.reach'), way, (['short', 'usual', 'long'] as const).map((v) => [v, t(`settings.reach_${v}`)]), (v) => (s.reach = WAYS[v]), t('settings.reach_note'));
  to.toggle(t('settings.left_hand'), 'leftHand', t('settings.left_hand_note'));
  to.toggle(t('settings.signs'), 'signs', t('settings.signs_note'));
  to.toggle(t('settings.mono'), 'mono', t('settings.mono_note'));
  to.door(t('page.keys'), t('settings.keys_note'), t('settings.keys_open'), keys);
}

/** One line for each thing to do, with the key that does it. */
export function keyLines(s: Settings, commit: () => void, click: () => void): HTMLElement[] {
  const said = el('p', 'aside');
  said.setAttribute('role', 'status');
  const buttons = new Map<Act, HTMLButtonElement>();
  const refresh = (): void => {
    for (const [act, b] of buttons) {
      const key = keyName(s.keys[act]);
      b.textContent = key;
      b.setAttribute('aria-label', t('keys.change', { what: t(`keys.${act}`), key }));
      b.classList.remove('waits');
    }
  };
  /** Ends the question that is open. */
  let cancel = (): void => undefined;
  /** Waits for a key, until there is one or the focus goes elsewhere. */
  const ask = (act: Act, b: HTMLButtonElement): void => {
    cancel();
    const done = (): void => {
      window.removeEventListener('keydown', got, true);
      b.removeEventListener('blur', done);
      refresh();
    };
    const got = (e: KeyboardEvent): void => {
      // The focus still moves on with Tab.
      if (e.code === 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        said.textContent = '';
        done();
      } else if (assign(s.keys, act, e.code)) {
        commit();
        said.textContent = t('keys.done', { what: t(`keys.${act}`), key: keyName(e.code) });
        done();
      } else said.textContent = t('keys.taken');
    };
    cancel = done;
    b.textContent = t('keys.press');
    b.classList.add('waits');
    said.textContent = t('keys.press');
    window.addEventListener('keydown', got, true);
    b.addEventListener('blur', done);
    // Safari does not give the focus to a button that is clicked.
    b.focus({ preventScroll: true });
  };
  const form = el('div', 'form');
  for (const act of ACTS) {
    const b = button('', () => {
      click();
      ask(act, b);
    });
    b.classList.add('key');
    buttons.set(act, b);
    form.append(el('div', 'line', el('div', '', el('b', '', t(`keys.${act}`))), b));
  }
  refresh();
  const usual = button(t('keys.usual'), () => {
    click();
    Object.assign(s.keys, USUAL_KEYS);
    commit();
    refresh();
    said.textContent = t('keys.usual_done');
  });
  return [el('p', 'aside', t('keys.note')), said, form, usual];
}
