# Android prototype

The web game in an app shell, to install by hand and to compare with the browser on the same phone. It is a trial: not for a store, and not to be merged.

The game is the web build of this branch, byte for byte. The branch also has the developer tools, the frame time report and the first draws that are done ahead of time, from pull requests that are still open. Everything about Android is in this folder, and `.github/workflows/android-prototype.yml` builds it for the branch `proto/android-shell` only.

| File | |
| --- | --- |
| `app/src/main/assets/shell.js` | Runs before the game and stands in for what a web view lacks: files, the offline copy, the back button |
| `MainActivity.java` | Full screen, the back button, the shortcuts for measuring |
| `ShellPlugin.java` | Loads `shell.js`, and writes a file where the player wants it |
| `FrameWatch.java` | What the app knows for the frame time report: web view, refresh rate, heat, and its own work on each picture |
| `sync.js` | Copies `dist` into the app |
| `check.js` | Plays with the package on an emulator |
| `rate.js` | Compares how many pictures per second Android allows, on an emulator with a screen of 120 |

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

## Developer tools

They are on from the start. *Dev* at the left edge opens them, and *Fold* or the back button puts them away. With them every number of the game can be changed, which costs some speed, so the scene for measuring leaves them out.

## Measure

Both sides must have the same build. The run has it for the browser as well, as `the-same-game-for-the-browser`: put it on any host with https. The first line of both reports, *Version*, has to be the same.

Before each round: battery above half, no charger, battery saver off, the same brightness, and five minutes of rest for the phone.

1. **App:** press long on the icon, *Measure, medium*. Touch the screen once, then let it play by itself for three minutes. Pause, *Settings*, *Frame time report*, *Share*.
2. **Chrome:** in a private tab open the same game with `?debug&auto&meter&seed=7&mass=300&season=summer&fixed=medium` behind the address, and do the same.
3. **App, as usual:** switch on *Settings*, *Frame times*, play for three minutes yourself, and share the report. It shows the level that *Automatic* chooses, and what saving and vibration cost.

Close the app from the list of recent apps to get from the scene back to the normal game. The scene has a save of its own.

What to look at:

- *Uneven* is the stutter: how many pictures were clearly longer or shorter than the one before.
- *Lengths* shows whether both had the same speed. Two different refresh rates are not a fair comparison.
- The size of the picture differs a little, because Chrome keeps its bars.
- *Refresh rate*, *Pictures through the app* and the heat are only in the report of the app.
- *Version* tells whether the developer tools were open. The scene is always the normal game.

*Measure, 60 per second* is for later: if the first report shows many uneven pictures at 120, it tells whether a calmer pace looks better.

## Build

```sh
npm ci && npm run build
cd android
npm ci --ignore-scripts && npm run sync
gradle :app:assembleRelease
```

Needs Java 21, Gradle 9 and the Android SDK 37. The package is in `app/build/outputs/apk/release`. It is signed with the debug key of the machine.

## What it uses

| | Licence | In the package |
| --- | --- | --- |
| [Capacitor](https://capacitorjs.com) 9, Android part | MIT | Yes |
| AndroidX libraries that Capacitor needs, and the parts of Kotlin, Guava and JSpecify that those need | Apache 2.0 | Yes |
| Android Gradle plugin, Gradle | Apache 2.0 | No |

The Capacitor command line tool is left out on purpose: it brings many packages, and `sync.js` does the one thing needed here. The licences are in the package as `assets/licences-shell.txt`.

The only permission is vibration. Without the one for the network the app cannot send or load anything.
