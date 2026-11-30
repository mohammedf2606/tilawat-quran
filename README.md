# Tilawat

An offline Quran app for Android and iOS. Read all 114 surahs in Arabic, with an English
translation, and tap the mic to recite — the on-device [Tilawa](https://github.com/yazinsai/tilawa)
model works out which surah and ayah you're on and highlights each word as you say it.
No network is needed at any point; the text, translation and model all ship inside the APK.

## Recite modes

Tap the mode pill above the mic to choose:

- **Follow along**: finds your place and highlights each word as you recite.
- **Live correction**: pauses at a possible mistake (a wrong, missed or added word, or
  a skipped passage) so you can retry the ayah, dismiss it, or save it for later.
- **Review after**: a memorisation test. The text is covered while you recite
  from memory, showing only the surah and the last ayah you've reached. When you
  stop, the text is revealed along with a list of possible mistakes.

Both correction modes use the Tilawa 1.0 engine's mistake checker. Tilawa reports it
catching about 88–91% of memorisation mistakes in its tests, with false warnings
still possible, so treat each one as a prompt rather than a verdict. It doesn't judge
pronunciation or tajweed (harakat, makharij, madd). When you start from a surah page,
the engine is held to that surah from the ayah on screen. From the home screen, it
follows free recitation wherever you go.

When you finish a surah's last ayah, in any mode, Tilawat marks the surah complete and
stops tracking it. The mic stays on, so you can go straight on to another surah, such
as the next one, starting from the basmala. A basmala on its own isn't taken as
Al-Fatihah until its second ayah follows.

## Progress

Every recitation is saved as a session in the phone's native storage, so progress
survives restarts. The surah list shows how many ayat of each surah you've recited and
when. Each surah page shows a progress summary, your recent sessions, and a marker on
each ayah from the last time you recited it: green for no mistakes found, orange for a
possible mistake, and blue for recited in Follow along. Reopening a surah takes you
back to where you were. Pressing the mic or changing mode clears the live highlighting;
saved progress stays.

## Install on your phone (with automatic updates)

Every push to `main` builds a signed APK and publishes it as the latest GitHub
Release. [Obtainium](https://github.com/ImranR98/Obtainium) watches that release
and updates the app for you.

1. Install Obtainium from its GitHub releases or F-Droid.
2. Because this repo is private, create a fine-grained GitHub token with read-only
   **Contents** access to `tilawat-quran`. In Obtainium, go to Settings → GitHub and
   paste it in.
3. In Obtainium, add the app `https://github.com/mohammedf2606/tilawat-quran` and install it.
4. On Android 12 and later, turn on background updates in Obtainium so new builds
   install without a prompt. Otherwise you get a notification and tap to update.

Every build is signed with the same key (repo secrets `ANDROID_KEYSTORE_B64` and
`ANDROID_KEYSTORE_PASSWORD`), so each APK installs over the previous one. Keep
the key safe: if it's lost, the app must be uninstalled before a build signed with
a new key can be installed.

## iOS

On a Mac with Xcode and your Apple ID added in Xcode → Settings → Accounts:

```bash
TEAM_ID=<your team ID> scripts/build-ios.sh                                     # build/ios/Tilawat.ipa
TEAM_ID=<your team ID> EXPORT_METHOD=app-store-connect scripts/build-ios.sh   # for TestFlight (paid account)
```

The default `debugging` export installs on iPhones registered to your team. Connect
the phone to the Mac once, with Developer Mode on, so Xcode registers it. CI also
builds an unsigned `.ipa` (the `tilawat-ios-unsigned` artifact) for sideloading tools.

## How it's built

| Layer | Tech |
| --- | --- |
| UI, reader, recitation tracking | TypeScript + Vite (`src/`) |
| Recognition | `@tilawa/core` 1.0 (release candidate) with the `spliced-clean@1` model, on `onnxruntime-web` (WASM) in a Web Worker. The `full` model (68 MB) runs by default; iPhones/iPads and devices under 4 GB of memory use `lite` (25 MB) |
| Android shell | Capacitor 8, Kotlin `MainActivity` (`android/`) |
| Quran text | Tilawa's Quran reference `ref-v2` (Arabic words, aligned to the model) + `public/data/quran_en.json` (Saheeh International translation) |

## Develop

```bash
npm install
npm run assets     # both models (checksummed), the reference and the ONNX runtime into public/tilawa/v1/
npm run dev        # browser preview at http://localhost:5173
```

To build an APK locally you need JDK 21 and the Android SDK:

```bash
npm run android:sync
cd android && ./gradlew assembleDebug
```

`scripts/smoke-test.mjs` runs the engine against WAV files in Node
(`npm i --no-save onnxruntime-node` first), for example
`node scripts/smoke-test.mjs --surah=112 --from=1 --to=4 take.wav` (add `--lite` for the small model).

## Licences

App code is MIT. The Tilawa recognition models are **CC BY 4.0**, which allows
commercial use with credit. The app shows the credit on its home screen; see
[NOTICE.md](NOTICE.md) for the full notices.
