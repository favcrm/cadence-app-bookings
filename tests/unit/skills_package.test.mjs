import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const skills = ["booking-triage", "slot-finder", "cancellation-guard"];

describe("Bookings bundled skills packages", () => {
  test("all declared skills have valid skill.json and bounded SKILL.md", () => {
    for (const name of skills) {
      const dir = resolve(root, "app/skills", name);
      const manifestPath = resolve(dir, "skill.json");
      const mdPath = resolve(dir, "SKILL.md");
      expect(existsSync(manifestPath)).toBe(true);
      expect(existsSync(mdPath)).toBe(true);

      const manifestRaw = readFileSync(manifestPath);
      expect(manifestRaw.length).toBeLessThanOrEqual(4 * 1024);
      const manifest = JSON.parse(manifestRaw.toString("utf8"));
      expect(manifest.schema).toBe(1);
      expect(manifest.name).toBe(name);
      expect(manifest.files).toEqual(["SKILL.md"]);

      const mdRaw = readFileSync(mdPath);
      expect(mdRaw.length).toBeLessThanOrEqual(16 * 1024);
      expect(manifestRaw.length + mdRaw.length).toBeLessThanOrEqual(32 * 1024);
    }
  });
});
