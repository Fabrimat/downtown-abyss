/**
 * One picture with everything that is painted on the fronts of businesses: a symbol for each kind,
 * what can be seen through its window, and the names on the signs. Drawn here and not loaded, so
 * that it costs nothing to download and speaks the language of the player.
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { Rng } from '../core/rng';
import { PLAIN, TRADES, type TradeKey } from '../sim/trades';

/** Pixels of the picture, and of the three kinds of cells in it. */
export const SHEET = { w: 2048, h: 2048 } as const;
export const WINDOW = { w: 256, h: 128, row: 8, y: 0 } as const;
export const SYMBOL = { w: 128, h: 128, row: 16, y: 768 } as const;
export const NAME = { w: 256, h: 32, row: 8, y: 1152 } as const;

const INK = '#2a2433';
const CREAM = '#fff6e0';
const CRUST = '#d99a4e';
const CHEESE = '#ffd35c';
const TOMATO = '#e0483a';
const GREEN = '#5f9e4a';
const BROWN = '#7a4f35';
const STEEL = '#aeb8c2';
const BLUE = '#3f8fd0';
const PINK = '#f48fb1';

/** Draws on a square of 100 by 100. */
class Pen {
  constructor(readonly c: CanvasRenderingContext2D) {}

  dot(x: number, y: number, r: number, hex: string, ry = r): this {
    this.c.fillStyle = hex;
    this.c.beginPath();
    this.c.ellipse(x, y, r, ry, 0, 0, 7);
    this.c.fill();
    return this;
  }

  ring(x: number, y: number, r: number, hex: string, w: number, from = 0, to = Math.PI * 2): this {
    this.c.strokeStyle = hex;
    this.c.lineWidth = w;
    this.c.beginPath();
    this.c.arc(x, y, r, from, to);
    this.c.stroke();
    return this;
  }

  /** The part of a disc between two angles, closed by a straight line. */
  cut(x: number, y: number, r: number, hex: string, from: number, to: number, ry = r): this {
    this.c.fillStyle = hex;
    this.c.beginPath();
    this.c.ellipse(x, y, r, ry, 0, from, to);
    this.c.fill();
    return this;
  }

  box(x: number, y: number, w: number, h: number, hex: string, round = 0): this {
    this.c.fillStyle = hex;
    this.c.beginPath();
    this.c.roundRect(x, y, w, h, round);
    this.c.fill();
    return this;
  }

  shape(hex: string, ...p: number[]): this {
    this.c.fillStyle = hex;
    this.c.beginPath();
    for (let k = 0; k < p.length; k += 2) this.c.lineTo(p[k]!, p[k + 1]!);
    this.c.closePath();
    this.c.fill();
    return this;
  }

  line(hex: string, w: number, ...p: number[]): this {
    this.c.strokeStyle = hex;
    this.c.lineWidth = w;
    this.c.beginPath();
    for (let k = 0; k < p.length; k += 2) this.c.lineTo(p[k]!, p[k + 1]!);
    this.c.stroke();
    return this;
  }
}

const PI = Math.PI;

const SYMBOLS: Record<TradeKey, (p: Pen) => void> = {
  pizzeria: (p) => p.shape(CRUST, 10, 22, 90, 22, 50, 94).shape(CHEESE, 18, 32, 82, 32, 50, 88).box(8, 14, 84, 16, CRUST, 8).dot(40, 44, 8, TOMATO).dot(62, 46, 8, TOMATO).dot(50, 66, 7, TOMATO).dot(51, 40, 3, GREEN),
  bakery: (p) => {
    p.c.save();
    p.c.translate(50, 50);
    p.c.rotate(-0.6);
    p.dot(0, 0, 44, CRUST, 19).dot(0, -3, 38, '#e9b065', 13);
    for (const x of [-22, -4, 14]) p.line(CREAM, 6, x, 6, x + 10, -10);
    p.c.restore();
  },
  cafe: (p) => p.ring(74, 56, 12, CREAM, 7).box(20, 40, 54, 38, CREAM, 14).box(20, 40, 54, 10, CREAM).box(26, 44, 42, 7, '#6b4330', 3).box(12, 82, 70, 7, CREAM, 3).line(CREAM, 5, 36, 32, 32, 24, 38, 16).line(CREAM, 5, 56, 32, 52, 24, 58, 16),
  gelateria: (p) => p.shape(CRUST, 30, 52, 70, 52, 50, 97).dot(34, 42, 17, PINK).dot(66, 42, 17, '#9fdcc0').dot(50, 24, 18, '#fff1cf').dot(50, 7, 6, TOMATO).box(28, 48, 44, 7, '#c4843c', 3),
  burgers: (p) => p.cut(50, 44, 40, '#e0a050', PI, PI * 2, 30).box(8, 45, 84, 9, '#7fb352', 4).box(12, 54, 76, 12, '#6d3f2a', 5).shape(CHEESE, 16, 53, 84, 53, 66, 64, 50, 54).box(12, 67, 76, 17, '#e0a050', 8).dot(36, 28, 3, CREAM).dot(52, 22, 3, CREAM).dot(66, 30, 3, CREAM),
  kebab: (p) => p.line(STEEL, 5, 50, 3, 50, 97).shape('#a8623a', 22, 18, 78, 18, 64, 84, 36, 84).shape('#c98350', 22, 18, 46, 18, 44, 84, 36, 84).line('#7d4326', 4, 25, 34, 74, 34).line('#7d4326', 4, 29, 52, 70, 52).line('#7d4326', 4, 33, 70, 67, 70).box(28, 86, 44, 6, STEEL, 3),
  noodles: (p) => {
    p.line(BROWN, 5, 52, 46, 88, 4).line(BROWN, 5, 62, 46, 97, 12);
    p.cut(50, 48, 42, '#d9414e', 0, PI, 40).box(34, 84, 32, 9, '#d9414e', 3).box(5, 43, 90, 10, CREAM, 5);
    for (const x of [18, 32, 46, 60, 74]) p.ring(x, 42, 8, CHEESE, 5, PI, PI * 2);
  },
  sushi: (p) => p.box(8, 56, 84, 26, '#ffffff', 12).cut(50, 58, 45, '#f5825a', PI, PI * 2, 32).line(CREAM, 5, 26, 34, 34, 56).line(CREAM, 5, 46, 27, 54, 57).line(CREAM, 5, 66, 31, 73, 55).box(42, 24, 14, 58, '#243b34'),
  tacos: (p) => {
    for (let k = 0; k < 7; k++) p.dot(14 + k * 12, 48 - Math.sin((k + 0.5) * 0.45) * 26, 10, [GREEN, TOMATO, '#7fb352'][k % 3]!);
    p.cut(50, 76, 45, '#f2b84a', PI, PI * 2, 46).dot(30, 60, 3, CRUST).dot(52, 48, 3, CRUST).dot(68, 64, 3, CRUST);
  },
  trattoria: (p) => {
    p.dot(50, 54, 42, '#ffffff', 40).dot(50, 54, 31, '#e8e2d4', 29);
    for (const r of [22, 15, 8]) p.ring(50, 52, r, CHEESE, 6);
    p.dot(50, 46, 12, TOMATO, 9).dot(56, 42, 4, GREEN);
  },
  bar: (p) => p.ring(76, 56, 14, CREAM, 8).box(18, 28, 54, 64, '#f2b233', 7).box(26, 44, 7, 40, '#ffd879', 3).box(42, 44, 7, 40, '#ffd879', 3).dot(26, 26, 13, '#ffffff').dot(45, 20, 16, '#ffffff').dot(64, 26, 13, '#ffffff').box(18, 26, 54, 10, '#ffffff'),
  fish: (p) => p.shape('#5aa7cc', 66, 50, 96, 24, 90, 50, 96, 76).dot(42, 50, 38, '#6fb8dc', 24).cut(42, 52, 36, CREAM, 0, PI, 20).dot(22, 44, 6, '#ffffff').dot(21, 44, 3, INK).ring(24, 52, 18, '#4b8fb2', 4, -0.9, 0.9),
  butcher: (p) => p.dot(46, 44, 40, '#c8424a', 32).dot(46, 43, 32, '#e0686a', 24).ring(34, 38, 9, CREAM, 6).box(68, 58, 26, 13, CREAM, 6).dot(94, 57, 7, CREAM).dot(94, 71, 7, CREAM),
  sweets: (p) => p.shape(PINK, 24, 50, 3, 30, 3, 70).shape(PINK, 76, 50, 97, 30, 97, 70).dot(50, 50, 28, '#ffffff').ring(50, 50, 18, '#e0559a', 9, 0.3, 4.6).dot(50, 50, 6, '#e0559a'),
  grocer: (p) => p.line(BROWN, 6, 52, 26, 60, 8).shape(GREEN, 58, 18, 84, 6, 78, 26).dot(36, 56, 27, TOMATO, 30).dot(62, 56, 27, TOMATO, 30).dot(28, 46, 7, '#f58a78', 9),
  minimarket: (p) => p.line(CREAM, 7, 4, 18, 20, 18, 34, 68, 82, 68).shape(CREAM, 22, 28, 94, 28, 84, 60, 32, 60).dot(40, 84, 8, CREAM).dot(76, 84, 8, CREAM).box(40, 34, 7, 20, '#e07f2c').box(56, 34, 7, 20, '#e07f2c').box(72, 34, 7, 20, '#e07f2c'),
  clothes: (p) => p.shape('#ffffff', 34, 12, 66, 12, 97, 34, 84, 54, 74, 46, 74, 92, 26, 92, 26, 46, 16, 54, 3, 34).cut(50, 11, 14, '#2c2f3a', 0, PI),
  shoes: (p) => p.shape(CREAM, 6, 18, 36, 18, 42, 46, 84, 58, 95, 74, 6, 74).box(4, 74, 93, 11, '#6b4330', 4).line('#8a5a3c', 5, 40, 34, 52, 30).line('#8a5a3c', 5, 46, 44, 60, 38),
  books: (p) => p.shape('#ffffff', 50, 26, 8, 16, 8, 78, 50, 88, 92, 78, 92, 16).line('#2f5a8a', 5, 50, 26, 50, 88).line(STEEL, 4, 17, 34, 41, 40).line(STEEL, 4, 17, 50, 41, 56).line(STEEL, 4, 59, 40, 83, 34).line(STEEL, 4, 59, 56, 83, 50),
  toys: (p) => p.dot(24, 24, 15, '#a86f43').dot(76, 24, 15, '#a86f43').dot(24, 24, 8, '#e0b48a').dot(76, 24, 8, '#e0b48a').dot(50, 54, 38, '#b98050', 36).dot(50, 66, 18, '#e8c49c', 14).dot(36, 46, 5, INK).dot(64, 46, 5, INK).dot(50, 60, 7, INK, 5),
  florist: (p) => {
    p.line(GREEN, 7, 50, 50, 50, 97).shape(GREEN, 50, 88, 80, 66, 72, 88);
    for (let k = 0; k < 6; k++) p.dot(50 + Math.cos(k * 1.047) * 21, 36 + Math.sin(k * 1.047) * 21, 14, k % 2 ? '#ffffff' : PINK);
    p.dot(50, 36, 12, CHEESE);
  },
  hardware: (p) => {
    p.c.save();
    p.c.translate(50, 50);
    p.c.rotate(0.7);
    p.box(-7, -20, 14, 66, '#a9744a', 5).box(-30, -42, 52, 24, STEEL, 4).shape(STEEL, 20, -42, 40, -30, 20, -20);
    p.c.restore();
  },
  bicycles: (p) => p.ring(22, 64, 19, '#ffffff', 6).ring(78, 64, 19, '#ffffff', 6).line('#ffffff', 6, 22, 64, 38, 34, 66, 34, 50, 64, 22, 64).line('#ffffff', 6, 50, 64, 38, 34).line('#ffffff', 6, 78, 64, 64, 22, 76, 20).line('#ffffff', 7, 30, 28, 45, 28),
  electronics: (p) => p.box(6, 18, 88, 58, INK, 6).box(12, 24, 76, 46, '#6fd0f0', 2).shape('#c9f0ff', 12, 24, 46, 24, 26, 70, 12, 70).box(42, 76, 16, 10, STEEL).box(28, 85, 44, 7, STEEL, 3),
  pharmacy: (p) => p.box(8, 8, 84, 84, '#ffffff', 16).box(38, 18, 24, 64, '#2f9e6e', 3).box(18, 38, 64, 24, '#2f9e6e', 3),
  optician: (p) => p.dot(25, 54, 20, '#bfe6f5').dot(75, 54, 20, '#bfe6f5').ring(25, 54, 20, INK, 8).ring(75, 54, 20, INK, 8).ring(50, 52, 8, INK, 7, PI, PI * 2).line(INK, 7, 7, 46, 3, 30).line(INK, 7, 93, 46, 97, 30),
  jeweller: (p) => p.ring(50, 66, 26, '#f0c24a', 8).shape('#bff0ff', 30, 14, 70, 14, 82, 28, 50, 52, 18, 28).shape('#ffffff', 40, 14, 60, 14, 50, 28).shape('#7fcfe8', 18, 28, 50, 28, 50, 52),
  pets: (p) => p.dot(50, 66, 24, CREAM, 21).dot(16, 48, 10, CREAM, 14).dot(37, 26, 11, CREAM, 15).dot(63, 26, 11, CREAM, 15).dot(84, 48, 10, CREAM, 14),
  newsagent: (p) => p.box(12, 12, 76, 78, '#ffffff', 4).box(20, 20, 60, 12, INK, 2).box(20, 40, 28, 24, STEEL, 2).line(INK, 4, 56, 43, 80, 43).line(INK, 4, 56, 52, 80, 52).line(INK, 4, 56, 61, 80, 61).line(INK, 4, 20, 73, 80, 73).line(INK, 4, 20, 82, 62, 82),
  antiques: (p) => p.box(24, 6, 52, 88, '#a86a3f', 8).dot(50, 32, 20, CREAM).line(INK, 4, 50, 32, 50, 18).line(INK, 4, 50, 32, 60, 36).box(34, 58, 32, 28, '#5b3a26', 3).line('#f0c24a', 4, 50, 58, 50, 72).dot(50, 75, 7, '#f0c24a'),
  music: (p) => p.line('#ffffff', 8, 34, 76, 34, 20, 80, 10, 80, 66).line('#ffffff', 12, 34, 24, 80, 14).dot(24, 77, 14, '#ffffff', 11).dot(70, 67, 14, '#ffffff', 11),
  sports: (p) => {
    p.dot(50, 50, 43, '#ffffff').shape(INK, 50, 32, 67, 45, 61, 65, 39, 65, 33, 45);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.2566 - PI / 2;
      p.line(INK, 5, 50 + Math.cos(a) * 18, 50 + Math.sin(a) * 18, 50 + Math.cos(a) * 34, 50 + Math.sin(a) * 34).dot(50 + Math.cos(a + 0.63) * 41, 50 + Math.sin(a + 0.63) * 41, 8, INK);
    }
  },
  furniture: (p) => p.box(16, 28, 68, 34, '#5f9e8f', 12).box(6, 44, 20, 32, '#4f8a7c', 9).box(74, 44, 20, 32, '#4f8a7c', 9).box(22, 54, 56, 20, '#7fbdae', 6).box(16, 76, 8, 12, BROWN).box(76, 76, 8, 12, BROWN),
  barber: (p) => p.ring(26, 78, 13, '#ffffff', 7).ring(74, 78, 13, '#ffffff', 7).line(STEEL, 9, 34, 67, 72, 8).line('#e4ebf1', 9, 66, 67, 28, 8).dot(50, 43, 4, INK),
  laundry: (p) => p.box(12, 6, 76, 88, '#ffffff', 8).dot(50, 58, 27, STEEL).dot(50, 58, 21, BLUE).cut(50, 58, 21, '#bfe6f5', 0.2, PI + 0.2).dot(26, 18, 5, TOMATO).dot(40, 18, 5, STEEL).box(58, 14, 22, 8, STEEL, 3),
  post: (p) => p.box(6, 22, 88, 58, '#ffffff', 6).line('#2f3c4f', 6, 9, 27, 50, 58, 91, 27).line('#2f3c4f', 4, 9, 76, 38, 50).line('#2f3c4f', 4, 91, 76, 62, 50),
  bank: (p) => {
    p.shape('#f0d27a', 50, 6, 95, 32, 5, 32).box(8, 34, 84, 7, '#f0d27a').box(6, 82, 88, 10, '#f0d27a', 2);
    for (const x of [16, 36, 55, 75]) p.box(x, 44, 10, 36, '#f0d27a');
  },
  hotel: (p) => p.box(6, 24, 9, 62, '#f0d27a', 3).box(6, 56, 88, 18, '#f0d27a', 5).box(85, 56, 9, 30, '#f0d27a', 3).box(18, 40, 24, 15, '#ffffff', 6).box(44, 42, 46, 14, CREAM, 6).dot(78, 18, 11, '#ffffff').dot(83, 15, 10, '#8c2f45'),
  gym: (p) => p.box(24, 45, 52, 10, STEEL).box(12, 22, 14, 56, '#b6e04a', 5).box(74, 22, 14, 56, '#b6e04a', 5).box(3, 34, 10, 32, '#b6e04a', 4).box(87, 34, 10, 32, '#b6e04a', 4),
  theatre: (p) => p.box(8, 38, 84, 52, '#ffffff', 5).shape(INK, 8, 14, 90, 14, 92, 34, 8, 34).shape('#ffffff', 20, 14, 36, 14, 28, 34, 12, 34).shape('#ffffff', 52, 14, 68, 14, 60, 34, 44, 34).shape('#b8284a', 40, 50, 66, 64, 40, 78),
  travel: (p) => {
    p.c.save();
    p.c.translate(50, 50);
    p.c.rotate(0.7);
    p.box(-7, -46, 14, 84, '#ffffff', 7).shape('#ffffff', 0, -18, 46, 12, 46, 20, 0, 8, -46, 20, -46, 12).shape('#ffffff', 0, 24, 19, 38, 19, 44, 0, 38, -19, 44, -19, 38);
    p.c.restore();
  },
  tailor: (p) => p.box(26, 10, 48, 11, '#c49a6c', 3).box(26, 79, 48, 11, '#c49a6c', 3).box(32, 21, 36, 58, '#e4574c').line('#f58a78', 4, 32, 32, 68, 40).line('#f58a78', 4, 32, 46, 68, 54).line('#f58a78', 4, 32, 60, 68, 68).line(STEEL, 5, 82, 14, 82, 74).ring(82, 14, 5, STEEL, 3),
  tobacco: (p) => p.shape('#7a4f35', 6, 66, 58, 66, 52, 82, 14, 82).box(54, 40, 9, 30, '#7a4f35', 4).box(50, 34, 40, 8, '#2a2433', 4).cut(32, 66, 26, '#a9744a', PI, PI * 2, 20).ring(76, 20, 8, CREAM, 4, 2, 5.4).ring(66, 10, 6, CREAM, 3, 0, 3),
  perfumery: (p) => p.box(24, 42, 52, 50, '#f3c6d6', 10).box(32, 60, 36, 24, '#ffffff', 4).box(41, 26, 18, 16, '#e8c25a', 2).box(36, 12, 28, 14, CREAM, 5).line(CREAM, 4, 72, 14, 90, 8).line(CREAM, 4, 72, 20, 92, 22),
  household: (p) => p.box(20, 40, 52, 46, '#ffffff', 10).box(16, 34, 60, 9, STEEL, 4).box(40, 24, 12, 10, INK, 4).ring(20, 60, 12, STEEL, 6, PI / 2, PI * 1.5).shape('#ffffff', 72, 52, 96, 40, 96, 48, 72, 68),
  agency: (p) => p.box(8, 32, 84, 54, '#c49a6c', 7).box(8, 54, 84, 5, '#7a4f35').box(43, 49, 14, 14, '#e8c25a', 3).box(34, 18, 6, 16, '#7a4f35').box(60, 18, 6, 16, '#7a4f35').box(34, 16, 32, 7, '#7a4f35', 3),
  shop: (p) => p.box(20, 36, 60, 54, CREAM, 6).ring(50, 36, 17, '#c49a6c', 6, PI, PI * 2).box(20, 36, 60, 8, '#c49a6c', 3),
  vacant: (p) => p.ring(30, 50, 17, '#e8c25a', 9).box(46, 45, 46, 10, '#e8c25a', 3).box(74, 52, 8, 16, '#e8c25a', 2).box(86, 52, 7, 12, '#e8c25a', 2),
};

/** Behind the window: people at tables, a counter, shelves, or a few large pieces. */
type Inside = 'tables' | 'counter' | 'shelves' | 'pieces';
const INSIDE: Partial<Record<TradeKey, Inside>> = {
  pizzeria: 'tables', trattoria: 'tables', noodles: 'tables', sushi: 'tables', burgers: 'tables', bar: 'tables', cafe: 'tables', tacos: 'tables',
  bakery: 'counter', gelateria: 'counter', kebab: 'counter', fish: 'counter', butcher: 'counter', post: 'counter', bank: 'counter', travel: 'counter', agency: 'counter', hotel: 'counter', theatre: 'counter',
  clothes: 'pieces', bicycles: 'pieces', furniture: 'pieces', music: 'pieces', barber: 'pieces', gym: 'pieces', antiques: 'pieces', laundry: 'pieces', jeweller: 'pieces', electronics: 'pieces', tailor: 'pieces', household: 'pieces',
};
const COATS = ['#e4574c', '#2f8f9d', '#f4b942', '#6a4c93', '#f2efe6', '#3d5a80'];
const FACES = ['#f0c8a4', '#c98f62', '#8a5a3c', '#5a3826'];

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

/** A room of 200 by 100 behind glass. */
function room(p: Pen, n: number, symbol: (x: number, y: number, s: number) => void): void {
  const { key, a, b } = TRADES[n]!;
  const rng = new Rng(n * 7919 + 13);
  const light = p.c.createLinearGradient(0, 0, 0, 100);
  light.addColorStop(0, '#ffe3a8');
  light.addColorStop(0.75, '#d99f62');
  light.addColorStop(1, '#7d5638');
  p.c.fillStyle = light;
  p.c.fillRect(0, 0, 200, 100);
  const somebody = (x: number, y: number): void => void p.box(x - 7, y, 14, 30, rng.pick(COATS), 6).dot(x, y - 5, 6.5, rng.pick(FACES)).cut(x, y - 6.5, 6.8, rng.pick(['#2a2433', '#6b4330', '#c9a05a', '#8d95a3']), PI, PI * 2);
  switch (INSIDE[key] ?? 'shelves') {
    case 'tables':
      p.box(0, 0, 200, 34, css(a)).box(0, 32, 200, 4, css(b));
      for (const x of [34, 100, 166]) p.line(INK, 1.5, x, 0, x, 14).cut(x, 20, 11, css(b), PI, PI * 2, 9).dot(x, 21, 5, '#fff3c0');
      for (const x of [34, 100, 166]) {
        somebody(x - 20, 52);
        if (rng.chance(0.7)) somebody(x + 20, 52);
        p.box(x - 18, 68, 36, 5, CREAM, 2).box(x - 2, 72, 4, 24, BROWN);
        symbol(x - 8, 52, 16);
      }
      break;
    case 'counter':
      p.box(0, 0, 200, 40, css(a)).box(18, 7, 70, 26, INK, 3).box(112, 7, 70, 26, INK, 3);
      for (let k = 0; k < 6; k++) p.line(CREAM, 2, 24 + (k % 2) * 94, 13 + (k >> 1) * 7, 24 + (k % 2) * 94 + 22 + rng.int(28), 13 + (k >> 1) * 7);
      somebody(62, 46);
      somebody(142, 46);
      p.box(6, 64, 188, 36, '#f4ead6', 3).box(6, 64, 188, 5, css(b));
      for (let k = 0; k < 6; k++) symbol(14 + k * 30, 72, 22);
      break;
    case 'pieces':
      p.box(0, 78, 200, 22, css(b)).box(0, 76, 200, 3, INK);
      for (const [x, s] of [[6, 58], [72, 62], [138, 58]] as const) symbol(x, 77 - s, s);
      break;
    case 'shelves':
      for (const y of [32, 64, 96]) p.box(0, y, 200, 4, BROWN);
      for (let row = 0; row < 3; row++) {
        for (let x = 4; x < 186; ) {
          // Now and then a pile of boxes between what the shop is known for.
          if (rng.chance(0.55)) {
            symbol(x, 7 + row * 32, 25);
            x += 28;
          } else {
            for (let k = 0; k < 3; k++) p.box(x + k * 8, 14 + row * 32 + rng.int(6), 7, 18, rng.pick(COATS), 1);
            x += 27;
          }
        }
      }
      break;
  }
}

/** The whole picture. `names` gives the texts on the signs of one kind of business. */
export function paintSigns(names: (key: TradeKey) => readonly string[], scale: number, own: readonly string[] = []): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET.w * scale;
  canvas.height = SHEET.h * scale;
  const c = canvas.getContext('2d')!;
  const p = new Pen(c);
  /** Draws into a cell with its own measure of `units` across, and never beyond its edge. */
  const cell = (at: { w: number; h: number; row: number; y: number }, n: number, units: number, draw: () => void): void => {
    const x = (n % at.row) * at.w;
    const y = at.y + Math.floor(n / at.row) * at.h;
    c.save();
    c.setTransform(scale, 0, 0, scale, x * scale, y * scale);
    c.beginPath();
    c.rect(0, 0, at.w, at.h);
    c.clip();
    c.scale(at.w / units, at.w / units);
    draw();
    c.restore();
  };
  c.lineCap = c.lineJoin = 'round';
  /** A long name gets smaller letters before they are pressed together. */
  const letter = (name: string): void => {
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 24;
    do c.font = `800 ${size}px system-ui, sans-serif`;
    while (c.measureText(name).width > NAME.w - 14 && --size > 18);
    c.fillText(name, NAME.w / 2, NAME.h / 2 + 1, NAME.w - 14);
  };
  TRADES.forEach(({ key }, n) => {
    cell(SYMBOL, n, 112, () => {
      c.translate(6, 6);
      SYMBOLS[key](p);
    });
    cell(WINDOW, n, 200, () =>
      room(p, n, (x, y, s) => {
        c.save();
        c.translate(x, y);
        c.scale(s / 100, s / 100);
        SYMBOLS[key](p);
        c.restore();
      }),
    );
    names(key).forEach((name, k) => cell(NAME, n * (PLAIN + 1) + k, NAME.w, () => letter(name)));
  });
  // After those of all kinds come the names that only one shop has.
  own.forEach((name, k) => cell(NAME, TRADES.length * (PLAIN + 1) + k, NAME.w, () => letter(name)));
  return canvas;
}

export function signTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  return map;
}
