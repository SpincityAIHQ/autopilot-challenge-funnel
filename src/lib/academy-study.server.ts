import { STUDY_ROW_IDS, WRITTEN_STUDY_LESSONS, type LessonMeta } from "./academy";
import { configuredVimeo } from "./academy-media.server";
import {
  loadRecordingLessonSource,
  loadRecordingLessonSourceByVideo,
  recordingSourceMatches,
  type RecordingLessonSource,
  type RecordingSourceStore,
} from "./academy-recording-sources.server";
import { parseVimeoUrl } from "./vimeo";

/**
 * Private written study material for Accelerator dates without a student-playable
 * recording. Settings are ACADEMY_STUDY_<KEY>, server-only, in one of two forms:
 * - row slots: an HTTPS Vimeo URL naming the private recording-source row whose
 *   notes are read. It is a lookup key only and is never given to a player.
 * - written slots: a JSON object holding the approved notes themselves.
 * Real media stays in ACADEMY_VIMEO_<KEY> and always wins.
 */
export type StudyLessonSource = RecordingLessonSource & { study: true };
const rowIds = new Set<string>(STUDY_ROW_IDS);
const writtenIds = new Set(WRITTEN_STUDY_LESSONS.map((l) => l.id));
const LIMITS = { title: 240, summary: 1600, skill: 400, sourceNote: 16_000, heading: 240, text: 16_000, notes: 40 };

export function isStudySlot(id: string) {
  return rowIds.has(id) || writtenIds.has(id);
}
/** The slot's own calendar date, taken from its ID and never from the setting. */
function slotDate(id: string) {
  return /^accelerator-(\d{4}-\d{2}-\d{2})$/.exec(id)?.[1] ?? null;
}
function setting(meta: LessonMeta) {
  return process.env[`ACADEMY_STUDY_${meta.envKey}`];
}
function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

export type WrittenStudy = {
  title: string;
  summary: string;
  skill: string;
  sourceNote: string;
  notes: { heading: string; text: string }[];
};
/** Validated JSON setting for a written slot, or null. Never throws or logs the value. */
export function writtenStudy(meta: LessonMeta): WrittenStudy | null {
  if (meta.tier !== "accelerator" || !writtenIds.has(meta.id)) return null;
  const raw = setting(meta);
  if (!raw || raw.length > 400_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const value = parsed as Record<string, unknown>;
  if (value["date"] !== slotDate(meta.id)) return null;
  const { title, summary, skill, sourceNote, notes } = value;
  if (!text(title, LIMITS.title) || !text(summary, LIMITS.summary) || !text(skill, LIMITS.skill) ||
    !text(sourceNote, LIMITS.sourceNote) || !Array.isArray(notes) || !notes.length ||
    notes.length > LIMITS.notes) return null;
  const approved: WrittenStudy["notes"] = [];
  for (const note of notes) {
    if (!note || typeof note !== "object" || Array.isArray(note)) return null;
    const item = note as Record<string, unknown>;
    const heading = item["heading"];
    const body = item["text"];
    if (!text(heading, LIMITS.heading) || !text(body, LIMITS.text)) return null;
    approved.push({ heading, text: body });
  }
  return { title, summary, skill, sourceNote, notes: approved };
}
/** Row slots: the study setting is only a row key. Returns the video ID, never a URL. */
function studyRowVideo(meta: LessonMeta) {
  if (meta.tier !== "accelerator" || !rowIds.has(meta.id)) return null;
  return parseVimeoUrl(setting(meta))?.id ?? null;
}

/**
 * Slots to list as written lessons: configured, valid and without real media.
 * Signed-out safe: a row slot is confirmed with a metadata-only read.
 */
export async function studySlotIds(lessons: LessonMeta[], store: RecordingSourceStore): Promise<string[]> {
  const found = await Promise.all(lessons.map(async (meta) => {
    if (!isStudySlot(meta.id) || configuredVimeo(meta.envKey)) return null;
    if (writtenStudy(meta)) return meta.id;
    const video = studyRowVideo(meta);
    const date = slotDate(meta.id);
    return video && date && await recordingSourceMatches(meta, video, date, store) ? meta.id : null;
  }));
  return found.filter((id): id is string => id !== null);
}

/** Public catalogue: only title, stage, summary and skill; never notes or the source note. */
export function resolveStudyMeta(meta: LessonMeta): LessonMeta {
  const written = configuredVimeo(meta.envKey) ? null : writtenStudy(meta);
  // The title and date stay the catalogue's own; a setting cannot rename a class.
  return written ? { ...meta, summary: written.summary, skill: written.skill } : meta;
}

/** Private notes for a study slot. The caller must have authorized the lesson first. */
export async function loadStudySource(meta: LessonMeta, store: RecordingSourceStore): Promise<StudyLessonSource | null> {
  const date = slotDate(meta.id);
  if (!date || !isStudySlot(meta.id)) return null;
  const written = writtenStudy(meta);
  if (written) return {
    study: true,
    metadata: { title: meta.title, stage: meta.stage, summary: written.summary, skill: written.skill },
    sourceDate: date,
    sourceNote: written.sourceNote,
    timing: "source_landmarks",
    cues: null,
    notes: written.notes,
  };
  const video = studyRowVideo(meta);
  if (!video) return null;
  const row = await loadRecordingLessonSourceByVideo(meta, video, date, store);
  // No player is attached to these notes, so any clock in them is a transcript
  // landmark and must never be presented as a position in a recording.
  return row ? { ...row, study: true, timing: "source_landmarks", cues: null } : null;
}

/**
 * Notes for any lesson: the real recording's own source first, then study material.
 * A written slot that later gains a recording and a source row keeps its approved
 * written notes; the row's notes are added after them, never in place of them.
 */
export async function loadLessonSource(meta: LessonMeta, store: RecordingSourceStore): Promise<RecordingLessonSource | StudyLessonSource | null> {
  const row = await loadRecordingLessonSource(meta, store);
  if (!row) return loadStudySource(meta, store);
  const written = writtenStudy(meta);
  if (!written) return row;
  const seen = new Set(written.notes.map((n) => n.heading));
  const notes = [...written.notes, ...row.notes.filter((n) => !seen.has(n.heading))].slice(0, LIMITS.notes);
  const joined = `${row.sourceNote} ${written.sourceNote}`;
  return { ...row, notes, sourceNote: joined.length <= LIMITS.sourceNote ? joined : row.sourceNote };
}
