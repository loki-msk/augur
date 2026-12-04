import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";

const clauses = parse(lex(readFileSync("fixtures/estate.pl", "utf8")).tokens).clauses;

describe("determinism", () => {
  for (const q of ["heir(X, Basis)", "heir(noah, Basis)", "child_of(X, susan), alive(X)"]) {
    it(`same program and query give identical solutions and trace: ${q}`, () => {
      const goals = parse(lex(`q :- ${q}.`).tokens).clauses[0].body;
      const run = () => {
        return JSON.stringify(solve(clauses, goals, { maxSteps: 10_000, maxSolutions: 50 }));
      };
      expect(run()).toBe(run());
    });
  }
});
