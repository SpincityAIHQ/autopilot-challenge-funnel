import { describe, expect, it } from "bun:test";
import { LESSONS, SUPPLEMENTAL_REPLAYS, envKeyFor, isSupplementalReplay, listedLessons, tierAllows } from "../lib/academy";
import { connectedSlots } from "../lib/academy-media.server";
import { slotMedia } from "../lib/academy-content.server";

const ids = ["09-23", "10-29", "11-30", "12-07", "12-10", "12-14", "12-28"].map((date) => `accelerator-2026-${date}`);
describe("Supplemental Accelerator replays", () => {
  it("registers the distinct dated paid session slots without renumbering a class", () => {
    expect(SUPPLEMENTAL_REPLAYS.map((l) => l.id)).toEqual(ids);
    for (const lesson of SUPPLEMENTAL_REPLAYS) {
      expect(LESSONS.filter((l) => l.id === lesson.id).length).toBe(1);
      expect(lesson.envKey).toBe(envKeyFor(lesson.id));
      expect(lesson.kind).toBe("session");
      expect(lesson.tier).toBe("accelerator");
      expect(tierAllows(["ga", "vip", "vault"], lesson.tier)).toBe(false);
      expect(tierAllows(["accelerator"], lesson.tier)).toBe(true);
    }
  });
  it("lists only configured supplements, retaining the original catalog exactly", () => {
    const original = LESSONS.filter((l) => !isSupplementalReplay(l.id));
    expect(listedLessons([])).toEqual(original);
    const subset = [ids[1], ids[4], ids[5], "not-a-lesson"];
    const listed = listedLessons(subset);
    expect(listed.filter((l) => !isSupplementalReplay(l.id))).toEqual(original);
    expect(listed.filter((l) => isSupplementalReplay(l.id)).map((l) => l.id)).toEqual([ids[1], ids[4], ids[5]]);
  });
  it("uses the existing server slot and exposes no media URL in shared metadata", () => {
    const meta = SUPPLEMENTAL_REPLAYS[5];
    const key = `ACADEMY_VIMEO_${meta.envKey}`;
    const old = process.env[key];
    try {
      // Test fixture, never a class identity. No player or network is involved.
      const fixtureHash = "ab".repeat(5);
      process.env[key] = `https://vimeo.com/${"1".repeat(8)}/${fixtureHash}`;
      expect(connectedSlots([meta])).toEqual([meta.id]);
      expect(slotMedia(meta.id)?.provider).toBe("vimeo");
      expect(JSON.stringify(listedLessons([meta.id]))).not.toContain(fixtureHash);
    } finally {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    }
  });
});
