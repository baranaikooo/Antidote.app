import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { localizeSharedQuestion } from "./shared-question";

function extractSqlQuestions(file: string): string[] {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations", file), "utf8");
  const matches = new Set<string>();
  for (const match of sql.matchAll(/\(\s*(?:null|'[a-z]+')\s*,\s*'([^']+\?)'\s*\)/g)) {
    matches.add(match[1]);
  }
  for (const match of sql.matchAll(/(?:then|else)\s+'([^']+\?)'/g)) {
    matches.add(match[1]);
  }
  return [...matches];
}

describe("localizeSharedQuestion", () => {
  const prompts = [
    ...new Set([
      ...extractSqlQuestions("20261129182142_reflective_shared_questions.sql"),
      ...extractSqlQuestions("20261127142658_shared_conversation_question.sql"),
    ]),
  ];

  it("translates every SQL shared question to cs and en", () => {
    expect(prompts.length).toBe(24);
    for (const sk of prompts) {
      const cs = localizeSharedQuestion(sk, "cs");
      const en = localizeSharedQuestion(sk, "en");
      expect(localizeSharedQuestion(sk, "sk")).toBe(sk);
      expect(cs).not.toBe(sk);
      expect(en).not.toBe(sk);
      expect(en).not.toMatch(/[áčďéěíĺľňóôŕšťúýž]/i);
    }
  });

  it("passes unknown questions through unchanged", () => {
    expect(localizeSharedQuestion("Custom prompt?", "en")).toBe("Custom prompt?");
  });

  it("trims surrounding whitespace when matching", () => {
    expect(localizeSharedQuestion("  Ako vyzerá tvoj ideálny voľný víkend?  ", "en")).toBe(
      "What does your ideal free weekend look like?",
    );
  });
});
