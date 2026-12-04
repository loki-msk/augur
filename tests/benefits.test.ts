import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";

const program = parse(lex(readFileSync("fixtures/benefits.pl", "utf8")).tokens);

function ask(q: string) {
  const goals = parse(lex(`q :- ${q}.`).tokens).clauses[0].body;
  const r = solve(program.clauses, goals, { maxSteps: 10_000, maxSolutions: 50 });
  if (r.kind !== "solutions") throw new Error("limit");
  return r.solutions.map(s => s.bindings);
}

// A second program, to show the engine is not tuned to the estate.
describe("benefits program", () => {
  it("parses without errors", () => {
    expect(program.errors).toEqual([]);
  });

  it("lists who is eligible and why", () => {
    const rows = ask("eligible(H, Why)").map(b => `${b.H}:${b.Why}`);
    expect(rows).toEqual(["ana:standard_limit", "ben:standard_limit", "cleo:disability_limit"]);
  });

  it("rejects a household over its limit, with no solutions", () => {
    expect(ask("eligible(dev, Why)")).toEqual([]);
  });

  it("uses arithmetic comparison", () => {
    expect(ask("household(H, 3, I), I < 3300").map(b => b.H)).toEqual(["ben"]);
  });
});
