// Runs the Tilawa 1.0 engine off the UI thread. Everything is loaded from files
// bundled in the app under /tilawa/v1/ (scripts/fetch-assets.sh), never the network.
import {
  MODEL_REGISTRY,
  withBase,
  type CheckerEvent,
  type EngineEvent,
  type ModelStorage,
  type PositionEvent,
  type ReferenceAsset,
  type TierName,
  type Tilawa,
  type TilawaSession,
} from "@tilawa/core";
import { createTilawa, loadWebModel } from "@tilawa/core/web";
import { env as ortEnv } from "onnxruntime-web/all";
import type { CorrectionAction, CorrectionIssue, CorrectionState, MistakeKind } from "./correction";

/** follow = tracking only; live = flag mistakes as they happen; review = collect them for the end. */
export type ReciteMode = "follow" | "live" | "review";
export type Passage = { surah: number; ayah: number; ayahEnd: number };

export type WorkerIn =
  | { type: "init" }
  | { type: "audio"; samples: Float32Array; sampleRate: number }
  | { type: "stop" }
  | { type: "reset" }
  | { type: "set_mode"; mode: ReciteMode }
  | { type: "set_expected"; passage: Passage | null }
  | { type: "correction_action"; action: CorrectionAction };

export type WorkerOut =
  | { type: "loading"; message: string; percent?: number }
  | { type: "ready"; tier: TierName }
  | { type: "error"; message: string }
  | { type: "verse_match"; surah: number; ayah: number; confidence: number }
  | { type: "word_progress"; surah: number; ayah: number; matched_indices: number[]; total_words: number }
  /** Live mode: the correction state moved (flagged, retrying, corrected, idle). */
  | { type: "correction"; state: CorrectionState }
  /** Any mode except follow: a possible mistake was confirmed (live flags included). */
  | { type: "issue"; issue: CorrectionIssue }
  /** The last ayah of a surah was recited; recognition carries on to whatever comes next. */
  | { type: "surah_complete"; surah: number }
  | { type: "stopped" };

const BASE = "/tilawa/v1/";

let tilawa: Tilawa | null = null;
let tier: TierName = "full";
/** Words per ayah, from the reference: wordCounts[surah - 1][ayah - 1]. */
let wordCounts: number[][] = [];

let mode: ReciteMode = "follow";
let passage: Passage | null = null;
/** The take: one engine session, replaced when a memorized surah is finished. */
let session: TilawaSession | null = null;

/**
 * Where the reciter is, and the words heard so far in that ayah (0-based).
 * `announced` once enough of it was heard to be sure (see onPosition).
 */
let pos: { surah: number; ayah: number; heard: Set<number>; announced: boolean } | null = null;
let completed = new Set<number>();

/** Live correction. While a flag waits on the reciter, the take's audio is held back. */
let correction: CorrectionState = idleState();
let retry: TilawaSession | null = null;
let retryMistake = false;

const post = (msg: WorkerOut) => self.postMessage(msg);

function idleState(outcome: CorrectionState["outcome"] = null): CorrectionState {
  return { phase: "idle", issue: null, attempt: 0, outcome };
}

/** The models are in the app already; caching a second copy would only cost storage. */
const noStorage: ModelStorage = {
  get: async () => null,
  put: async () => {},
  delete: async () => {},
  keys: async () => [],
};

/**
 * `full` unless the device is short on memory, or is an iPhone/iPad, where Tilawa
 * defaults to `lite` (WebKit's memory limits).
 */
function pickTier(): TierName {
  const nav = self.navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory < 4) return "lite";
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return ios ? "lite" : "full";
}

async function init(): Promise<void> {
  if (tilawa) return post({ type: "ready", tier });
  post({ type: "loading", message: "Loading Quran reference" });
  const reference = (await (await fetch(`${BASE}reference/ref-v2.json`)).json()) as ReferenceAsset & {
    ayahs: { s: number; a: number; w: string[] }[];
  };
  for (const a of reference.ayahs) (wordCounts[a.s - 1] ??= [])[a.a - 1] = a.w.length;

  tier = pickTier();
  post({ type: "loading", message: "Loading model" });
  const model = await loadWebModel({
    tier,
    registry: withBase(MODEL_REGISTRY, BASE),
    storage: noStorage,
    providers: ["wasm"],
    threads: 1,
    // scripts/fetch-assets.sh copies the runtime of the installed onnxruntime-web.
    wasmPaths: `${BASE}runtime/ort/${ortEnv.versions.web}/`,
    onProgress: (loaded, total) => {
      if (total) post({ type: "loading", message: "Loading model", percent: Math.round((loaded / total) * 100) });
    },
  });
  post({ type: "loading", message: "Starting engine" });
  tilawa = await createTilawa({ reference, model });
  post({ type: "ready", tier });
}

// ---------------------------------------------------------------------------
// Takes
// ---------------------------------------------------------------------------

/** A declared passage (correction modes from a surah page) or free recitation. */
function startTake(from: Passage | null): void {
  session?.dispose();
  const s =
    mode !== "follow" && from
      ? tilawa!.startMemorization({ surah: from.surah, fromAyah: from.ayah, toAyah: from.ayahEnd })
      : tilawa!.startFreeRecitation();
  s.subscribe((e) => onTakeEvent(s, e));
  session = s;
}

function onTakeEvent(s: TilawaSession, e: EngineEvent): void {
  if (s !== session) return; // a finished take still draining
  if (e.type === "position") onPosition(e);
  else if (e.type === "checker") onChecker(e);
}

function onPosition(e: PositionEvent): void {
  const top = e.observed[0];
  if (e.state !== "locked" || !top) return;
  const { surah, ayah, word } = top.word;
  if (!pos || pos.surah !== surah || pos.ayah !== ayah) pos = { surah, ayah, heard: new Set(), announced: false };
  // Every word of this ayah up to the current one, from where the evidence starts.
  const start = top.span.start.surah === surah && top.span.start.ayah === ayah ? top.span.start.word : 1;
  const before = pos.heard.size;
  for (let w = start; w <= word; w++) pos.heard.add(w - 1);
  const total = wordCounts[surah - 1]?.[ayah - 1] ?? word;
  // A brief lock can be words shared with the next ayah (112:3 ends "wa lam
  // yulad", 112:4 starts "wa lam yakun"), so an ayah counts as reached from its
  // third word (or its last, if shorter).
  if (!pos.announced) {
    if (pos.heard.size < Math.min(3, total)) return;
    pos.announced = true;
    post({ type: "verse_match", surah, ayah, confidence: top.confidence });
    post({ type: "word_progress", surah, ayah, matched_indices: [...pos.heard].sort((a, b) => a - b), total_words: total });
  } else if (pos.heard.size !== before) {
    post({ type: "word_progress", surah, ayah, matched_indices: [...pos.heard].sort((a, b) => a - b), total_words: total });
  }
  if (ayah === wordCounts[surah - 1]?.length && word === total && !completed.has(surah)) void finishSurah(surah);
}

function toIssue(e: CheckerEvent): CorrectionIssue {
  const { surah, ayah, word } = e.location;
  const kind = e.errorClass as MistakeKind;
  // A skipped passage covers the rest of the ayah from where it starts.
  const words = kind === "skipped_passage" ? (wordCounts[surah - 1]?.[ayah - 1] ?? word) - word + 1 : 1;
  return { surah, ayah, word: word - 1, words, kind };
}

function onChecker(e: CheckerEvent): void {
  if (mode === "follow" || e.state !== "confirmed") return;
  const issue = toIssue(e);
  post({ type: "issue", issue });
  if (mode === "live" && correction.phase === "idle" && session?.state === "active") {
    setCorrection({ phase: "error", issue, attempt: 1, outcome: null });
  }
}

/**
 * The last word of a surah was heard. A memorization take is bounded by its
 * passage, so end it (deciding any open mistakes) and carry on in free
 * recitation; a free take simply keeps following.
 */
async function finishSurah(surah: number): Promise<void> {
  completed.add(surah);
  const s = session;
  let mistakes: CorrectionIssue[] = [];
  if (s?.mode === "memorization") {
    session = null; // detach first: startTake disposes the current session
    startTake(null);
    mistakes = await endTake(s);
  }
  pos = null;
  post({ type: "surah_complete", surah });
  // The mic is still on, so a mistake decided now can still be retried. (After
  // surah_complete, which closes any open sheet.)
  if (mode === "live" && correction.phase === "idle" && mistakes[0]) {
    setCorrection({ phase: "error", issue: mistakes[0], attempt: 1, outcome: null });
  }
}

/**
 * End a take that is no longer `session` (its late events are ignored), and pass
 * on every mistake it confirmed. The UI de-duplicates the ones already sent; the
 * rest were decided at the end and go to the review, with nothing left to retry.
 */
async function endTake(s: TilawaSession): Promise<CorrectionIssue[]> {
  await s.end();
  const mistakes = mode === "follow" ? [] : s.mistakes().map(toIssue);
  for (const issue of mistakes) post({ type: "issue", issue });
  s.dispose();
  return mistakes;
}

/** Audio for a session; one that has just ended rejects, which is expected. */
function push(s: TilawaSession | null, samples: Float32Array, sampleRate: number): void {
  s?.pushAudio(samples, sampleRate).catch((err: unknown) => {
    if (!(err instanceof Error && err.name === "SessionEndedError")) {
      post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  });
}

// ---------------------------------------------------------------------------
// Live correction: retry the flagged ayah in a session of its own
// ---------------------------------------------------------------------------

function setCorrection(next: CorrectionState): void {
  correction = next;
  post({ type: "correction", state: next });
}

function startRetry(): void {
  const issue = correction.issue!;
  retry?.dispose();
  retryMistake = false;
  const r = tilawa!.startMemorization({ surah: issue.surah, fromAyah: issue.ayah, toAyah: issue.ayah });
  r.subscribe((e) => {
    if (r !== retry) return;
    if (e.type === "checker" && e.state === "confirmed") retryMistake = true;
    if (e.type !== "position" || e.state !== "locked" || !e.observed[0]) return;
    const w = e.observed[0].word;
    if (w.surah !== issue.surah || w.ayah !== issue.ayah) return;
    // Clean through the end of the ayah: corrected.
    if (w.word === wordCounts[w.surah - 1][w.ayah - 1] && !retryMistake) {
      setCorrection({ ...correction, phase: "corrected" });
      stopRetry();
    }
  });
  retry = r;
  setCorrection({ ...correction, phase: "retrying", attempt: correction.attempt + 1 });
}

function stopRetry(): void {
  retry?.dispose();
  retry = null;
}

function act(action: CorrectionAction): void {
  if (correction.phase === "idle") return;
  switch (action) {
    case "retry":
      return startRetry();
    case "stop_retry":
      stopRetry();
      return setCorrection({ ...correction, phase: "error" });
    case "dismiss":
      stopRetry();
      return setCorrection({ ...idleState("dismissed"), issue: correction.issue });
    case "review_later":
      stopRetry();
      return setCorrection({ ...idleState("deferred"), issue: correction.issue });
    case "continue":
    case "close": {
      stopRetry();
      const outcome = correction.phase === "corrected" ? "corrected" : "deferred";
      return setCorrection({ ...idleState(outcome), issue: correction.issue });
    }
  }
}

// ---------------------------------------------------------------------------

async function handle(msg: WorkerIn): Promise<void> {
  switch (msg.type) {
    case "init":
      return init();
    case "set_mode":
      mode = msg.mode;
      return;
    case "set_expected":
      passage = msg.passage;
      return;
    case "reset":
      // A new recitation: nothing carried over. The take starts with its first
      // audio, once the mode and passage that follow this message are set.
      stopRetry();
      correction = idleState();
      session?.dispose();
      session = null;
      pos = null;
      completed = new Set();
      return;
    case "audio":
      if (!session && tilawa) startTake(passage);
      if (correction.phase === "retrying") push(retry, msg.samples, msg.sampleRate);
      else if (correction.phase === "idle") push(session, msg.samples, msg.sampleRate);
      // error / corrected: the reciter is answering the sheet; hold the take.
      return;
    case "correction_action":
      return act(msg.action);
    case "stop": {
      stopRetry();
      if (correction.phase !== "idle") setCorrection({ ...idleState("deferred"), issue: correction.issue });
      const s = session;
      session = null;
      if (s) await endTake(s);
      pos = null;
      post({ type: "stopped" });
      return;
    }
  }
}

// Messages run one at a time, in order.
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<WorkerIn>) => {
  queue = queue
    .then(() => handle(e.data))
    .catch((err) => post({ type: "error", message: err instanceof Error ? err.message : String(err) }));
};
