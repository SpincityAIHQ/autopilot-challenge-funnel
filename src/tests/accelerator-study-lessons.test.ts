import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import {
  LESSONS, STUDY_ROW_IDS, SUPPLEMENTAL_REPLAYS, WRITTEN_STUDY_LESSONS,
  isSupplementalReplay, listedLessons, tierAllows,
} from "../lib/academy";
import { lessonContent, slotMedia } from "../lib/academy-content.server";
import { connectedSlots } from "../lib/academy-media.server";
import type { RecordingSourceStore } from "../lib/academy-recording-sources.server";
import { loadLessonSource, loadStudySource, resolveStudyMeta, studySlotIds, writtenStudy } from "../lib/academy-study.server";
import { handleAcademyGet, tutorCourseLibrary } from "../lib/academy.server";

// Synthetic fixtures only. Real notes, rows and video identities live in private settings and the database.
const FIXTURE_VIDEO = "7".repeat(9);
const OTHER_VIDEO = "8".repeat(9);
const BODY = "Synthetic study body.";
const SOURCE = "Synthetic source attribution.";
const find = (id: string) => LESSONS.find((l) => l.id === id)!;
const rowMeta = find("accelerator-2026-10-29");
const writtenMeta = find("accelerator-2026-10-19");
const row = (date: string) => ({
  video_id: FIXTURE_VIDEO, source_date: date, title: "Synthetic", stage: "Synthetic", summary: "Synthetic",
  skill: "Synthetic", active: true, source_vtt: null, source_sha256: null, cue_count: 0,
  source_note: SOURCE, timing_basis: "source_landmarks",
  notes: [{ heading: "Worked example", text: BODY }, { heading: "Self-check", text: BODY }],
});
const store = (date = "2026-10-29"): RecordingSourceStore & { reads: string[] } => {
  const reads: string[] = [];
  return { reads, readRecordingSource: async (id, projection) => {
    reads.push(projection);
    return { data: id === FIXTURE_VIDEO ? row(date) : null, error: null };
  } };
};
const json = (over: Record<string, unknown> = {}) => JSON.stringify({
  date: "2026-10-19", title: writtenMeta.title, summary: "Synthetic public summary.", skill: "Synthetic skill",
  sourceNote: SOURCE, notes: [{ heading: "Worksheet", text: BODY }], ...over,
});
const touched = new Set<string>();
function setEnv(key: string, value: string) { touched.add(key); process.env[key] = value; }
afterEach(() => { for (const key of touched) delete process.env[key]; touched.clear(); });
const studyKey = (m: { envKey: string }) => `ACADEMY_STUDY_${m.envKey}`;
const mediaKey = (m: { envKey: string }) => `ACADEMY_VIMEO_${m.envKey}`;

describe("Accelerator written study lessons", () => {
  it("adds the distinct Accelerator-only session slots with the requested titles", () => {
    expect(WRITTEN_STUDY_LESSONS.map((l) => [l.id, l.title])).toEqual([
      ["accelerator-2026-09-24", "Test demand before building a campaign"],
      ["accelerator-2026-10-19", "Choose the right path for each audience"],
      ["accelerator-2026-11-19", "Give an AI employee a job you can inspect"],
      ["accelerator-2026-12-21", "Q4 Set Us Up. Now Let’s Dominate Q1."],
    ]);
    for (const l of WRITTEN_STUDY_LESSONS) {
      expect(LESSONS.filter((x) => x.id === l.id).length).toBe(1);
      expect(l.kind).toBe("session");
      expect(l.tier).toBe("accelerator");
      for (const tiers of [[], ["ga"], ["vip"], ["vault"], ["ga", "vip", "vault"]]) expect(tierAllows(tiers, l.tier)).toBe(false);
    }
    expect(SUPPLEMENTAL_REPLAYS.length).toBe(7);
    expect([...STUDY_ROW_IDS]).toEqual([...SUPPLEMENTAL_REPLAYS.slice(0, 3), SUPPLEMENTAL_REPLAYS[6]!].map((l) => l.id));
  });
  it("unset: nothing is listed, no row is read and the earlier catalogue is unchanged", async () => {
    const s = store();
    expect(await studySlotIds(LESSONS, s)).toEqual([]);
    expect(s.reads).toEqual([]);
    expect(listedLessons([])).toEqual(LESSONS.filter((l) => !isSupplementalReplay(l.id)));
    expect(await loadStudySource(rowMeta, s)).toBeNull();
    expect(await loadStudySource(writtenMeta, s)).toBeNull();
    expect(lessonContent(writtenMeta.id, null)?.written).toBeUndefined();
  });
  it("written slot: valid JSON lists the lesson with notes and no media, transcript or player", async () => {
    setEnv(studyKey(writtenMeta), json());
    const s = store();
    expect(await studySlotIds(LESSONS, s)).toEqual([writtenMeta.id]);
    expect(connectedSlots(LESSONS)).not.toContain(writtenMeta.id);
    const source = await loadLessonSource(writtenMeta, s);
    const lesson = lessonContent(writtenMeta.id, source)!;
    expect(source?.timing).toBe("source_landmarks");
    expect(lesson.written).toBe(true);
    expect(lesson.media).toBeNull();
    expect(lesson.transcript).toBeUndefined();
    expect(lesson.paragraphs).toEqual([{ heading: "Worksheet", text: BODY }]);
    expect(lesson.sourceNote).toBe(SOURCE);
  });
  it("written slot: rejects a wrong date, bad shapes, oversize text and the wrong slot kind", () => {
    const bad = [json({ date: "2026-10-20" }), json({ notes: [] }), json({ notes: [{ heading: "x" }] }),
      json({ sourceNote: "" }), json({ summary: "x".repeat(1601) }), json({ notes: Array(41).fill({ heading: "h", text: "t" }) }),
      "not json", "[]", `https://vimeo.com/${FIXTURE_VIDEO}`];
    for (const value of bad) {
      setEnv(studyKey(writtenMeta), value);
      expect(writtenStudy(writtenMeta)).toBeNull();
    }
    // A JSON value in a row slot is not a written lesson either.
    setEnv(studyKey(rowMeta), json({ date: "2026-10-29" }));
    expect(writtenStudy(rowMeta)).toBeNull();
  });
  it("row slot: reads notes by exact video and matching date, labelled as transcript landmarks", async () => {
    setEnv(studyKey(rowMeta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    const s = store();
    expect(await studySlotIds(LESSONS, s)).toEqual([rowMeta.id]);
    expect(s.reads).toEqual(["metadata"]); // listing never requests note bodies
    const source = await loadLessonSource(rowMeta, s);
    expect(source?.notes.length).toBe(2);
    expect(source?.sourceNote).toBe(SOURCE);
    expect(source?.timing).toBe("source_landmarks");
    expect(source?.cues).toBeNull();
    const lesson = lessonContent(rowMeta.id, source)!;
    expect(lesson.written).toBe(true);
    // The study URL is never media: no player, no connected flag.
    expect(slotMedia(rowMeta.id)).toBeNull();
    expect(lesson.media).toBeNull();
    expect(connectedSlots(LESSONS)).not.toContain(rowMeta.id);
    expect(JSON.stringify(lesson)).not.toContain(FIXTURE_VIDEO);
  });
  it("row slot: a row for another date or another video is never connected", async () => {
    setEnv(studyKey(rowMeta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    expect(await studySlotIds(LESSONS, store("2026-10-26"))).toEqual([]);
    expect(await loadStudySource(rowMeta, store("2026-10-26"))).toBeNull();
    setEnv(studyKey(rowMeta), `https://vimeo.com/${OTHER_VIDEO}`);
    expect(await studySlotIds(LESSONS, store())).toEqual([]);
    setEnv(studyKey(rowMeta), "http://example.com/not-vimeo");
    expect(await studySlotIds(LESSONS, store())).toEqual([]);
  });
  it("real media wins: the slot is a replay, not a written lesson, and is listed once", async () => {
    setEnv(studyKey(writtenMeta), json());
    setEnv(mediaKey(writtenMeta), `https://vimeo.com/${OTHER_VIDEO}`);
    const s = store();
    const study = await studySlotIds(LESSONS, s);
    const connected = connectedSlots(LESSONS);
    expect(study).not.toContain(writtenMeta.id);
    expect(connected).toContain(writtenMeta.id);
    expect(listedLessons([...connected, ...study]).filter((l) => l.id === writtenMeta.id).length).toBe(1);
    const lesson = lessonContent(writtenMeta.id, await loadLessonSource(writtenMeta, s))!;
    expect(lesson.written).toBeUndefined();
    expect(lesson.media?.provider).toBe("vimeo");
    expect(lesson.media?.url).not.toContain(FIXTURE_VIDEO);
  });
  it("public metadata carries only safe fields: no notes, source note, video id or URL", async () => {
    setEnv(studyKey(writtenMeta), json());
    setEnv(studyKey(rowMeta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    const study = await studySlotIds(LESSONS, store());
    const listed = listedLessons(study).map(resolveStudyMeta);
    const resolved = listed.find((l) => l.id === writtenMeta.id)!;
    expect(Object.keys(resolved).sort()).toEqual(["envKey", "id", "kind", "skill", "stage", "summary", "tier", "title"]);
    expect(resolved.title).toBe("Choose the right path for each audience");
    expect(resolved.summary).toBe("Synthetic public summary.");
    const out = JSON.stringify({ listed, study });
    for (const secret of [BODY, SOURCE, FIXTURE_VIDEO, "vimeo.com"]) expect(out).not.toContain(secret);
  });
  it("tutor context: Accelerator grants get notes and caveats; lower tiers and no grants get none", async () => {
    setEnv(studyKey(writtenMeta), json());
    setEnv(studyKey(rowMeta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    const s = store();
    const metas = [writtenMeta, rowMeta];
    const contents = new Map(await Promise.all(metas.map(async (m) =>
      [m.id, lessonContent(m.id, await loadLessonSource(m, s))!] as const)));
    const open = tutorCourseLibrary(metas, contents, ["accelerator"]);
    expect(open.map((l) => l.notes?.length)).toEqual([1, 2]);
    expect(open.map((l) => l.source)).toEqual([SOURCE, SOURCE]);
    expect(open[1]?.transcriptTiming).toBe("source_landmarks");
    for (const grants of [[], ["ga"], ["ga", "vip", "vault"]]) {
      const closed = JSON.stringify(tutorCourseLibrary(metas, contents, grants));
      expect(closed).not.toContain(BODY);
      expect(closed).not.toContain(SOURCE);
    }
  });
  it("anonymous lesson request is refused before any study material is read", async () => {
    setEnv(studyKey(writtenMeta), json());
    let failure: unknown = null;
    try {
      await handleAcademyGet(new Request(`https://example.invalid/api/academy/lesson?lessonId=${writtenMeta.id}`), "lesson");
    } catch (error) { failure = error; }
    expect((failure as { status?: number } | null)?.status).toBe(401);
    expect(String((failure as Error).message)).not.toContain(BODY);
  });
  it("December 28: a dated row slot with a neutral public summary, private notes and a pending recording", async () => {
    const meta = find("accelerator-2026-12-28");
    expect(meta.title).toBe("Audience Fit: One Message, Real Evidence");
    expect(meta.summary).toBe("Choose one buyer, adapt one lesson across channels, and use audience evidence to decide what to test next.");
    expect(meta.tier).toBe("accelerator");
    expect(await studySlotIds(LESSONS, store("2026-12-28"))).toEqual([]); // unlisted until its private key is set
    setEnv(studyKey(meta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    const s = store("2026-12-28");
    expect(await studySlotIds(LESSONS, s)).toEqual([meta.id]);
    expect(await studySlotIds(LESSONS, store("2026-12-21"))).toEqual([]); // another date's row never fills it
    const lesson = lessonContent(meta.id, await loadLessonSource(meta, s))!;
    expect(lesson.written).toBe(true);
    expect(lesson.recordingPending).toBe(true);
    expect(lesson.media).toBeNull();
    expect(lesson.transcriptTiming).toBe("source_landmarks");
    expect(lesson.paragraphs.length).toBe(2);
    expect(connectedSlots(LESSONS)).not.toContain(meta.id);
    const listed = JSON.stringify(listedLessons([meta.id]).map(resolveStudyMeta));
    expect(listed).not.toContain(BODY);
    expect(listed).not.toContain(FIXTURE_VIDEO);
    const contents = new Map([[meta.id, lesson] as const]);
    expect(tutorCourseLibrary([meta], contents, ["accelerator"])[0]?.notes?.length).toBe(2);
    for (const grants of [[], ["ga"], ["ga", "vip", "vault"]])
      expect(JSON.stringify(tutorCourseLibrary([meta], contents, grants))).not.toContain(BODY);
  });
  it("a written slot that gains a recording and a source row keeps its written notes and adds the row's", async () => {
    setEnv(studyKey(writtenMeta), json());
    setEnv(mediaKey(writtenMeta), `https://vimeo.com/${FIXTURE_VIDEO}`);
    const source = await loadLessonSource(writtenMeta, store());
    expect(source?.notes.map((n) => n.heading)).toEqual(["Worksheet", "Worked example", "Self-check"]);
    expect(source?.cues).toBeNull();
    expect(source?.sourceNote).toBe(`${SOURCE} ${SOURCE}`);
    const lesson = lessonContent(writtenMeta.id, source)!;
    expect(lesson.written).toBeUndefined();
    expect(lesson.media?.provider).toBe("vimeo");
    // Without a row the written notes still stand on their own.
    const alone = await loadLessonSource(writtenMeta, { readRecordingSource: async () => ({ data: null, error: null }) });
    expect(alone?.notes).toEqual([{ heading: "Worksheet", text: BODY }]);
  });
  it("keeps settings and identities out of the repository and browser code", () => {
    const env = readFileSync(".env", "utf8");
    expect(env).not.toContain("ACADEMY_STUDY_");
    for (const line of readFileSync(".env.example", "utf8").split("\n").filter((l) => l.startsWith("ACADEMY_STUDY_")))
      expect(line.endsWith("=")).toBe(true);
    for (const file of ["src/routes/accelerator.tsx", "src/routes/learn.tsx", "src/components/AcademyClassroom.tsx", "src/lib/academy.ts", "src/lib/academy-client.ts"]) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toContain("ACADEMY_STUDY_");
      expect(text).not.toContain("academy-study.server");
    }
    const page = readFileSync("src/routes/accelerator.tsx", "utf8");
    expect(page).toContain("Class notes and exercises");
    expect(page).toContain("Open lesson");
  });
});
