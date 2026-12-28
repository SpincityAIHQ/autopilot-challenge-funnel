import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LESSONS, RECORDING_PENDING_IDS } from "../lib/academy";
import { lessonContent } from "../lib/academy-content.server";
import {
  lessonResourceFile, lessonResources, resourceAllowed, resourcePath, type ResourceStore,
} from "../lib/academy-lesson-resources.server";
import { loadLessonSource } from "../lib/academy-study.server";
import { handleAcademyGet } from "../lib/academy.server";

// Synthetic fixtures only: the real slides and notes are never in the repository.
const ID = "accelerator-2026-12-21";
const meta = LESSONS.find((l) => l.id === ID)!;
const PDF = new TextEncoder().encode("%PDF-1.7 synthetic fixture");
const memory = (files: Record<string, Uint8Array>): ResourceStore & { reads: string[] } => {
  const reads: string[] = [];
  return {
    reads,
    size: async (path) => { reads.push(path); return files[path]?.length ?? null; },
    read: async (path) => { reads.push(path); return files[path] ?? null; },
  };
};
const stored = () => memory({ [resourcePath(ID, "recap-slides")]: PDF });
const DENIED = [[], ["ga"], ["vip"], ["ga", "vip", "vault"]];
const touched = new Set<string>();
function setEnv(key: string, value: string) { touched.add(key); process.env[key] = value; }
afterEach(() => { for (const key of touched) delete process.env[key]; touched.clear(); });
const noRows = { readRecordingSource: async () => ({ data: null, error: null }) };
const study = JSON.stringify({
  date: "2026-12-21", title: meta.title, summary: "Synthetic summary.", skill: "Synthetic skill",
  sourceNote: "Synthetic source.", notes: [{ heading: "Synthetic", text: "Synthetic body." }],
});

describe("Private lesson downloads", () => {
  it("Accelerator grant: the stored file is offered and returned intact", async () => {
    const store = stored();
    expect(await lessonResources(meta, ["accelerator"], store)).toEqual([
      { key: "recap-slides", label: "Download recap slides" },
    ]);
    const file = await lessonResourceFile(meta, ["accelerator"], "recap-slides", store);
    expect(file?.fileName).toBe("Q4-Accelerator-Recap-Q1-2027.pdf");
    expect(file?.contentType).toBe("application/pdf");
    expect(file?.byteSize).toBe(PDF.length);
    expect(Buffer.from(file!.base64, "base64").equals(Buffer.from(PDF))).toBe(true);
  });
  it("default deny: no grant, Summit, VIP and Vault grants never reach storage", async () => {
    for (const grants of DENIED) {
      const store = stored();
      expect(resourceAllowed(meta, grants)).toBe(false);
      expect(await lessonResources(meta, grants, store)).toEqual([]);
      expect(await lessonResourceFile(meta, grants, "recap-slides", store)).toBeNull();
      expect(store.reads).toEqual([]);
    }
  });
  it("a lesson outside the Accelerator never offers a download, whatever the grant", async () => {
    const other = { ...meta, tier: "vault" as const };
    const store = stored();
    expect(await lessonResources(other, ["accelerator", "vault"], store)).toEqual([]);
    expect(await lessonResourceFile(other, ["accelerator", "vault"], "recap-slides", store)).toBeNull();
    expect(store.reads).toEqual([]);
  });
  it("unknown keys, missing files and non-PDF bytes return nothing", async () => {
    expect(await lessonResourceFile(meta, ["accelerator"], "../secret", stored())).toBeNull();
    expect(await lessonResourceFile(meta, ["accelerator"], "transcript", stored())).toBeNull();
    expect(await lessonResources(meta, ["accelerator"], memory({}))).toEqual([]);
    expect(await lessonResourceFile(meta, ["accelerator"], "recap-slides", memory({}))).toBeNull();
    const notPdf = memory({ [resourcePath(ID, "recap-slides")]: new TextEncoder().encode("<html>") });
    expect(await lessonResourceFile(meta, ["accelerator"], "recap-slides", notPdf)).toBeNull();
  });
  it("anonymous download request is refused before any lesson or file is read", async () => {
    let status = 0;
    try {
      await handleAcademyGet(
        new Request(`https://example.invalid/api/academy/lesson-resource?lessonId=${ID}&key=recap-slides`),
        "lesson-resource",
      );
    } catch (e) { status = (e as { status?: number }).status ?? -1; }
    expect(status).toBe(401);
  });
});

describe("December 21 slot", () => {
  it("is a written lesson marked recording pending, with no player and no transcript", async () => {
    setEnv(`ACADEMY_STUDY_${meta.envKey}`, study);
    delete process.env[`ACADEMY_VIMEO_${meta.envKey}`];
    const lesson = lessonContent(ID, await loadLessonSource(meta, noRows))!;
    expect(RECORDING_PENDING_IDS).toEqual([ID, "accelerator-2026-12-28"]);
    expect(lesson.written).toBe(true);
    expect(lesson.recordingPending).toBe(true);
    expect(lesson.media).toBeNull();
    expect(lesson.transcript ?? null).toBeNull();
    expect(lesson.transcriptTiming).toBe("source_landmarks");
  });
  it("unset: no notes and no pending label", async () => {
    delete process.env[`ACADEMY_STUDY_${meta.envKey}`];
    delete process.env[`ACADEMY_VIMEO_${meta.envKey}`];
    expect(await loadLessonSource(meta, noRows)).toBeNull();
    expect(lessonContent(ID, null)?.recordingPending).toBeUndefined();
  });
  it("keeps the file, the notes and any video identity out of the repository and browser code", () => {
    const walk = (dir: string): string[] => !existsSync(dir) ? [] : readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
    expect(walk("public").concat(walk("src")).filter((p) => /\.pdf$/i.test(p))).toEqual([]);
    const page = readFileSync("src/components/AcademyClassroom.tsx", "utf8") + readFileSync("src/routes/accelerator.tsx", "utf8");
    expect(page).not.toContain("academy-lesson-resources");
    expect(page).not.toContain("storage/v1");
    expect(page).not.toContain("createSignedUrl");
    const helper = readFileSync("src/lib/academy-lesson-resources.server.ts", "utf8");
    expect(helper).not.toContain("createSignedUrl");
    expect(helper).not.toContain("getPublicUrl");
    const env = readFileSync(".env.example", "utf8");
    expect(env).toMatch(/^ACADEMY_STUDY_ACCELERATOR_2026_12_21=$/m);
    expect(env).toMatch(/^ACADEMY_VIMEO_ACCELERATOR_2026_12_21=$/m);
  });
});
