import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { checkQuery } from "../src/ui/queryCheck.js";
import { translateToQuery } from "../src/translator/toQuery.js";
import { PROGRAMS } from "../src/programs/index.js";

// vite's ?raw import is not available in vitest's node resolver for .pl, so read the files directly.
const sources: Record<string, string> = {
  estate: readFileSync("fixtures/estate.pl", "utf8"),
  benefits: readFileSync("fixtures/benefits.pl", "utf8"),
};

describe("program profiles", () => {
  for (const def of PROGRAMS) {
    it(`${def.id}: every prepared example translates to a query its program accepts`, () => {
      const clauses = parse(lex(sources[def.id]).tokens).clauses;
      for (const q of def.examples) {
        const text = def.profile.prepared(q);
        expect(text, q).not.toBeNull();
        const goals = parse(lex(`q :- ${text}.`).tokens).clauses[0].body;
        expect(checkQuery(goals, clauses).ok, `${q} -> ${text}`).toBe(true);
      }
    });
  }

  it("benefits refuses an off-topic question with its own message", async () => {
    const benefits = PROGRAMS.find(p => p.id === "benefits")!;
    const r = await translateToQuery("Who owns the house?", undefined, undefined, benefits.profile);
    expect(r).toEqual({ kind: "refusal", message: benefits.profile.refusal });
  });
});
