# Third-party notices

- **Tilawa** (`@tilawa/core`, `public/audio-processor.js`) — MIT, © yazinsai.
  https://github.com/yazinsai/tilawa
- **Tilawa models** `spliced-clean@1-int8` and `spliced-clean-lite@1-int8` — CC BY 4.0,
  "Tilawa (tilawa.dev)". Trained on tlog (Tarteel, CC-BY) and Quranic Universal Ayahs
  (QUD Technologies, CC-BY); distilled from muaalem (`obadx/muaalem-model-v3_2`, MIT) with
  the quran-transcript phoneme inventory (MIT); architecture and export from k2-fsa icefall
  (Apache-2.0). Downloaded at build time by `scripts/fetch-assets.sh` from the `models-v1`
  release. See https://github.com/yazinsai/tilawa/blob/main/docs/model-card.md and
  https://github.com/yazinsai/tilawa/blob/main/NOTICE.md
- **Tilawa Quran reference** `ref-v2` (`@tilawa/core/assets/ref-v2.json`) — Hafs Uthmani text
  from Tanzil, phonemized with quran-transcript 0.6.4 (MIT).
- **Quran text and translation** (`public/data/quran_en.json`) — from the `quran-json`
  npm package (Tanzil Uthmani text, Saheeh International translation).
- **ONNX Runtime Web** — MIT, © Microsoft.
- **Amiri font** — SIL Open Font License 1.1.
- **Uthmanic Hafs and IndoPak word text** (`public/data/script_hafs.json`, `script_indopak.json`) —
  from the Quran.com API (`text_qpc_hafs`, `text_indopak`), built by `scripts/fetch-scripts.mjs`.
- **KFGQPC Uthmanic Script HAFS font** (`public/fonts/UthmanicHafs1Ver18.woff2`) — King Fahd
  Glorious Quran Printing Complex, free to use and redistribute unmodified.
- **IndoPak Nastaleeq font** (`public/fonts/indopak-nastaleeq-v4.2.1.woff2`) — as distributed by
  Quran.com (quran/quran.com-frontend-next).
