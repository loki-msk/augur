import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lex } from "../../src/engine/lexer.js";
import { parse } from "../../src/engine/parser.js";
import { solve } from "../../src/engine/resolve.js";
import { termToString } from "../../src/engine/terms.js";
import type { Term } from "../../src/engine/terms.js";

const fixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../fixtures/${name}`, import.meta.url)), "utf8");

function parseProgram(text: string) {
  return parse(lex(text).tokens).clauses;
}

function parseQuery(text: string): Term[] {
  return parse(lex(`q :- ${text}.`).tokens).clauses[0].body;
}

// ---------------------------------------------------------------------------
// Constrained generator: small programs over predicates p/1, q/1, r/2 with
// constants a-c. Includes recursive and left-recursive rules so that
// non-terminating searches are exercised by the bounded test.
// ---------------------------------------------------------------------------
const constant = fc.constantFrom("a", "b", "c");
const variable = fc.constantFrom("X", "Y", "Z");
const arg = fc.oneof(constant, variable);

const goalText = fc.oneof(
  arg.map(x => `p(${x})`),
  arg.map(x => `q(${x})`),
  fc.tuple(arg, arg).map(([x, y]) => `r(${x}, ${y})`),
  fc.tuple(arg, arg).map(([x, y]) => `${x} = ${y}`)
);

const clauseText = fc.oneof(
  constant.map(c => `p(${c}).`),
  constant.map(c => `q(${c}).`),
  fc.tuple(constant, constant).map(([x, y]) => `r(${x}, ${y}).`),
  fc.tuple(goalText, fc.array(goalText, { minLength: 1, maxLength: 3 })).map(
    ([h, body]) => `${h.includes("=") ? "p(X)" : h} :- ${body.join(", ")}.`
  )
);

const programText = fc.array(clauseText, { minLength: 1, maxLength: 8 }).map(cs => cs.join("\n"));
const queryText = fc.array(goalText, { minLength: 1, maxLength: 2 }).map(gs => gs.join(", "));

describe("resolve", () => {
  it("1. determinism: two runs give JSON-identical results", () => {
    fc.assert(
      fc.property(programText, queryText, (prog, query) => {
        const program = parseProgram(prog);
        const goals = parseQuery(query);
        const opts = { maxSteps: 300, maxSolutions: 10 };
        const a = JSON.stringify(solve(program, goals, opts));
        const b = JSON.stringify(solve(program, goals, opts));
        expect(a).toBe(b);
      })
    );
  });

  it("2. bounded: solve always returns and stepsUsed <= maxSteps", () => {
    fc.assert(
      fc.property(programText, queryText, fc.integer({ min: 1, max: 200 }), (prog, query, maxSteps) => {
        const program = parseProgram(prog);
        const goals = parseQuery(query);
        const result = solve(program, goals, { maxSteps, maxSolutions: 10 });
        if (result.kind === "limit") {
          expect(result.stepsUsed).toBeLessThanOrEqual(maxSteps);
        } else {
          expect(Array.isArray(result.solutions)).toBe(true);
        }
      })
    );
  });

  it("3. fixture regression: estate.pl matches estate.cases.json", () => {
    const program = parseProgram(fixture("estate.pl"));
    const cases: Array<{ query: string; solutions: Array<Record<string, string>> }> = JSON.parse(
      fixture("estate.cases.json")
    );
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      const result = solve(program, parseQuery(c.query), { maxSteps: 10000, maxSolutions: 50 });
      expect(result.kind).toBe("solutions");
      if (result.kind === "solutions") {
        expect(result.solutions.map(s => s.bindings)).toEqual(c.solutions);
      }
    }
  });

  it("4. failure trace keeps the wall the search hit", () => {
    const program = parseProgram(fixture("estate.pl"));
    const result = solve(program, parseQuery("heir(noah, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    expect(result.kind).toBe("solutions");
    if (result.kind !== "solutions") return;

    expect(result.solutions).toEqual([]);
    expect(result.failureTrace).toBeDefined();
    expect(result.failureTrace?.length).toBe(12);

    const failed = (result.failureTrace ?? []).filter(
      step => step.result === "fail" && termToString(step.goal) === "parent(susan, noah)"
    );
    expect(failed.length).toBeGreaterThan(0);
  });
});
