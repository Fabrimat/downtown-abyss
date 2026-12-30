/**
 * The copy of the game for the developer tools. Whoever opens the page with ?dev plays this one: it is
 * made of the very same files, but every number in them can be changed while the game runs. The numbers
 * are found here, by reading the source, so a new constant shows up in the tools without any further work.
 *
 * A module that is asked for with `?tune` gets this treatment, and so does everything it imports. The
 * normal game never asks, and nothing in it changes.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';

const MARK = '?tune';
const NUMBERS = 'dev:numbers';

/** Files in which the numbers are shapes, file formats or names, not tuning. */
const CLOSED = /^render\/(models\/|geometry$|tailor$|wardrobe$|figures$)|^sim\/frozen$/;
/** Files whose formulas are open as well, not only their constants. */
const OPEN = /^(sim\/(?!archetypes$|atlas$|world$|terrain$|bodies$)[a-z]+|render\/view)$/;
/** Sizes that the rest of the code is built around. */
const FIXED: Readonly<Record<string, readonly string[]>> = {
  'sim/terrain': ['CH', 'NODE', 'NODES', 'MEMO', 'CHUNK_MEMO'],
  'sim/world': ['OFFSET', 'SPAN'],
  'audio/sound': ['RATES'],
  // Directions, corners and shorthands.
  'sim/archetypes': ['S'],
  'sim/traffic': ['POINTS'],
  'sim/plan/land': ['D', 'GRAD_X', 'GRAD_Z'],
  'sim/plan/macro': ['M', 'DI', 'DJ'],
  // The names of the surfaces are numbers for the shader.
  'sim/plan/ground': ['LAYERS', 'ROUND', 'SURFACE', 'SNOWED'],
  'sim/plan/net': ['ROADS'],
};
/** The tools apply these again after every change. */
const APPLIED: ReadonlySet<string> = new Set(['render/quality']);
/** Whatever these say goes into the city while it is built. */
const BUILT = /^sim\/(plan\/|archetypes$|seasonal$)/;

/** When a changed number counts: at once, from the next run on, or after the page has been loaded again. */
export type When = 'now' | 'run' | 'page';

/** What the tools know about a constant. */
export interface About {
  doc: string;
  when: When;
  /** Large numbers in it are colours. */
  hex: boolean;
}
/** And about a number in a formula: the function it is in, and what stands before and after it. */
export type Line = [value: number, where: string, before: string, after: string, when: When];

const isFn = (n: ts.Node): n is ts.FunctionLikeDeclaration => ts.isFunctionLike(n) && 'body' in n;
const parse = (file: string, code: string): ts.SourceFile => ts.createSourceFile(file, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);

/** Without `as const`, `satisfies` and brackets. */
function bare(e: ts.Expression): ts.Expression {
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

/** Tuning constants are written in capital letters. */
const SHOUTED = /^[A-Z][A-Z0-9_]*$/;

/** Is it worked out from other constants, and can that be done again when one of them changes? */
function isSum(given: ts.Expression): boolean {
  let names = false;
  const ok = (e: ts.Expression): boolean => {
    const n = bare(e);
    if (ts.isNumericLiteral(n)) return true;
    if (ts.isIdentifier(n)) {
      if (!SHOUTED.test(n.text)) return false;
      return (names = true);
    }
    if (ts.isPropertyAccessExpression(n)) return n.expression.getText() === 'Math' || ok(n.expression);
    if (ts.isPrefixUnaryExpression(n)) return ok(n.operand);
    if (ts.isBinaryExpression(n)) return ok(n.left) && ok(n.right);
    if (!ts.isCallExpression(n)) return false;
    // The total of a table.
    if (ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'reduce') return ok(n.expression.expression);
    return n.expression.getText().startsWith('Math.') && n.arguments.every(ok);
  };
  return ok(given) && names;
}

/** Where a piece of code runs: a When, or the `file#name` of a function that hands the question on to its callers. */
function placeOf(node: ts.Node, file: string): string {
  let inside = false;
  for (let n = node; n.parent; n = n.parent) {
    if (isFn(n)) inside = true;
    if (ts.isClassDeclaration(n.parent)) {
      if (BUILT.test(file)) return 'run';
      // What a class sets up, it sets up once: the picture with the page, the city with every run.
      const once = /^(render|audio)\//.test(file) ? 'page' : 'run';
      return ts.isConstructorDeclaration(n) || (ts.isPropertyDeclaration(n) && !inside) ? once : 'now';
    }
    if (!ts.isSourceFile(n.parent)) continue;
    if (inside && BUILT.test(file)) return 'run';
    if (ts.isFunctionDeclaration(n) && n.name) return `${file}#${n.name.text}`;
    if (ts.isVariableStatement(n)) {
      const d = n.declarationList.declarations.find((k) => k.pos <= node.pos && k.end >= node.end);
      if (d && ts.isIdentifier(d.name) && d.initializer) {
        const e = bare(d.initializer);
        if (isFn(e) || isSum(e)) return `${file}#${d.name.text}`;
      }
    }
    // A function that is kept in a table: nobody can tell who calls it, so the best guess.
    return inside ? 'now' : 'page';
  }
  return 'page';
}

const BELOW: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken]);

/** Does this name say how often a loop goes round, or how large a list is? Other code relies on that, and 0 may mean for ever. */
function counting(n: ts.Identifier): boolean {
  if (ts.isPropertyAssignment(n.parent) && n.parent.name.getText() === 'length') return true;
  let times = false;
  for (let q: ts.Node = n; q.parent && !isFn(q) && !ts.isBlock(q); q = q.parent) {
    const up = q.parent;
    if (ts.isNewExpression(up) && /Array$|^InstancedMesh$|^Memo$/.test(up.expression.getText())) return true;
    if (ts.isBinaryExpression(up) && up.operatorToken.kind === ts.SyntaxKind.AsteriskToken) times = true;
    if (!ts.isForStatement(up)) continue;
    if (q === up.incrementor) return true;
    if (q !== up.condition || !ts.isBinaryExpression(q) || !BELOW.has(q.operatorToken.kind)) return false;
    return q.right === n ? ts.isIdentifier(q.left) : times && n.end <= q.left.end;
  }
  return false;
}

/** Who uses which name, over all files. Tells from when on a changed number counts. */
export class Uses {
  private readonly at = new Map<string, Set<string>>();
  /** Names of numbers that only count, see `counting`. */
  readonly counts = new Set<string>();

  constructor(root: string) {
    for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      const file = f.replaceAll('\\', '/').replace(/\.ts$/, '');
      // The online part is only in some builds, and the tools are the same in all of them.
      if (f.endsWith('.ts') && !f.endsWith('.d.ts') && !/^(dev|online)\//.test(file)) this.read(file, parse(f, readFileSync(join(root, f), 'utf8')));
    }
  }

  private read(file: string, source: ts.SourceFile): void {
    const names = new Map<string, string>();
    for (const s of source.statements) {
      if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text.startsWith('.')) {
        const from = join(dirname(file), s.moduleSpecifier.text).replaceAll('\\', '/');
        const list = s.importClause?.namedBindings;
        if (list && ts.isNamedImports(list)) for (const e of list.elements) names.set(e.name.text, `${from}#${(e.propertyName ?? e.name).text}`);
      } else if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) names.set(d.name.text, `${file}#${d.name.text}`);
      } else if (ts.isFunctionDeclaration(s) && s.name) names.set(s.name.text, `${file}#${s.name.text}`);
    }
    const visit = (n: ts.Node): void => {
      if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return;
      if (ts.isIdentifier(n)) {
        const to = names.get(n.text);
        const p = n.parent;
        const label = (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p)) && p.name === n;
        if (to && !label && counting(n)) this.counts.add(to);
        if (to && !label) this.at.set(to, (this.at.get(to) ?? new Set<string>()).add(placeOf(n, file)));
      }
      ts.forEachChild(n, visit);
    };
    visit(source);
  }

  /** Follows a place to where it ends up. */
  when(place: string, seen = new Set<string>()): When {
    if (place === 'now' || place === 'run' || place === 'page') return place;
    if (seen.has(place)) return 'page';
    seen.add(place);
    const all = [...(this.at.get(place) ?? ['now'])].map((p) => this.when(p, seen));
    return all.includes('now') ? 'now' : all.includes('run') ? 'run' : 'page';
  }
}

/** The name of the function around a number. */
function nameOf(node: ts.Node): string {
  let name = '';
  for (let n = node; n.parent && !ts.isClassDeclaration(n); n = n.parent) {
    if (ts.isConstructorDeclaration(n)) name = 'constructor';
    else if ((isFn(n) || ts.isPropertyDeclaration(n) || ts.isVariableDeclaration(n) || ts.isPropertyAssignment(n)) && n.name) name = n.name.getText();
  }
  return name;
}

const PICKERS = /(^|\.)(hash\w*|int|from|fill|toFixed|slice|padStart|imul)$/;
const S = ts.SyntaxKind;
const EXACT: ReadonlySet<ts.SyntaxKind> = new Set([S.EqualsEqualsEqualsToken, S.ExclamationEqualsEqualsToken, S.PercentToken, S.AmpersandToken, S.BarToken, S.CaretToken, S.LessThanLessThanToken, S.GreaterThanGreaterThanToken, S.GreaterThanGreaterThanGreaterThanToken]);

/** Numbers that count, choose or address something. Changing them breaks things and tunes nothing. */
function structural(n: ts.NumericLiteral): boolean {
  const v = Number(n.text);
  if (v <= 2 && Number.isInteger(v)) return true;
  if (v < 1e-3 || v > 1e5 || Math.abs(v - Math.PI * 2) < 1e-3 || /^0x/i.test(n.getText())) return true;
  const p = ts.isPrefixUnaryExpression(n.parent) ? n.parent.parent : n.parent;
  if (ts.isElementAccessExpression(p) || ts.isCaseClause(p) || ts.isEnumMember(p) || ts.isNewExpression(p)) return true;
  if (ts.isPropertyAssignment(p) && (p.name === n || p.name.getText() === 'length')) return true;
  if (ts.isCallExpression(p) && PICKERS.test(p.expression.getText())) return true;
  if (ts.isBinaryExpression(p) && EXACT.has(p.operatorToken.kind)) return true;
  for (let q: ts.Node = n; q.parent && !isFn(q); q = q.parent) if (ts.isForStatement(q.parent) && q !== q.parent.statement) return true;
  return false;
}

/** The comment right above a line or behind it, as plain text. */
function docOf(s: ts.Node, code: string): string {
  const above = (ts.getLeadingCommentRanges(code, s.pos) ?? []).slice(-1).filter((r) => code.slice(r.end, s.getStart()).split('\n').length <= 2);
  return [...above, ...(ts.getTrailingCommentRanges(code, s.end) ?? [])]
    .map((r) =>
      code
        .slice(r.pos, r.end)
        .replace(/^\/\*+|\*+\/$|^\s*\*+ ?|^\/\/ ?/gm, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .join(' ');
}

/** Rewrites one file so that its numbers can be changed. `file` is its path in src, without the ending. */
export function tune(file: string, code: string, when: (place: string) => When, counts: ReadonlySet<string> = new Set()): string {
  if (CLOSED.test(file) || !/^(sim|render|audio)\//.test(file)) return code;
  const source = parse(file, code);
  const edits: [from: number, to: number, text: string][] = [];
  const lines: Line[] = [];

  for (const s of source.statements) {
    if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) continue;
    let text = '';
    let loose = false;
    for (const d of s.declarationList.declarations) {
      if (!d.initializer || !ts.isIdentifier(d.name) || !SHOUTED.test(d.name.text) || FIXED[file]?.includes(d.name.text)) continue;
      const e = bare(d.initializer);
      if (isFn(e) || ts.isNewExpression(e) || ts.isStringLiteralLike(e) || ts.isTemplateExpression(e) || ts.isTaggedTemplateExpression(e)) continue;
      const name = d.name.text;
      // A table is changed from the inside, a number has to be put in its place.
      const table = ts.isObjectLiteralExpression(e) || ts.isArrayLiteralExpression(e);
      if (!table && counts.has(`${file}#${name}`)) continue;
      loose ||= !table;
      const about: About = { doc: docOf(s, code), when: BUILT.test(file) ? 'run' : APPLIED.has(file) ? 'now' : when(`${file}#${name}`), hex: /0x[0-9a-f]{6}/i.test(e.getText()) };
      text += ` $tune.top(${JSON.stringify(file)},${JSON.stringify(name)},${name},${table ? 'null' : `(v)=>{${name}=v}`},${JSON.stringify(about)}${isSum(e) ? `,()=>${e.getText()}` : ''});`;
    }
    if (!text) continue;
    // Whoever imports it sees every change: modules share the name and not the value.
    if (loose) {
      const word = s.declarationList.getStart();
      edits.push([word, word + 'const'.length, 'let']);
    }
    edits.push([s.end, s.end, `;${text}`]);
  }

  if (OPEN.test(file)) {
    const visit = (n: ts.Node, inside: boolean): void => {
      if (ts.isTypeNode(n)) return;
      if (ts.isNumericLiteral(n)) {
        if (!inside || structural(n)) return;
        const { line } = source.getLineAndCharacterOfPosition(n.getStart());
        const from = source.getPositionOfLineAndCharacter(line, 0);
        const end = code.indexOf('\n', from);
        const before = code.slice(from, n.getStart()).trimStart();
        const after = code.slice(n.end, end < 0 ? code.length : end).trimEnd();
        edits.push([n.getStart(), n.end, `$lines[${lines.length}]`]);
        lines.push([Number(n.text), nameOf(n), before.slice(-60), after.slice(0, 60), when(placeOf(n, file))]);
        return;
      }
      const deeper = inside || isFn(n) || ts.isPropertyDeclaration(n);
      ts.forEachChild(n, (k) => visit(k, deeper));
    };
    visit(source, false);
  }

  if (edits.length === 0) return code;
  let out = '';
  let at = 0;
  for (const [from, to, text] of edits.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    out += code.slice(at, from) + text;
    at = to;
  }
  // All on the first line, so that the others keep their numbers.
  const head = `import { $tune } from '${NUMBERS}'; ${lines.length > 0 ? `const $lines = $tune.lines(${JSON.stringify(file)},${JSON.stringify(lines)}); ` : ''}`;
  return head + out + code.slice(at);
}

export function tuning(): Plugin {
  const src = resolve('src').replaceAll('\\', '/');
  /** In the copy these take the place of the ones that everybody else gets. */
  const swaps = new Map(['tools', 'shelf'].map((f) => [`${src}/${f}.ts`, `${src}/dev/${f}.ts`]));
  let uses: Uses | null = null;
  return {
    name: 'tuning',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (source === NUMBERS) return `${src}/dev/numbers.ts${MARK}`;
      const asked = source.endsWith(MARK);
      if (!asked && !importer?.endsWith(MARK)) return null;
      const found = await this.resolve(asked ? source.slice(0, -MARK.length) : source, importer?.replace(MARK, ''), { skipSelf: true });
      const id = found?.id.replaceAll('\\', '/');
      if (!found || !id?.startsWith(`${src}/`) || !id.endsWith('.ts')) return found;
      // Whoever asks with the mark means this very file, for example a server that asks once more for what it was told.
      return (asked || importer?.startsWith(`${src}/dev/`) ? id : (swaps.get(id) ?? id)) + MARK;
    },
    load(id) {
      if (!id.endsWith(MARK)) return null;
      const path = resolve(id.slice(0, -MARK.length)).replaceAll('\\', '/');
      // A development server hands on whatever it was asked for. Only the source of the game is read here.
      if (!path.startsWith(`${src}/`) || !path.endsWith('.ts') || path.includes('?')) return null;
      const file = path.slice(src.length + 1).replace(/\.ts$/, '');
      const all = (uses ??= new Uses(src));
      return { code: tune(file, readFileSync(path, 'utf8'), (place) => all.when(place), all.counts), moduleType: 'ts', map: null };
    },
  };
}
