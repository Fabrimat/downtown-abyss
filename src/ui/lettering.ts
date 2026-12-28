/**
 * The game's own display alphabet: road marking letters, drawn as strokes on a
 * 4 by 6 grid. Used for titles only, everything else is set in the system font.
 */
export const GLYPHS: Record<string, [width: number, path: string]> = {
  A: [4, 'M0 6V1.6L1.6 0H2.4L4 1.6V6M0 3.8H4'],
  B: [4, 'M0 0H2.6L3.7 1V2L2.8 2.9H0M2.8 2.9L4 3.9V5L3 6H0V0'],
  C: [3.6, 'M3.6 0H1.4L0 1.4V4.6L1.4 6H3.6'],
  D: [4, 'M0 0H2.4L4 1.6V4.4L2.4 6H0Z'],
  E: [3.4, 'M3.4 0H0V6H3.4M0 3H2.8'],
  F: [3.4, 'M3.4 0H0V6M0 3H2.8'],
  G: [4, 'M4 0H1.4L0 1.4V4.6L1.4 6H4V3.2H2.4'],
  H: [4, 'M0 0V6M4 0V6M0 3H4'],
  I: [0, 'M0 0V6'],
  J: [3.2, 'M3.2 0V4.6L1.9 6H0'],
  K: [3.8, 'M0 0V6M3.8 0L.4 3L3.8 6'],
  L: [3.2, 'M0 0V6H3.2'],
  M: [5, 'M0 6V0L2.5 3.2L5 0V6'],
  N: [4, 'M0 6V0L4 6V0'],
  O: [4, 'M1.5 0H2.5L4 1.5V4.5L2.5 6H1.5L0 4.5V1.5Z'],
  P: [3.8, 'M0 6V0H2.6L3.8 1.1V2.3L2.6 3.4H0'],
  Q: [4, 'M1.5 0H2.5L4 1.5V4.5L2.5 6H1.5L0 4.5V1.5ZM2.4 4.2L4.2 6.4'],
  R: [3.8, 'M0 6V0H2.6L3.8 1.1V2.2L2.6 3.2H0M2 3.2L3.8 6'],
  S: [3.7, 'M3.7 0H1.1L0 1.1V2L1 3H2.7L3.7 4V4.9L2.6 6H0'],
  T: [3.8, 'M0 0H3.8M1.9 0V6'],
  U: [4, 'M0 0V4.5L1.5 6H2.5L4 4.5V0'],
  V: [4, 'M0 0L2 6L4 0'],
  W: [5.4, 'M0 0L1.3 6L2.7 2L4.1 6L5.4 0'],
  X: [4, 'M0 0L4 6M4 0L0 6'],
  Y: [4, 'M0 0L2 3L4 0M2 3V6'],
  Z: [3.8, 'M0 0H3.8L0 6H3.8'],
  "'": [0, 'M0 0V1.6'],
  '-': [2.2, 'M0 3H2.2'],
  0: [3.8, 'M1.3 0H2.5L3.8 1.3V4.7L2.5 6H1.3L0 4.7V1.3Z'],
  1: [1.7, 'M0 1.3L1.7 0V6'],
  2: [3.8, 'M0 1.2L1.2 0H2.7L3.8 1.1V2.3L.2 6H3.8'],
  3: [3.8, 'M0 0H3.6L1.7 2.5H2.6L3.8 3.7V4.9L2.7 6H1.1L0 5'],
  4: [4, 'M2.9 6V0L0 4.3H4'],
  5: [3.8, 'M3.5 0H.4V2.5H2.6L3.8 3.7V4.9L2.7 6H0'],
  6: [3.8, 'M3.4 0H1.5L0 1.5V4.9L1.1 6H2.7L3.8 4.9V3.7L2.7 2.6H0'],
  7: [3.7, 'M0 0H3.7L1.5 6'],
  8: [3.8, 'M1.2 0H2.6L3.5 .9V2L2.6 2.9H1.2L.3 2V.9ZM1.2 2.9L0 4V4.9L1.1 6H2.7L3.8 4.9V4L2.6 2.9'],
  9: [3.8, 'M.4 6H2.3L3.8 4.5V1.1L2.7 0H1.1L0 1.1V2.3L1.1 3.4H3.8'],
  ',': [0.3, 'M.4 5.3L0 7'],
  '.': [0, 'M0 4.8V6'],
  '+': [2.8, 'M0 3.4H2.8M1.4 2V4.8'],
};

/** Accents, by the code of the mark they are in Unicode. Drawn around the middle of the letter. */
export const MARKS: Record<string, string> = {
  // Grave, acute, circumflex, tilde, dots, ring, caron
  '\u0300': 'M-1 -2.7L.6 -1.6',
  '\u0301': 'M1 -2.7L-.6 -1.6',
  '\u0302': 'M-1.4 -1.6L0 -2.7L1.4 -1.6',
  '\u0303': 'M-1.6 -1.7L-.7 -2.5L.7 -1.8L1.6 -2.6',
  '\u0308': 'M-1.2 -2.6V-1.7M1.2 -2.6V-1.7',
  '\u030a': 'M0 -3L.9 -2.2L0 -1.4L-.9 -2.2Z',
  '\u030c': 'M-1.4 -2.7L0 -1.6L1.4 -2.7',
  // Cedilla
  '\u0327': 'M.3 6.6V7.4L-.8 8',
};

/** Pairs that leave a hole between them, as if a new word began there. */
const CLOSER: Record<string, number> = { LT: 1.5, LV: 1.2, LY: 1.2, ST: 0.5, CT: 0.5, CA: 0.6, FA: 1, PA: 0.6 };

export function lettering(text: string, options: { gap?: number; weight?: number; label?: string; drop?: (i: number, n: number) => number } = {}): SVGSVGElement {
  const { gap = 1.9, weight = 1.35, label = text, drop } = options;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  let x = 0;
  let before = '';
  /** Middle of the last letter. */
  let middle = 0;
  const draw = (d: string, at: number, y: number): SVGPathElement => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('transform', `translate(${at} ${y})`);
    svg.append(p);
    return p;
  };
  // Taken apart into letters and accents.
  const chars = text.toUpperCase().normalize('NFD').split('');
  chars.forEach((c, i) => {
    const y = drop ? drop(i, chars.length) : 0;
    if (c === ' ') {
      x += 2.6;
      before = '';
      return;
    }
    // Accents stand above the line and take no room, so that all titles are of one size.
    if (MARKS[c]) return void (draw(MARKS[c], middle, y).style.strokeWidth = String(weight * 0.75));
    const g = GLYPHS[c];
    if (!g) return;
    x -= CLOSER[before + c] ?? 0;
    before = c;
    draw(g[1], x, y);
    middle = x + g[0] / 2;
    x += g[0] + gap;
  });
  const w = x - gap;
  const m = weight / 2 + 0.05;
  svg.setAttribute('viewBox', `${-m} ${-m} ${w + m * 2} ${6 + m * 2}`);
  svg.setAttribute('class', 'lettering');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.style.setProperty('--weight', String(weight));
  svg.style.aspectRatio = String((w + m * 2) / (6 + m * 2));
  return svg;
}
