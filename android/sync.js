/* global console */
/** Copies the finished web build into the app: `npm run build` in the folder above comes first. */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const game = join(here, '..');
const main = join(here, 'app/src/main');
const dist = join(game, 'dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error('No build in dist. Run `npm run build` in the folder above.');

const files = join(main, 'assets/public');
rmSync(files, { recursive: true, force: true });
cpSync(dist, files, { recursive: true });

const pictures = join(main, 'res/drawable-nodpi');
mkdirSync(pictures, { recursive: true });
cpSync(join(game, 'public/icon-maskable-512.png'), join(pictures, 'icon_maskable.png'));

// The licences of the shell ask to go along. Those of the game are in public/licences.txt.
const mit = readFileSync(join(here, 'node_modules/@capacitor/android/LICENSE'), 'utf8').trim();
const apache = readFileSync(join(game, 'node_modules/typescript/LICENSE.txt'), 'utf8').trim();
if (!mit.includes('MIT') || !apache.startsWith('Apache License')) throw new Error('These are not the licences that belong here.');
writeFileSync(join(main, 'assets/licences-shell.txt'), `Capacitor, https://capacitorjs.com\n\n${mit}\n\n\nAndroidX, Kotlin and the other libraries of the Android build, https://developer.android.com/jetpack/androidx\n\n${apache}\n`);
console.log('The web build is in the app.');
