/** Test page: every scene of the tutorial as a row of moments, without a word. `scenes.spec.ts` takes the pictures. */
import '../../src/ui/style.css';
import '../../src/ui/tokens.css';
import '../../src/ui/dark.css';
import '../../src/ui/parts.css';
import '../../src/ui/acting.css';
import { STEPS } from '../../src/guide';
import { el } from '../../src/ui/dom';
import { stage } from '../../src/ui/scenes';

const MOMENTS = [0.02, 0.24, 0.46, 0.62, 0.97];
const params = new URLSearchParams(location.search);
const calm = params.has('calm');
document.documentElement.classList.toggle('dark', params.has('dark'));
document.body.style.cssText = 'overflow: auto; height: auto; background: #cfe6e4';

const sheet = el('main', '');
sheet.style.cssText = 'display: grid; gap: 14px; padding: 14px; width: max-content';
for (const { id } of STEPS) {
  if (!stage(id, calm)) continue;
  const row = el('div', 'row');
  row.id = id;
  row.style.cssText = 'display: flex; gap: 8px; padding: 6px';
  for (const at of MOMENTS) {
    const e = stage(id, calm)!;
    row.append(e);
    sheet.append(row);
    document.body.append(sheet);
    for (const a of e.getAnimations({ subtree: true })) {
      a.pause();
      a.currentTime = at * Number(a.effect!.getTiming().duration);
    }
  }
}
document.documentElement.dataset['ready'] = '';
