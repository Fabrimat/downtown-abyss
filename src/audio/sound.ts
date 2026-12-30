import { BEDS, CUES, LAYERS, layers, NEAR, ROOM, VOICES, type BedName, type CueName, type Layer, type NearName, type Scene } from './cues';
import { Director, swallow, type Bite, type Voice, type Where } from './director';
import effectsUrl from './packs/effects.bin?url';
import list from './packs/index.json';
import musicUrl from './packs/music.bin?url';
import placesUrl from './packs/places.bin?url';

/** Volumes in the settings, 0 to 1. */
export interface Volumes {
  sound: number;
  music: number;
  ambience: number;
  /** Both ears hear everything. */
  mono?: boolean;
}

/** The levels in cues.ts are meant for these. */
export const USUAL: Volumes = { sound: 0.8, music: 0.5, ambience: 0.6 };
/** In dB: how the three sit against each other at the usual volumes, and what the whole gets in the end. */
const TRIM: Volumes = { sound: 0, music: -5, ambience: 4 };
const MASTER = 3;
/** Takes back what a compressor adds of its own accord. */
const MAKE_UP = -1.6;

const amp = (db: number): number => 10 ** (db / 20);
/** What a slider does. Hearing is not linear, so half way down is a good deal quieter than half. */
export const fader = (v: number, usual: number): number => (v <= 0 ? 0 : (v / usual) ** 1.6);

type Entry = readonly [at: number, bytes: number, seconds: number];
type Pack = 'effects' | 'places' | 'music';
const FILES: Record<Pack, string> = { effects: effectsUrl, places: placesUrl, music: musicUrl };
/** Decoded at a low rate to save memory: there is nothing above it in these files anyway. */
const RATES: Record<Pack, number> = { effects: 32000, places: 24000, music: 24000 };
const entries = (p: Pack): [string, Entry[]][] => Object.entries(list[p]) as unknown as [string, Entry[]][];

interface Take {
  buffer: AudioBuffer;
  /** Silence the coder has put in front. */
  skip: number;
}

interface Loop {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** On a first visit the offline copy is being downloaded right now. Waiting a little for it saves loading things twice. */
async function settled(): Promise<void> {
  if (!('serviceWorker' in navigator) || navigator.serviceWorker.controller) return;
  const registered = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!registered) return;
  await Promise.race([navigator.serviceWorker.ready, new Promise((done) => setTimeout(done, 6000))]);
}

/** Plays what the director allows, and keeps the loops going. Nothing in here can stop the game: without sound it is just quiet. */
export class Sound {
  private ctx: AudioContext | null = null;
  private readonly bus = {} as Record<'effects' | 'music' | 'ambience' | 'back', GainNode>;
  private readonly takes = new Map<string, Take[]>();
  private readonly lengths = new Map<string, number[]>();
  private readonly director = new Director(CUES, { room: ROOM, voices: VOICES }, (name) => this.lengths.get(name) ?? []);
  private readonly voices = new Map<number, Loop>();
  private readonly loops = new Map<string, Loop>();
  private readonly asked = new Map<Pack, Promise<void>>();
  private readonly missing = new Set<Pack>();
  /** The last one before the speakers. */
  private out: GainNode | null = null;
  private level: Volumes = { ...USUAL };
  private playing = false;
  private unlocked = false;
  private scene: Scene = { size: 0, danger: 0, night: 0, people: 0, green: 0, water: 0, traffic: 0, height: 0, gusts: 0, snow: 0 };
  private near: Partial<Record<NearName, number>> = {};
  /** For the tests: how many voices were started. */
  started = 0;

  /** Gets the effects ready. Call when the first picture is there; the rest follows with the first tap. */
  load(): Promise<void> {
    return this.fetch('effects');
  }

  /** What has arrived so far. */
  get ready(): readonly Pack[] {
    return (['effects', 'places', 'music'] as const).filter((p) => entries(p).every(([k]) => this.takes.has(`${p}/${k}`)));
  }

  /** What could not be loaded. The next run tries again. */
  get lacking(): readonly Pack[] {
    return [...this.missing];
  }

  /** Opens the loudspeakers. That can take a tenth of a second, so it is done when a finger or a button goes down, before anything begins. */
  wake(): void {
    if (this.ctx) return;
    try {
      this.build(new AudioContext({ latencyHint: 'interactive' }));
    } catch {
      // No loudspeakers, no sound.
    }
  }

  /** Must be called from a user gesture. Safe to call often. */
  unlock(): void {
    this.wake();
    if (!this.ctx) return;
    if (!this.unlocked) {
      this.unlocked = true;
      void this.fetch('effects')
        .then(settled)
        .then(() => this.fetch('music'))
        .then(() => this.fetch('places'));
    }
    this.resume();
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -14;
    press.knee.value = 6;
    press.ratio.value = 4;
    press.attack.value = 0.003;
    press.release.value = 0.2;
    const into = ctx.createGain();
    into.gain.value = amp(MASTER);
    const out = ctx.createGain();
    out.gain.value = amp(MAKE_UP);
    into.connect(press).connect(out).connect(ctx.destination);
    this.out = out;
    for (const k of ['effects', 'music', 'ambience', 'back'] as const) this.bus[k] = ctx.createGain();
    // Music and ambience step back together when something important is heard.
    this.bus.effects.connect(into);
    this.bus.music.connect(this.bus.back);
    this.bus.ambience.connect(this.bus.back);
    this.bus.back.connect(into);
    this.volumes(this.level);
  }

  private fetch(pack: Pack): Promise<void> {
    this.missing.delete(pack);
    let p = this.asked.get(pack);
    if (!p) {
      p = this.unpack(pack).catch(() => {
        // Offline before everything had arrived, most likely. The next run tries again.
        this.asked.delete(pack);
        this.missing.add(pack);
      });
      this.asked.set(pack, p);
    }
    return p;
  }

  private async unpack(pack: Pack): Promise<void> {
    const r = await fetch(FILES[pack]);
    if (!r.ok) throw new Error(`${pack}: ${r.status}`);
    const data = await r.arrayBuffer();
    const decoder = new OfflineAudioContext(1, 1, RATES[pack]);
    for (const [name, takes] of entries(pack)) {
      const done: Take[] = [];
      for (const [at, bytes] of takes) {
        const buffer = await decoder.decodeAudioData(data.slice(at, at + bytes));
        done.push({ buffer, skip: pack === 'effects' ? lead(buffer) : 0 });
      }
      this.takes.set(`${pack}/${name}`, done);
      if (pack === 'effects') this.lengths.set(name, takes.map((t) => t[2]));
    }
    this.spin();
  }

  volumes(v: Volumes): void {
    this.level = { ...v };
    if (!this.ctx) return;
    if (this.out) {
      // One channel is played on both sides.
      this.out.channelCount = v.mono ? 1 : 2;
      this.out.channelCountMode = v.mono ? 'explicit' : 'max';
    }
    const t = this.ctx.currentTime;
    this.bus.effects.gain.setTargetAtTime(fader(v.sound, USUAL.sound) * amp(TRIM.sound), t, 0.05);
    this.bus.music.gain.setTargetAtTime(fader(v.music, USUAL.music) * amp(TRIM.music), t, 0.05);
    this.bus.ambience.gain.setTargetAtTime(fader(v.ambience, USUAL.ambience) * amp(TRIM.ambience), t, 0.05);
  }

  suspend(): void {
    this.ctx?.suspend().catch(() => undefined);
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
  }

  // Loops

  /** Starts or stops the music and the city. A new run starts the piece from its first bar. */
  run(on: boolean, fresh = false): void {
    this.playing = on;
    if (on) for (const p of [...this.missing]) void this.fetch(p);
    if (fresh) {
      this.director.reset();
      for (const k of LAYERS) this.stop(`music/${k}`);
      this.near = {};
      this.spin();
    }
    this.mix(on ? 0.5 : 0.12);
  }

  /** What the loops should be like now. Meant to be called some ten times a second. */
  mood(scene: Scene, near: Partial<Record<NearName, number>>): void {
    this.scene = scene;
    this.near = near;
    if (!this.ctx) return;
    this.mix(0.6);
    const now = this.ctx.currentTime;
    const back = amp(-this.director.duck(now));
    this.bus.back.gain.setTargetAtTime(back, now, back < this.bus.back.gain.value ? 0.05 : 0.45);
  }

  private stop(key: string): void {
    const l = this.loops.get(key);
    if (!l || !this.ctx) return;
    this.loops.delete(key);
    l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    l.source.stop(this.ctx.currentTime + 0.15);
  }

  /** Sets every loop turning that is not. All layers of the music start in the same instant and stay together. */
  private spin(): void {
    const { ctx } = this;
    if (!ctx) return;
    const at = ctx.currentTime + 0.05;
    for (const pack of ['music', 'places'] as const) {
      const all = entries(pack);
      if (!all.every(([k]) => this.takes.has(`${pack}/${k}`))) continue;
      for (const [k, [entry]] of all) {
        const key = `${pack}/${k}`;
        if (this.loops.has(key)) continue;
        const source = ctx.createBufferSource();
        source.buffer = this.takes.get(key)![0]!.buffer;
        source.loop = true;
        source.loopStart = list.pad;
        source.loopEnd = list.pad + entry![2];
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(k in NEAR ? this.bus.effects : this.bus[pack === 'music' ? 'music' : 'ambience']);
        source.start(at, list.pad);
        this.loops.set(key, { source, gain });
      }
    }
    this.mix(0.5);
  }

  private mix(slow: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const on = this.playing ? 1 : 0;
    const set = (key: string, to: number): void => void this.loops.get(key)?.gain.gain.setTargetAtTime(on * to, now, slow);
    const l = layers(this.scene);
    for (const k of LAYERS) set(`music/${k}`, l[k satisfies Layer]);
    for (const k of Object.keys(BEDS) as BedName[]) set(`places/${k}`, BEDS[k].when(this.scene) * amp(BEDS[k].gain));
    for (const k of Object.keys(NEAR) as NearName[]) set(`places/${k}`, (this.near[k] ?? 0) * amp(NEAR[k].gain));
  }

  // Single sounds

  office(): void {
    this.play('stamp', { rate: 0.65 });
    this.play('paper', { rate: 0.8 });
    this.play('win');
  }

  play(name: CueName, where?: Where): void {
    if (this.ctx) this.voice(this.director.ask(name, this.ctx.currentTime, where));
  }

  swallow(b: Bite, where?: Where): void {
    if (this.ctx) for (const v of swallow(this.director, this.ctx.currentTime, b, where)) this.voice(v);
  }

  private voice(v: Voice | null): void {
    const { ctx } = this;
    if (!v || !ctx) return;
    for (const id of v.drop) this.hush(id);
    const take = this.takes.get(`effects/${v.name}`)?.[v.take];
    if (!take) return;
    const source = ctx.createBufferSource();
    source.buffer = take.buffer;
    source.playbackRate.value = v.rate;
    const gain = ctx.createGain();
    gain.gain.value = amp(v.gain);
    const pan = ctx.createStereoPanner();
    pan.pan.value = v.pan;
    source.connect(gain).connect(pan).connect(this.bus[v.bus]);
    source.onended = () => {
      this.voices.delete(v.id);
      pan.disconnect();
    };
    source.start(0, take.skip);
    this.voices.set(v.id, { source, gain });
    this.started++;
  }

  private hush(id: number): void {
    const v = this.voices.get(id);
    if (!v || !this.ctx) return;
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.012);
    v.source.stop(this.ctx.currentTime + 0.07);
  }
}

/** Seconds before the first thing that can be heard, less a hair. */
function lead(b: AudioBuffer): number {
  const d = b.getChannelData(0);
  let top = 0;
  for (const v of d) top = Math.max(top, Math.abs(v));
  const i = d.findIndex((v) => Math.abs(v) > top * 0.01);
  return Math.max(0, i / b.sampleRate - 0.002);
}
