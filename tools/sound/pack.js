// Squeezes the finished sounds into the three files the game loads, src/audio/packs, with a list of what is where.
// Needs ffmpeg with libmp3lame in the path.
//
// usage: node tools/sound/pack.js EFFECTS [MUSIC]
//
// What is not in EFFECTS, and the music when it is left out, stays as it is in the files of now. So one new sound does
// not need the recordings of all the others.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const here = (p) => new URL(p, import.meta.url).pathname;
const { CUES, BEDS, NEAR, LAYERS } = (await runnerImport(here('../../src/audio/cues.ts'), { configFile: false, logLevel: 'error' })).module;
const [, , fx, music] = process.argv;
const effects = JSON.parse(readFileSync(`${fx}/effects.json`, 'utf8'));
const out = here('../../src/audio/packs');
mkdirSync(out, { recursive: true });
const old = existsSync(`${out}/index.json`) ? JSON.parse(readFileSync(`${out}/index.json`, 'utf8')) : {};
/** The takes of a sound as they were packed last time. */
function kept(pack, key) {
  if (!old[pack]?.[key]) throw new Error(`nobody has made ${key} yet`);
  const all = readFileSync(`${out}/${pack}.bin`);
  return [key, old[pack][key].map(([at, length, seconds]) => ({ ready: all.subarray(at, at + length), seconds }))];
}

/** Loops carry this much of their own end in front and of their beginning behind, so it does not matter where exactly a decoder starts. */
const PAD = 0.15;
const KIND = { effects: { rate: 32000, kbps: 48 }, loops: { rate: 24000, kbps: 32 } };

/** The samples of a 16 bit wav with one channel at 48 kHz, as numpy writes it. */
function samples(path) {
  const b = readFileSync(path);
  if (b.readUInt16LE(22) !== 1 || b.readUInt32LE(24) !== 48000 || b.toString('latin1', 36, 40) !== 'data') throw new Error(`${path}: not what is expected`);
  return b.subarray(44, 44 + b.readUInt32LE(40));
}

function squeeze(pcm, kind) {
  const { rate, kbps } = KIND[kind];
  const args = ['-v', 'error', '-f', 's16le', '-ar', '48000', '-ac', '1', '-i', '-', '-ar', String(rate), '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'];
  return execFileSync('ffmpeg', args, { input: pcm, maxBuffer: 1 << 26 });
}

function loop(path) {
  const x = samples(path);
  const pad = Math.round(PAD * 48000) * 2;
  return { pcm: Buffer.concat([x.subarray(x.length - pad), x, x.subarray(0, pad)]), seconds: x.length / 96000 };
}

const index = {};
let total = 0;
function pack(name, items) {
  const parts = [];
  const list = {};
  let at = 0;
  for (const [key, takes] of items) {
    list[key] = takes.map(({ pcm, seconds, kind, ready }) => {
      const b = ready ?? squeeze(pcm, kind);
      parts.push(b);
      at += b.length;
      return [at - b.length, b.length, Number(seconds.toFixed(6))];
    });
  }
  writeFileSync(`${out}/${name}.bin`, Buffer.concat(parts));
  index[name] = list;
  total += at;
  console.log(`${name}: ${items.length} sounds, ${(at / 1000).toFixed(0)} kB`);
}

const single = (key) => {
  if (!effects[key]) return kept('effects', key);
  return [key, Array.from({ length: effects[key].takes }, (_, i) => samples(`${fx}/${key}-${i}.wav`)).map((pcm) => ({ pcm, seconds: pcm.length / 96000, kind: 'effects' }))];
};
const around = (key) => !effects[key] ? kept('places', key) : [key, [{ ...loop(`${fx}/${key}-0.wav`), kind: 'loops' }]];

pack('effects', Object.keys(CUES).map(single));
pack('places', [...Object.keys(BEDS), ...Object.keys(NEAR)].map(around));
pack('music', LAYERS.map((k) => !music ? kept('music', k) : [k, [{ ...loop(`${music}/music-${k}.wav`), kind: 'loops' }]]));
// One line per sound keeps changes readable.
const text = Object.entries(index).map(([p, l]) => `  "${p}": {\n${Object.entries(l).map(([k, v]) => `    "${k}": ${JSON.stringify(v)}`).join(',\n')}\n  }`);
writeFileSync(`${out}/index.json`, `{\n  "pad": ${PAD},\n${text.join(',\n')}\n}\n`);
console.log(`together ${(total / 1e6).toFixed(2)} MB`);
if (total > 3.5e6) throw new Error('over the budget of 3.5 MB');
