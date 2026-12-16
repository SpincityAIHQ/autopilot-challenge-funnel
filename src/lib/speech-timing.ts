import type { TranscriptCue } from "./academy";

/**
 * Speech timing for a recording's caption track. Everything here works on the
 * caption file's own cue boundaries: nothing is smoothed, merged, rounded or
 * interpolated. Captions are machine captions: not speaker identification and
 * not verified verbatim speech. Client-safe and free of lesson content.
 */

/** Longest position a player may report (12 hours), matching playback saves. */
export const MAX_PLAYER_SECONDS = 43200;
/** A pause this soon after a phrase still counts as "just after it was said". */
export const JUST_AFTER_SECONDS = 2;
/** Phrases may continue into the next cue only when speech is continuous. */
const PHRASE_JOIN_SECONDS = 2;

/** Index of the last cue starting at or before `seconds`, or -1. Cues are ordered by start. */
export function lastStartedIndex(cues: readonly TranscriptCue[], seconds: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (cue && cue.start <= seconds) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * The cue being spoken at `seconds` (start inclusive, end exclusive), or -1 in
 * a gap, before the first cue, after the last one, or with no known position.
 * When captions overlap, the most recently started one wins.
 */
export function activeCueIndex(
  cues: readonly TranscriptCue[] | null | undefined,
  seconds: number | null | undefined,
): number {
  if (!cues?.length || seconds === null || seconds === undefined || !Number.isFinite(seconds))
    return -1;
  const last = lastStartedIndex(cues, seconds);
  for (let i = last; i >= 0 && i > last - 8; i--) {
    const cue = cues[i];
    if (cue && seconds < cue.end) return i;
  }
  return -1;
}

/** Lower-cased letters and digits of one written word; "" for pure punctuation. */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}
export function cueWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/**
 * Where a selected word lands: its own caption-file timestamp when the track
 * genuinely carries one, otherwise the exact start of the cue that contains it.
 */
export function wordSeekTime(cue: TranscriptCue, word: number): number {
  const at = cue.words?.[word];
  return typeof at === "number" && Number.isFinite(at) ? at : cue.start;
}

export type PhraseSearch = {
  /** Cue indexes containing part of a match, in order. */
  cues: number[];
  /** cue index → word index → where that occurrence starts in the recording. */
  marks: Map<number, Map<number, number>>;
  /** Number of separate occurrences, repeats included. */
  count: number;
};

/**
 * Find every occurrence of a word or phrase. Short words ("AI") match as whole
 * words; the word still being typed matches as a prefix once it has three
 * letters. A phrase may run from one cue into the next only when the speech is
 * continuous. Returns null when the query has no searchable word.
 */
export function findPhrase(
  cues: readonly TranscriptCue[],
  query: string,
): PhraseSearch | null {
  const terms = cueWords(query).map(normalizeWord).filter(Boolean);
  if (!terms.length) return null;
  const stream: { cue: number; word: number; norm: string }[] = [];
  cues.forEach((cue, index) => {
    cueWords(cue.text).forEach((word, at) => {
      const norm = normalizeWord(word);
      if (norm) stream.push({ cue: index, word: at, norm });
    });
  });
  const lastTerm = terms.length - 1;
  const marks = new Map<number, Map<number, number>>();
  let count = 0;
  for (let p = 0; p + terms.length <= stream.length; p++) {
    let matched = true;
    for (let k = 0; k < terms.length; k++) {
      const token = stream[p + k];
      const term = terms[k];
      const before = k > 0 ? stream[p + k - 1] : undefined;
      if (!token || term === undefined) {
        matched = false;
        break;
      }
      const same =
        token.norm === term ||
        (k === lastTerm && term.length >= 3 && token.norm.startsWith(term));
      if (!same) {
        matched = false;
        break;
      }
      if (before && before.cue !== token.cue) {
        const from = cues[before.cue];
        const to = cues[token.cue];
        if (
          !from ||
          !to ||
          token.cue !== before.cue + 1 ||
          to.start - from.end > PHRASE_JOIN_SECONDS
        ) {
          matched = false;
          break;
        }
      }
    }
    if (!matched) continue;
    const first = stream[p];
    const firstCue = first ? cues[first.cue] : undefined;
    if (!first || !firstCue) continue;
    const at = wordSeekTime(firstCue, first.word);
    count += 1;
    for (let k = 0; k < terms.length; k++) {
      const token = stream[p + k];
      if (!token) continue;
      let words = marks.get(token.cue);
      if (!words) {
        words = new Map();
        marks.set(token.cue, words);
      }
      // An earlier, overlapping occurrence keeps its own start.
      if (!words.has(token.word)) words.set(token.word, at);
    }
  }
  return { cues: [...marks.keys()].sort((a, b) => a - b), marks, count };
}

export type PlayerMoment = { position: number; mediaVersion: string };

/** What the client may send with a tutor question: a bounded position and the recording version only. */
export function playerMoment(
  seconds: number | null | undefined,
  mediaVersion: string | null | undefined,
): PlayerMoment | undefined {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0)
    return undefined;
  if (!mediaVersion || mediaVersion.length > 64) return undefined;
  return {
    position: Math.round(Math.min(seconds, MAX_PLAYER_SECONDS) * 1000) / 1000,
    mediaVersion,
  };
}

/**
 * Server-side check of a reported player position against the lesson's actual
 * recording. A missing recording, another recording's version or a position
 * beyond its length is ignored: the tutor then falls back to saved progress.
 */
export function verifiedPosition(
  moment: PlayerMoment | null | undefined,
  media: { version: string; duration: number } | null | undefined,
): number | null {
  if (!moment || !media) return null;
  if (moment.mediaVersion !== media.version) return null;
  const at = moment.position;
  if (!Number.isFinite(at) || at < 0 || at > MAX_PLAYER_SECONDS) return null;
  if (media.duration > 0 && at > media.duration + 1) return null;
  return at;
}

export type MomentState =
  | "speaking"
  | "just_after"
  | "gap"
  | "before_start"
  | "after_end"
  | "no_captions";
export type SpokenMoment = {
  state: MomentState;
  note: string;
  /** The phrase on screen right now, only while it is being spoken. */
  current: string | null;
  /** The phrase that finished a moment ago, when paused just after it. */
  justSaid: string | null;
  before: string[];
  after: string[];
};
const NOTES: Record<MomentState, string> = {
  speaking:
    "The student's player is on `current` right now. `before` and `after` are the phrases around it, in order.",
  just_after:
    "The player is sitting just after `justSaid` was spoken. Treat `justSaid` as what was just said.",
  gap: "No captioned speech at this moment of the recording. Say so plainly. `before` and `after` are the nearest captioned phrases, not this moment.",
  before_start:
    "The player is before the first captioned phrase. Say that nothing has been captioned yet at this point; `after` is what comes first.",
  after_end:
    "The player is past the last captioned phrase. Say the captions have ended here; `before` holds the closing phrases.",
  no_captions:
    "No captions are aligned to this recording, so the words at this moment are unknown. Say so plainly and do not guess what was said.",
};
const clip = (cue: TranscriptCue | undefined) => (cue ? [cue.text.slice(0, 600)] : []);
function texts(cues: readonly TranscriptCue[], from: number, to: number): string[] {
  const out: string[] = [];
  for (let i = Math.max(0, from); i <= Math.min(cues.length - 1, to); i++) out.push(...clip(cues[i]));
  return out;
}

/**
 * The words at a verified player position, for the tutor. Carries text only:
 * no time codes, no speaker names, nothing that is not in the supplied cues.
 */
export function spokenMoment(
  cues: readonly TranscriptCue[] | null | undefined,
  position: number,
): SpokenMoment {
  const make = (
    state: MomentState,
    parts: Partial<Pick<SpokenMoment, "current" | "justSaid" | "before" | "after">> = {},
  ): SpokenMoment => ({
    state,
    note: NOTES[state],
    current: null,
    justSaid: null,
    before: [],
    after: [],
    ...parts,
  });
  if (!cues?.length) return make("no_captions");
  const active = activeCueIndex(cues, position);
  if (active >= 0)
    return make("speaking", {
      current: clip(cues[active])[0] ?? null,
      before: texts(cues, active - 3, active - 1),
      after: texts(cues, active + 1, active + 3),
    });
  const prior = lastStartedIndex(cues, position);
  if (prior < 0) return make("before_start", { after: texts(cues, 0, 2) });
  const ended = cues[prior];
  const after = texts(cues, prior + 1, prior + 3);
  if (ended && position - ended.end <= JUST_AFTER_SECONDS)
    return make("just_after", {
      justSaid: clip(ended)[0] ?? null,
      before: texts(cues, prior - 3, prior - 1),
      after,
    });
  if (prior === cues.length - 1) return make("after_end", { before: texts(cues, prior - 2, prior) });
  return make("gap", { before: texts(cues, prior - 2, prior), after });
}
