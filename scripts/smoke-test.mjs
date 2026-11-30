// Node smoke test: run WAV files through the Tilawa engine and print where it
// follows and which mistakes it confirms. Uses the bundled models, no network.
// Usage: node scripts/smoke-test.mjs [--lite] [--surah=N --from=A --to=B] <file.wav>...
// Needs `npm run assets` and `npm i --no-save onnxruntime-node` (desktop only).
import { mkdtemp, mkdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createTilawa, readWav } from "@tilawa/core/node";

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const tier = args.includes("--lite") ? "lite" : "full";
const wavs = args.filter((a) => !a.startsWith("--"));

// The SDK caches models as <cacheDir>/<id>@<version>/model.onnx; point that at ours.
const id = tier === "lite" ? "spliced-clean-lite" : "spliced-clean";
const cacheDir = await mkdtemp(path.join(tmpdir(), "tilawa-"));
await mkdir(path.join(cacheDir, `${id}@1-int8`));
await symlink(path.resolve(`public/tilawa/v1/models/${id}/1-int8/model.onnx`), path.join(cacheDir, `${id}@1-int8`, "model.onnx"));

const tilawa = await createTilawa({ tier, cacheDir });
const surah = Number(flag("surah"));
const session = surah
  ? tilawa.startMemorization({ surah, fromAyah: Number(flag("from") ?? 1), toAyah: Number(flag("to") ?? flag("from") ?? 1) })
  : tilawa.startFreeRecitation();

let last = "";
session.subscribe((e) => {
  if (e.type === "position" && e.state === "locked" && e.observed[0]) {
    const { surah, ayah, word } = e.observed[0].word;
    const at = `${surah}:${ayah}`;
    if (at !== last) console.log(`${(e.timeMs / 1000).toFixed(1)}s  at ${at} (word ${word})`);
    last = at;
  }
  if (e.type === "checker" && e.state === "confirmed") {
    const { surah, ayah, word } = e.location;
    console.log(`${(e.timeMs / 1000).toFixed(1)}s  MISTAKE ${e.errorClass} at ${surah}:${ayah} word ${word}`);
  }
});

for (const wav of wavs) {
  const { samples, sampleRate } = await readWav(wav);
  for (let i = 0; i < samples.length; i += 4800) session.pushAudio(samples.subarray(i, i + 4800), sampleRate);
}
await session.end();
console.log(`${tier} model · ${session.mistakes().length} confirmed mistake(s)`);
await tilawa.dispose();
