# Android prototype

The web game in an app shell, to install by hand and to compare with the browser on the same phone. It is a trial: not for a store, and not to be merged.

The game is the web build, byte for byte. Everything about Android is in this folder, and `.github/workflows/android-prototype.yml` builds it for the branch `proto/android-shell` only.

| File | |
| --- | --- |
| `app/src/main/assets/shell.js` | Runs before the game and stands in for what a web view lacks: files, the offline copy, the back button |
| `MainActivity.java` | Full screen, the back button, the shortcuts for measuring |
| `ShellPlugin.java` | Loads `shell.js`, and writes a file where the player wants it |
| `sync.js` | Copies `dist` into the app |
| `check.js` | Plays with the package on an emulator |

## Install

1. Open the package on the phone and allow the app that opens it to install others.
2. The name is *Abyss prototype*. It has its own save: *Settings*, *Progress* brings one over from the browser.

**Every run of the workflow makes a new key.** Android only updates an app with one that has the same key, so a package from another run has to be installed anew: save the progress as a file, uninstall, install, bring the file in. Within one key an update keeps everything.

*Look for a new version* in the settings always says that there is none. New versions come as a package.

## Look at first

The emulator in the workflow has an old web view. A phone with web view 140 or later draws the game up to the upper edge, around the camera, and that has not been tried anywhere yet:

- Points, title and buttons stay clear of the camera, upright and sideways.
- Dragging near the left and right edge moves the hole, and does not count as the back gesture.
- Sound, vibration, and what happens after a call or with the screen off.

At the first start Android explains once how to leave full screen.

## Measure

Needs the frame times of pull request 19 in this branch.

1. Charge the phone to more than half, unplug it, switch battery saver off, set the same brightness for both, and let the phone cool down for ten minutes before each round.
2. **App:** press long on the icon and choose *Measure, medium*. The game plays by itself, always from the same place in the same city. Frame times are on already. Touch the screen now and then, or it goes dark.
3. After ten minutes press back, open *Settings*, *Frame time report*, and save the file.
4. **Chrome:** open the same version of the game with `?debug&auto&seed=7&mass=300&season=summer&fixed=medium` behind the address, in a private tab so that it cannot end a run you have there. Switch on *Settings*, *Frame times*, then load the page again. Go on as in step 3.
5. Do both again with *Measure, high* and `fixed=high`. Change the order the second time.

Close the app from the list of recent apps to get back to the normal game. The scene for measuring has a save of its own.

Both start the same. After a while they drift apart a little, because the length of a step follows the frame rate. Compare averages over minutes, not single moments. The line *Browser* in the report tells them apart: the app has `; wv` in it.

## Build

```sh
npm ci && npm run build
cd android
npm ci --ignore-scripts && npm run sync
gradle :app:assembleDebug
```

Needs Java 21, Gradle 9 and the Android SDK 37. The package is in `app/build/outputs/apk/debug`.

## What it uses

| | Licence | In the package |
| --- | --- | --- |
| [Capacitor](https://capacitorjs.com) 9, Android part | MIT | Yes |
| AndroidX libraries that Capacitor needs, and the parts of Kotlin, Guava and JSpecify that those need | Apache 2.0 | Yes |
| Android Gradle plugin, Gradle | Apache 2.0 | No |

The Capacitor command line tool is left out on purpose: it brings many packages, and `sync.js` does the one thing needed here. The licences are in the package as `assets/licences-shell.txt`.

The only permission is vibration. Without the one for the network the app cannot send or load anything.
