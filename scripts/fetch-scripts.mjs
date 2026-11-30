// Builds the alternative Quran scripts (QPC Hafs, IndoPak) as word lists aligned
// to the Tilawa reference, so word highlighting works the same in every script.
// Usage: node scripts/fetch-scripts.mjs   (needs npm run assets first)
import { readFile, writeFile, mkdir } from "node:fs/promises";

const API = "https://api.quran.com/api/v4/verses/by_chapter";
const FIELDS = { hafs: "text_qpc_hafs", indopak: "text_indopak" };

const LETTER = /[ء-يٮ-ۓ]/;
/** "a b" → ["a", "b"] when both halves hold letters (not a stray space before a waqf mark). */
const splitPair = (w) => {
  const parts = w.trim().split(/\s+/);
  return parts.length === 2 && parts.every((p) => LETTER.test(p)) ? parts : [w];
};

const reference = JSON.parse(await readFile("public/tilawa/v1/reference/ref-v2.json", "utf8"));
/** Each ayah's word count in the reference: counts[surah - 1][ayah - 1]. */
const counts = [];
for (const a of reference.ayahs) (counts[a.s - 1] ??= [])[a.a - 1] = a.w.length;
const out = { hafs: [], indopak: [] };
const mismatches = [];

for (let surah = 1; surah <= 114; surah++) {
  const url = `${API}/${surah}?words=true&word_fields=${Object.values(FIELDS).join(",")}&per_page=300`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const { verses } = await res.json();
  const ayahCounts = counts[surah - 1];
  if (verses.length !== ayahCounts.length) throw new Error(`surah ${surah}: ${verses.length} ayahs vs ${ayahCounts.length}`);
  for (const key of Object.keys(FIELDS)) out[key].push([]);
  verses.forEach((v, i) => {
    const words = v.words.filter((w) => w.char_type_name === "word");
    const expected = ayahCounts[i];
    for (const [key, field] of Object.entries(FIELDS)) {
      let list = words.map((w) => w[field]);
      // Quran.com keeps a few pairs as one word (بَعۡدَ مَا, إِلۡ يَاسِينَ); the reference splits them.
      if (list.length !== expected) list = list.flatMap(splitPair);
      if (list.length !== expected) mismatches.push(`${key} ${v.verse_key}: ${list.length} vs ${expected}`);
      out[key][surah - 1].push(list);
    }
  });
  process.stdout.write(`\r${surah}/114`);
}
console.log();

await mkdir("public/data", { recursive: true });
for (const key of Object.keys(FIELDS)) {
  await writeFile(`public/data/script_${key}.json`, JSON.stringify(out[key]));
}
console.log(mismatches.length ? `Word-count mismatches:\n${mismatches.join("\n")}` : "All ayahs align with the reference");
