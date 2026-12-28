/** The single effects of the new graphics, on a page of their own: what costs time and can be done without. */
import { number, t } from '../lang';
import { LIMITS } from '../render/extras';
import type { Settings } from '../save';
import type { Lines } from './access';

export function effectLines(s: Settings, to: Pick<Lines, 'choice' | 'toggle'>): void {
  to.choice(t('settings.pictures'), String(s.pictures), LIMITS.map((n) => [String(n), n === 0 ? t('settings.pictures_all') : number(n)]), (v) => (s.pictures = LIMITS.find((n) => String(n) === v) ?? 0), t('settings.pictures_note'));
  to.toggle(t('settings.corners'), 'corners', t('settings.corners_note'));
  to.toggle(t('settings.glow'), 'glow', t('settings.glow_note'));
  to.toggle(t('settings.mirror'), 'mirror', t('settings.mirror_note'));
  to.toggle(t('settings.rain'), 'rain', t('settings.rain_note'));
}
