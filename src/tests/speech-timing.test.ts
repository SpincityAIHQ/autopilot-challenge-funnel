import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseSpeechCues, parseTranscript } from "../lib/transcript";
import {
  activeCueIndex,
  findPhrase,
  playerMoment,
  spokenMoment,
  verifiedPosition,
  wordSeekTime,
} from "../lib/speech-timing";
import { clearLessonFocus, createPlayhead, focusMoment, setLessonFocus } from "../lib/playhead";
import { createSeekQueue } from "../lib/vimeo";
import { loadTranscriptWithSource } from "../lib/academy-transcript.server";
import { handleAcademyGet, handleAcademyPost } from "../lib/academy.server";

// Synthetic captions only. No class content belongs in this file.
const VTT = [
  "WEBVTT",
  "",
  "00:00:01.250 --> 00:00:02.750",
  "Use AI for the plan.",
  "",
  "00:00:02.750 --> 00:00:03.400",
  "Then test",
  "",
  "00:00:03.400 --> 00:00:05.125",
  "the plan again.",
  "",
  "00:00:20.000 --> 00:00:22.500",
  "Use AI for the plan.",
  "",
  "00:00:30.000 --> 00:00:33.000",
  "<00:00:30.000>Timed <00:00:31.375>words <00:00:32.050>here",
  "",
].join("\n");
const cues = parseSpeechCues(VTT);
const stamp = (seconds: number) => {
  const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = (seconds % 60).toFixed(3).padStart(6, "0");
  return `${h}:${m}:${s}`;
};
const long = (count: number) =>
  "WEBVTT\n\n" +
  Array.from({ length: count }, (_, i) =>
    `${stamp(i * 2)} --> ${stamp(i * 2 + 1.5)}\n${i === count - 1 ? "Finalmarker closes it." : `Row ${i} sample.`}\n`,
  ).join("\n");

describe("Raw caption boundaries", () => {
  it("keeps every cue's own start and end, where the retrieval parser merges fragments", () => {
    expect(cues.map((c) => [c.start, c.end])).toEqual([
      [1.25, 2.75], [2.75, 3.4], [3.4, 5.125], [20, 22.5], [30, 33],
    ]);
    expect(cues[1]?.text).toBe("Then test");
    // The retrieval parser is unchanged and still joins short fragments.
    expect(parseTranscript(VTT).length).toBeLessThan(cues.length);
  });
  it("keeps genuine inline word times and never invents them", () => {
    expect(cues[4]?.words).toEqual([30, 31.375, 32.05]);
    expect(cues[0]?.words).toBeUndefined();
    expect(wordSeekTime(cues[4]!, 1)).toBe(31.375);
    // No inline times: a selected word lands on the exact start of its cue.
    expect(wordSeekTime(cues[0]!, 3)).toBe(1.25);
  });
  it("drops inline times that fall outside their cue instead of repairing them", () => {
    const odd = parseSpeechCues("WEBVTT\n\n00:00:05.000 --> 00:00:06.000\n<00:00:09.000>Late <00:00:05.500>word\n");
    expect(odd[0]?.text).toBe("Late word");
    expect(odd[0]?.words).toBeUndefined();
  });
});

describe("Current phrase", () => {
  it("follows fractional positions with start inclusive and end exclusive", () => {
    expect(activeCueIndex(cues, 1.249)).toBe(-1);
    expect(activeCueIndex(cues, 1.25)).toBe(0);
    expect(activeCueIndex(cues, 2.749)).toBe(0);
    expect(activeCueIndex(cues, 2.75)).toBe(1);
    expect(activeCueIndex(cues, 3.4)).toBe(2);
  });
  it("highlights nothing in a gap, after the end or with no known position", () => {
    expect(activeCueIndex(cues, 10)).toBe(-1);
    expect(activeCueIndex(cues, 33)).toBe(-1);
    expect(activeCueIndex(cues, 400)).toBe(-1);
    expect(activeCueIndex(cues, null)).toBe(-1);
    expect(activeCueIndex([], 2)).toBe(-1);
  });
  it("stays exact across a transcript of several thousand rows", () => {
    const many = parseSpeechCues(long(6200));
    expect(many.length).toBe(6200);
    expect(activeCueIndex(many, 6199 * 2 + 0.4)).toBe(6199);
    expect(activeCueIndex(many, 4000 * 2 + 1.5)).toBe(-1);
    const hit = findPhrase(many, "finalmarker");
    expect(hit?.cues).toEqual([6199]);
    expect(findPhrase(many, "row 5000 sample")?.count).toBe(1);
  });
});

describe("Phrase search", () => {
  it("finds each repeat separately and sends each to its own occurrence", () => {
    const hit = findPhrase(cues, "use ai for the plan")!;
    expect(hit.count).toBe(2);
    expect(hit.cues).toEqual([0, 3]);
    expect(hit.marks.get(0)?.get(0)).toBe(1.25);
    expect(hit.marks.get(3)?.get(4)).toBe(20);
  });
  it("matches short words as whole words, not as fragments of longer ones", () => {
    const short = parseSpeechCues("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nAI said aim again, AI.\n");
    const hit = findPhrase(short, "AI")!;
    expect(hit.count).toBe(2);
    expect([...hit.marks.get(0)!.keys()]).toEqual([0, 4]);
  });
  it("joins a phrase across continuous cues but not across a silence", () => {
    const joined = findPhrase(cues, "test the plan")!;
    expect(joined.count).toBe(1);
    expect(joined.cues).toEqual([1, 2]);
    // Both halves jump to where the phrase starts.
    expect(joined.marks.get(2)?.get(0)).toBe(2.75);
    expect(findPhrase(cues, "again use ai")?.count).toBe(0);
  });
  it("uses a word's own time when the caption file supplies one", () => {
    expect(findPhrase(cues, "words here")?.marks.get(4)?.get(1)).toBe(31.375);
  });
  it("returns nothing searchable for punctuation or an empty query", () => {
    expect(findPhrase(cues, "  ")).toBeNull();
    expect(findPhrase(cues, "?!")).toBeNull();
    expect(findPhrase(cues, "zebra")?.count).toBe(0);
  });
});

describe("Player position", () => {
  it("queues a fractional jump made before the player answers, ahead of the resume point", () => {
    const queue = createSeekQueue();
    expect(queue.request(31.375, true, false)).toBeNull();
    expect(queue.settle(90)).toEqual({ jump: { at: 31.375, play: true }, resume: null });
    // A later readiness signal neither repeats the jump nor resumes again.
    expect(queue.settle(90)).toEqual({ jump: null, resume: null });
    expect(queue.request(2.75, false, true)).toEqual({ at: 2.75, play: false });
  });
  it("resumes once when nothing was queued and ignores an invalid jump", () => {
    const queue = createSeekQueue();
    expect(queue.request(Number.NaN, true, false)).toBeNull();
    expect(queue.settle(42.5)).toEqual({ jump: null, resume: 42.5 });
    expect(queue.settle(42.5).resume).toBeNull();
  });
  it("reports paused and seeked positions and forgets them when the recording changes", () => {
    const playhead = createPlayhead();
    let calls = 0;
    const stop = playhead.subscribe(() => { calls += 1; });
    playhead.set(12.5, false);
    playhead.set(12.5, false);
    playhead.set(12.5, true);
    expect(playhead.get()).toEqual({ seconds: 12.5, paused: true });
    expect(calls).toBe(2);
    playhead.reset();
    expect(playhead.get().seconds).toBeNull();
    stop();
    playhead.set(3);
    expect(calls).toBe(3);
  });
  it("offers the floating guide only the open lesson's moment", () => {
    const playhead = createPlayhead();
    setLessonFocus({ lessonId: "synthetic-a", mediaVersion: "v1", playhead });
    expect(focusMoment("synthetic-a")).toBeUndefined();
    playhead.set(31.3754);
    expect(focusMoment("synthetic-a")).toEqual({ position: 31.375, mediaVersion: "v1" });
    expect(focusMoment("synthetic-b")).toBeUndefined();
    clearLessonFocus("synthetic-b");
    expect(focusMoment("synthetic-a")).toBeDefined();
    clearLessonFocus("synthetic-a");
    expect(focusMoment("synthetic-a")).toBeUndefined();
  });
  it("sends only a bounded position and the recording version", () => {
    expect(playerMoment(999999, "v1")).toEqual({ position: 43200, mediaVersion: "v1" });
    expect(Object.keys(playerMoment(5, "v1")!)).toEqual(["position", "mediaVersion"]);
    expect(playerMoment(null, "v1")).toBeUndefined();
    expect(playerMoment(-1, "v1")).toBeUndefined();
    expect(playerMoment(5, null)).toBeUndefined();
  });
});

describe("Tutor moment", () => {
  const media = { version: "v2", duration: 120 };
  it("accepts a position only for the lesson's actual recording", () => {
    expect(verifiedPosition({ position: 31.375, mediaVersion: "v2" }, media)).toBe(31.375);
    expect(verifiedPosition({ position: 31.375, mediaVersion: "v1" }, media)).toBeNull();
    expect(verifiedPosition({ position: 500, mediaVersion: "v2" }, media)).toBeNull();
    expect(verifiedPosition({ position: 5, mediaVersion: "v2" }, null)).toBeNull();
    expect(verifiedPosition(undefined, media)).toBeNull();
    // An unverified length does not reject a real position.
    expect(verifiedPosition({ position: 500, mediaVersion: "v2" }, { version: "v2", duration: 0 })).toBe(500);
  });
  it("leads with the phrase being spoken and its neighbours", () => {
    const moment = spokenMoment(cues, 3.0);
    expect(moment.state).toBe("speaking");
    expect(moment.current).toBe("Then test");
    expect(moment.before).toEqual(["Use AI for the plan."]);
    expect(moment.after[0]).toBe("the plan again.");
  });
  it("names the phrase just spoken when paused right after it", () => {
    const moment = spokenMoment(cues, 5.9);
    expect(moment.state).toBe("just_after");
    expect(moment.justSaid).toBe("the plan again.");
    expect(moment.current).toBeNull();
  });
  it("is honest about silence, the start, the end and missing captions", () => {
    expect(spokenMoment(cues, 12).state).toBe("gap");
    expect(spokenMoment(cues, 12).current).toBeNull();
    expect(spokenMoment(cues, 0.5).state).toBe("before_start");
    expect(spokenMoment(cues, 33.5).state).toBe("just_after");
    const ended = spokenMoment(cues, 90);
    expect(ended.state).toBe("after_end");
    expect(ended.after).toEqual([]);
    expect(ended.before.at(-1)).toBe("Timed words here");
    const none = spokenMoment(null, 10);
    expect(none.state).toBe("no_captions");
    expect([none.current, none.justSaid, none.before.length, none.after.length]).toEqual([null, null, 0, 0]);
  });
  it("carries supplied words only: no time codes and no invented text", () => {
    const supplied = new Set(cues.map((c) => c.text));
    for (const at of [0.5, 3, 5.9, 12, 21, 31, 90]) {
      const moment = spokenMoment(cues, at);
      const words = [moment.current, moment.justSaid, ...moment.before, ...moment.after].filter(
        (t): t is string => t !== null,
      );
      for (const text of words) expect(supplied.has(text)).toBe(true);
      expect(JSON.stringify(moment)).not.toMatch(/\d{1,2}:\d{2}/);
      expect(Object.keys(moment).sort()).toEqual(["after", "before", "current", "justSaid", "note", "state"]);
    }
  });
});

describe("Speech timing stays scoped to the recording version", () => {
  const row = (text: string, change: Record<string, unknown> = {}) => ({
    source_vtt: text,
    source_sha256: createHash("sha256").update(text).digest("hex"),
    media_version: "1",
    active: true,
    ...change,
  });
  const store = (data: unknown) => ({
    readPrivateTranscript: async () => ({ data, error: null }),
    storage: { from: () => ({ download: async () => ({ data: null, error: true }) }) },
  });
  it("serves raw cue boundaries from a valid private caption row", async () => {
    const loaded = await loadTranscriptWithSource("speech-test-valid", "SPEECH_TEST_VALID", store(row(VTT)));
    expect(loaded.timing).toBe("media");
    expect(loaded.speech?.length).toBe(5);
    expect(loaded.speech?.[1]).toEqual({ start: 2.75, end: 3.4, text: "Then test" });
    expect(loaded.cues?.length).toBeLessThan(5);
  });
  it("serves no words or timing for another recording, a revoked row or a damaged one", async () => {
    for (const change of [{ media_version: "older" }, { active: false }, { source_sha256: "0".repeat(64) }]) {
      const loaded = await loadTranscriptWithSource("speech-test-denied", "SPEECH_TEST_DENIED", store(row(VTT, change)));
      expect(loaded.cues).toBeNull();
      expect(loaded.speech).toBeNull();
    }
  });
  it("has no speech timing when no captions exist", async () => {
    const loaded = await loadTranscriptWithSource("speech-test-missing", "SPEECH_TEST_MISSING", store(null));
    expect(loaded.cues).toBeNull();
    expect(loaded.speech).toBeNull();
  });
});

describe("Access", () => {
  it("refuses signed-out lesson and tutor requests before any caption is read", async () => {
    const attempts = [
      () => handleAcademyGet(new Request("https://example.invalid/api/academy/lesson?lessonId=accelerator-class-14"), "lesson"),
      () => handleAcademyPost(new Request("https://example.invalid/api/academy/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: "accelerator-class-14",
          question: "What was just said?",
          aiConsent: true,
          moment: { position: 12, mediaVersion: "anything" },
        }),
      }), "tutor"),
    ];
    for (const attempt of attempts) {
      let failure: unknown = null;
      try { await attempt(); } catch (e) { failure = e; }
      expect((failure as { status?: number } | null)?.status).toBe(401);
    }
  });
  it("keeps captions out of what the client sends and source landmarks out of playback", () => {
    const server = readFileSync("src/lib/academy.server.ts", "utf8");
    expect(server).toContain('transcriptTiming === "media" ? verifiedPosition(');
    expect(server).toContain("mediaVersion: z.string().min(1).max(64)");
    for (const file of ["src/components/AcademyClassroom.tsx", "src/components/ThothBubble.tsx"]) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/moment:\s*\{[^}]*(text|cues|transcript|intervals)/);
    }
    const classroom = readFileSync("src/components/AcademyClassroom.tsx", "utf8");
    expect(classroom).toContain("onSeek={canSeekTranscript ? jump : undefined}");
    expect(classroom).toContain("playhead={speechTimed ? playhead : null}");
    expect(classroom).not.toContain("every timed word");
  });
});
