// Correction types shared by the worker, the UI and saved progress. Tilawa 1.0
// reports mistakes but leaves the retry/dismiss flow to the app, so the state
// machine the live sheet follows is ours (see worker.ts).

/** Mistake classes from the Tilawa 1.0 engine. */
export type MistakeKind = "wrong_word" | "omitted_word" | "added_word" | "skipped_passage";
/** Issue kinds the 0.x engine raised; kept so earlier saved sessions still display. */
export type LegacyIssueKind =
  | "possible_omission"
  | "possible_substitution"
  | "possible_vowel"
  | "possible_repetition"
  | "possible_skipped_ayah"
  | "unclear_ayah";
export type IssueKind = MistakeKind | LegacyIssueKind;

export interface CorrectionIssue {
  surah: number;
  ayah: number;
  /** 0-based word index within the ayah, as the reader renders it. */
  word: number;
  /** Words the issue covers, starting at `word`. Default 1. */
  words?: number;
  kind: IssueKind;
}

export type CorrectionAction = "retry" | "stop_retry" | "dismiss" | "review_later" | "continue" | "close";

export interface CorrectionState {
  /** error: waiting on the reciter; retrying: listening to a retry of the ayah; corrected: the retry was clean. */
  phase: "idle" | "error" | "retrying" | "corrected";
  issue: CorrectionIssue | null;
  attempt: number;
  outcome: "dismissed" | "deferred" | "corrected" | null;
}
