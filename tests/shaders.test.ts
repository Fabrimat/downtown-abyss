/**
 * Direct3D compiles the shaders on Windows and is stricter than anything these tests can run, see
 * e2e/shaders.spec.ts. These are its rules that can be checked by reading: a function has one way
 * out, at its end, and whatever a pixel shader reads is written by the vertex shader that goes with it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { ShaderChunk, ShaderLib, ShaderMaterial, type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, test } from 'vitest';
import * as figures from '../src/render/figures';
import { frontMaterial } from '../src/render/fronts';
import * as materials from '../src/render/materials';
import { mirrored } from '../src/render/lustre';
import { dress, light, missing, undress } from '../src/render/surfaces';
import { Torrent } from '../src/render/torrent';

const plain = (s: string): string => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const unfold = (s: string): string => s.replace(/^[ \t]*#include +<([\w.]+)>/gm, (_, k: string) => unfold((ShaderChunk as Record<string, string>)[k] ?? ''));

/** Names and bodies of the functions in a piece of a shader. */
function functions(code: string): { name: string; out: string[]; body: string }[] {
  const list: { name: string; out: string[]; body: string }[] = [];
  for (const m of code.matchAll(/\b(?:void|bool|int|float|[iub]?vec[234]|mat[234])\s+(\w+)\s*\(([^;{}]*)\)\s*\{/g)) {
    let depth = 1;
    let end = m.index + m[0].length;
    const from = end;
    for (; depth > 0 && end < code.length; end++) depth += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    list.push({ name: m[1]!, out: [...m[2]!.matchAll(/\b(?:in)?out\s+\w+\s+(\w+)/g)].map((k) => k[1]!), body: code.slice(from, end - 1) });
  }
  return list;
}

/** Every template with shader code in the sources of the renderer. */
const PIECES = readdirSync('src/render')
  .filter((f) => f.endsWith('.ts'))
  .flatMap((file) => [...readFileSync(`src/render/${file}`, 'utf8').matchAll(/\/\* glsl \*\/ `([^`]*)`/g)].map((m) => ({ file, code: plain(m[1]!) })));

describe('shaders', () => {
  test('every function has one way out, at its end', () => {
    let n = 0;
    const bad: string[] = [];
    for (const { file, code } of PIECES) {
      for (const { name, body } of functions(code)) {
        n++;
        const returns = [...body.matchAll(/\breturn\b/g)];
        if (returns.length > 1 || (returns.length === 1 && !/\breturn\b[^;]*;\s*$/.test(body))) bad.push(`${file}: ${name}`);
      }
    }
    expect(n).toBeGreaterThan(8);
    expect(bad).toEqual([]);
  });

  test('no loop is left early, and none throws a pixel away', () => {
    const bad: string[] = [];
    for (const { file, code } of PIECES) {
      for (const m of code.matchAll(/\bfor\s*\((?:[^()]|\([^()]*\))*\)\s*\{/g)) {
        let depth = 1;
        let end = m.index + m[0].length;
        const from = end;
        for (; depth > 0 && end < code.length; end++) depth += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
        const jump = /\b(continue|break|discard|return)\b/.exec(code.slice(from, end));
        if (jump) bad.push(`${file}: ${jump[0]} in ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('whatever comes out of a function is set in any case', () => {
    const bad: string[] = [];
    for (const { file, code } of PIECES) {
      for (const { name, out, body } of functions(code)) {
        // What stands inside of further brackets may be left out.
        let depth = 0;
        const always = [...body].filter((c) => (depth += c === '{' ? 1 : c === '}' ? -1 : 0) === 0 && c !== '}').join('');
        for (const k of out) if (!new RegExp(`(^|[;}\\s])${k}(\\.\\w+)?\\s*=[^=]|\\(([^;]*,)?\\s*${k}\\s*[,)]`).test(always)) bad.push(`${file}: ${k} of ${name}`);
      }
    }
    expect(bad).toEqual([]);
  });

  /**
   * Two cells next to each other have to agree about the corners between them, to the last bit. No
   * picture here can show when they do not: it takes a graphics card that rounds in its own way.
   */
  test('noise takes its corners from whole numbers', () => {
    const noise = PIECES.flatMap(({ code }) => functions(code)).filter(({ name }) => /noise/i.test(name));
    expect(noise.length).toBeGreaterThan(0);
    for (const { name, body } of noise) {
      expect(body, name).not.toMatch(/\bhash\w*\s*\(|\bsin\s*\(|\bfract\s*\([^)]*\*/);
      expect(body, name).toMatch(/\bhighp uvec/);
    }
    // Asking for the neighbour of a cell is the beginning of such a noise.
    const bad = PIECES.flatMap(({ file, code }) => [...code.matchAll(/\bhash12\s*\([^;]*?[+-]\s*i?vec2\s*\([^;]*?;/g)].map((m) => `${file}: ${m[0]}`));
    expect(bad).toEqual([]);
  });

  /** Vertex and pixel shader of a material the way they reach the compiler, before the switches are read. */
  const built = (m: Material): [string, string] => {
    const from = m instanceof ShaderMaterial ? m : ShaderLib.lambert;
    const s = { uniforms: {}, vertexShader: from.vertexShader, fragmentShader: from.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(s, null as unknown as WebGLRenderer);
    return [plain(unfold(s.vertexShader)), plain(unfold(s.fragmentShader))];
  };

  /** In the rich light, see surfaces.ts. */
  const rich = <T extends Material>(m: T): T => {
    dress(m, 12, true);
    return m;
  };

  test('the rich light finds every place in the plain shaders that it changes', () => {
    missing.length = 0;
    const all = [materials.cityMaterial(), frontMaterial(), figures.figureMaterial({} as never), materials.groundMaterial(), materials.waterMaterial(), materials.decalMaterial(), materials.shaftMaterial(), materials.shaftMaterial(true), materials.ringMaterial(), materials.markMaterial(), new Torrent().mesh.material];
    for (const m of all) {
      const before = built(m)[1];
      expect(built(rich(m))[1], m.customProgramCacheKey()).not.toBe(before);
    }
    expect(missing).toEqual([]);
  });

  test('only what is drawn in steps of samples fades in steps of samples, everything else keeps the dots', () => {
    for (const m of [materials.cityMaterial(), frontMaterial(), figures.figureMaterial({} as never)]) {
      const key = m.customProgramCacheKey();
      // The build takes out spaces.
      const pixel = built(rich(m))[1].replaceAll(' ', '');
      expect(pixel.includes('gl_FragColor.a=1.-sheer;'), key).toBe(m.alphaToCoverage);
      expect(pixel.includes('if(cutShare()>sieve(gl_FragCoord.xy))discard;'), key).toBe(!m.alphaToCoverage);
      undress(m);
      expect(m.alphaToCoverage, key).toBe(false);
    }
  });

  test('a plain program made after a rich one keeps the light for when the rich one comes back', () => {
    for (const m of [materials.cityMaterial(), frontMaterial(), figures.figureMaterial({} as never), materials.groundMaterial(), materials.waterMaterial()]) {
      const key = m.customProgramCacheKey();
      for (let i = 0; i < 2; i++) undress(rich(m));
      const s = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
      m.onBeforeCompile(s, null as unknown as WebGLRenderer);
      expect(Object.keys(s.uniforms), key).toEqual(expect.arrayContaining(Object.keys(light)));
      expect(m.customProgramCacheKey()).toBe(key);
      expect(s.fragmentShader).not.toContain('pools(');
    }
  });

  test('one flat colour is no picture, also with darker corners', () => {
    const row = (f: (x: number) => number): Uint8Array => Uint8Array.from({ length: 400 }, (_, i) => f(Math.floor(i / 4)));
    const dim = row((x) => 128 - Math.round(17 * Math.abs(x - 49.5) / 50));
    expect(mirrored(dim, dim)).toBe(true);
    expect(mirrored(dim, row(() => 90))).toBe(false);
    expect(mirrored(row((x) => 90 + x), row((x) => 90 + x))).toBe(false);
  });

  test.each([
    ['city', () => materials.cityMaterial()],
    ['ground', () => materials.groundMaterial()],
    ['figure', () => figures.figureMaterial({} as never)],
    ['fall', () => new Torrent().mesh.material],
    ['front', () => frontMaterial()],
    ['rich city', () => rich(materials.cityMaterial())],
    ['rich front', () => rich(frontMaterial())],
    ['rich figure', () => rich(figures.figureMaterial({} as never))],
    ['rich fall', () => rich(new Torrent().mesh.material)],
  ] as const)('the pixels of the %s read nothing that was not written', (_, make) => {
    const [vertex, pixel] = built(make());
    const own = [...pixel.matchAll(/\bvarying\s+(\w+)\s+(v\w+)\s*;/g)].map((m) => [m[1]!, m[2]!] as const);
    const main = functions(vertex).find((f) => f.name === 'main')!.body;
    const bad: string[] = [];
    for (const [type, name] of own) {
      // Chunks of three.js bring their own pairs, behind their own switches.
      if (!PIECES.some(({ code }) => new RegExp(`\\bvarying\\s+${type}\\s+${name}\\b`).test(code))) continue;
      if (!new RegExp(`\\bvarying\\s+${type}\\s+${name}\\s*;`).test(vertex)) bad.push(`${name} is unknown to the vertex shader`);
      if (!new RegExp(`\\b${name}(\\.\\w+)?\\s*=[^=]`).test(main)) bad.push(`${name} is never written`);
    }
    expect(own.length).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });
});
