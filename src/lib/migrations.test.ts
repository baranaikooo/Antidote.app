import fs from "node:fs";
import path from "node:path";
import { TextDecoder } from "node:util";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

describe("supabase migrations", () => {
  it("stores every SQL migration as valid UTF-8 without UTF-16 BOM or NUL bytes", () => {
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const buf = fs.readFileSync(path.join(MIGRATIONS_DIR, file));
      expect(buf.includes(0), `${file} contains NUL bytes (likely UTF-16)`).toBe(false);
      expect(
        buf.subarray(0, 2).equals(Buffer.from([0xff, 0xfe])),
        `${file} has UTF-16 LE BOM`,
      ).toBe(false);
      expect(
        buf.subarray(0, 2).equals(Buffer.from([0xfe, 0xff])),
        `${file} has UTF-16 BE BOM`,
      ).toBe(false);
      expect(() => utf8Decoder.decode(buf), `${file} is not valid UTF-8`).not.toThrow();
    }
  });
});
