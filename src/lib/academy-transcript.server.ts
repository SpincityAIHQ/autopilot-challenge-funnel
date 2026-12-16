import { LESSONS, type TranscriptCue } from "./academy";
import { MAX_TRANSCRIPT_CHARACTERS, parseSpeechCues, parseTranscript } from "./transcript";
import { createHash } from "node:crypto";
import { configuredVimeo } from "./academy-media.server";
import { loadRecordingTranscriptSource, type RecordingSourceStore } from "./academy-recording-sources.server";
/**
 * Transcript source per slot, in order:
 * 0. A private academy_transcripts row, tied to this recording version.
 *    If no row exists, a verified private recording source for the slot's actual
 *    Vimeo video can provide its full transcript and source-clock provenance.
 * 1. ACADEMY_TRANSCRIPT_<KEY>: an HTTPS .vtt/.srt link.
 * 2. Vimeo captions through the Vimeo API when VIMEO_ACCESS_TOKEN is set and the
 *    slot is a Vimeo video (auto-generated or uploaded captions both count).
 * 3. ACADEMY_TRANSCRIPT_PATH_<KEY> or transcripts/<slot-id>.vtt in the private media bucket.
 * 4. A transcript bundled with the server build under src/lib/transcripts/<slot-id>.vtt.
 * Results are cached ten minutes. Nothing here reaches the client bundle.
 */
const cache = new Map<string, { cues: TranscriptCue[] | null; speech: TranscriptCue[] | null; at: number }>();
const TTL = 600000;
function completeText(text: string): string | null {
  return text.length <= MAX_TRANSCRIPT_CHARACTERS ? text : null;
}
type PrivateTranscriptRow = {
  source_vtt: string;
  source_sha256: string;
  media_version: string;
  active: boolean;
};
export type TranscriptStore = RecordingSourceStore & {
  readPrivateTranscript?: (id: string) => PromiseLike<{ data: unknown; error: unknown }>;
  storage: {
    from: (bucket: string) => {
      download: (path: string) => Promise<{ data: Blob | null; error: unknown }>;
    };
  };
};
// Vite transforms this literal glob call into server-bundled loaders. Raw
// Node/Bun test imports have no glob runtime; keep those imports usable.
let bundled: Record<string, () => Promise<string>> = {};
try {
  bundled = import.meta.glob<string>("./transcripts/*.vtt", {
    query: "?raw",
    import: "default",
  });
} catch {
  bundled = {};
}
export function bundledTranscriptIds() {
  return Object.keys(bundled).map((k) => k.replace(/^.*\//, "").replace(/\.vtt$/, ""));
}
export function transcriptConfigured(id: string, envKey: string) {
  return Boolean(
    process.env[`ACADEMY_TRANSCRIPT_${envKey}`] ||
    process.env[`ACADEMY_TRANSCRIPT_PATH_${envKey}`] ||
    bundledTranscriptIds().includes(id),
  );
}
async function fetchText(url: URL): Promise<string | null> {
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  return r.ok ? completeText(await r.text()) : null;
}
/** Vimeo text tracks: prefer an active English captions track, then any active track. */
async function vimeoCaptions(envKey: string): Promise<string | null> {
  const token = process.env.VIMEO_ACCESS_TOKEN;
  const ref = configuredVimeo(envKey);
  if (!token || !ref) return null;
  const r = await fetch(`https://api.vimeo.com/videos/${ref.id}/texttracks`, {
    headers: {
      Authorization: `bearer ${token}`,
      Accept: "application/vnd.vimeo.*+json;version=3.4",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) return null;
  const json = (await r.json()) as {
    data?: { active?: boolean; language?: string; type?: string; link?: string }[];
  };
  const tracks = (json.data ?? []).filter((t) => t.link && t.active !== false);
  const pick =
    tracks.find(
      (t) => (t.language ?? "").toLowerCase().startsWith("en") && t.type === "captions",
    ) ??
    tracks.find((t) => (t.language ?? "").toLowerCase().startsWith("en")) ??
    tracks[0];
  if (!pick?.link) return null;
  try {
    return await fetchText(new URL(pick.link));
  } catch {
    return null;
  }
}
function recordingVersion(envKey: string) {
  const vimeo = configuredVimeo(envKey);
  return process.env[`ACADEMY_MEDIA_VERSION_${envKey}`] || (vimeo ? `vimeo:${vimeo.id}` : "1");
}
/** A private row is authoritative: inactive, mismatched or damaged text is never served. */
async function privateTranscript(id: string, version: string, db: TranscriptStore) {
  if (!db.readPrivateTranscript) return { found: false, text: null };
  const result = await db.readPrivateTranscript(id);
  if (result.error || !result.data) return { found: false, text: null };
  const row = result.data as PrivateTranscriptRow;
  if (!row.active || row.media_version !== version || typeof row.source_vtt !== "string")
    return { found: true, text: null };
  const valid = completeText(row.source_vtt) !== null &&
    createHash("sha256").update(row.source_vtt).digest("hex") === row.source_sha256;
  return { found: true, text: valid ? row.source_vtt : null };
}
/** Only IDs with a successfully loaded, non-empty transcript are advertised. */
export async function availableTranscriptIds(
  lessons: { id: string; envKey: string }[],
  db: TranscriptStore,
) {
  const results = await Promise.all(lessons.map(async (lesson) => (
    await loadTranscript(lesson.id, lesson.envKey, db)
  )?.length ? lesson.id : null));
  return results.filter((id): id is string => id !== null);
}
export async function loadTranscript(
  id: string,
  envKey: string,
  db: TranscriptStore,
): Promise<TranscriptCue[] | null> {
  return (await loadTranscriptWithSource(id, envKey, db)).cues;
}
export type LoadedTranscript = {
  cues: TranscriptCue[] | null;
  /**
   * The same caption track with its raw cue boundaries, for playback only.
   * Null whenever the clock is not the recording's own.
   */
  speech: TranscriptCue[] | null;
  timing: "media" | "source_landmarks";
  sourceNote: string | null;
};
/** Raw boundaries of an already validated caption text; never a partial track. */
function speechCues(text: string | null, cues: TranscriptCue[] | null): TranscriptCue[] | null {
  if (!text || !cues?.length) return null;
  try {
    const speech = parseSpeechCues(text);
    return speech.length ? speech : null;
  } catch {
    return null;
  }
}
/** Preserve source-clock provenance without changing the compatibility loader. */
export async function loadTranscriptWithSource(
  id: string,
  envKey: string,
  db: TranscriptStore,
): Promise<LoadedTranscript> {
  const version = recordingVersion(envKey);
  const key = `${id}:${version}:${configuredVimeo(envKey)?.id ?? ""}`;
  const result = (cues: TranscriptCue[] | null, speech: TranscriptCue[] | null = null): LoadedTranscript =>
    ({ cues, speech: cues ? speech : null, timing: "media", sourceNote: null });
  let text: string | null = null;
  try {
    // Recheck the authoritative row before reading any fallback or cache.
    // Revoking or replacing a row must never expose another source instead.
    const privateSource = await privateTranscript(id, version, db);
    if (privateSource.found) {
      let cues: TranscriptCue[] | null = null;
      try { cues = privateSource.text ? parseTranscript(privateSource.text) : null; } catch { /* Reject unsupported source. */ }
      if (!cues?.length) cues = null;
      return result(cues, speechCues(privateSource.text, cues));
    }
    const meta = LESSONS.find((lesson) => lesson.id === id && lesson.envKey === envKey);
    const recordingSource = meta ? await loadRecordingTranscriptSource(meta, db) : null;
    if (recordingSource) return {
      cues: recordingSource.cues,
      speech: recordingSource.timing === "media" ? recordingSource.speech ?? null : null,
      timing: recordingSource.timing,
      sourceNote: recordingSource.sourceNote,
    };
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return result(hit.cues, hit.speech);
    const url = process.env[`ACADEMY_TRANSCRIPT_${envKey}`];
    if (url) text = await fetchText(new URL(url));
    if (!text) text = await vimeoCaptions(envKey);
    if (!text) {
      const path = process.env[`ACADEMY_TRANSCRIPT_PATH_${envKey}`] || `transcripts/${id}.vtt`;
      const file = await db.storage
        .from(process.env.ACADEMY_MEDIA_BUCKET || "academy-media")
        .download(path)
        .catch(() => ({ data: null, error: true }));
      if (!file.error && file.data) text = completeText(await file.data.text());
    }
    if (!text) {
      const loader = bundled[`./transcripts/${id}.vtt`];
      if (loader) text = completeText(await loader());
    }
  } catch {
    text = null;
  }
  let cues: TranscriptCue[] | null = null;
  try { cues = text ? parseTranscript(text) : null; } catch { /* Reject unsupported source. */ }
  if (cues && !cues.length) cues = null;
  const speech = speechCues(text, cues);
  cache.set(key, { cues, speech, at: Date.now() });
  return result(cues, speech);
}


