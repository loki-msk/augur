import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";
import { buildTree } from "../src/engine/trace.js";
import type { TraceNode } from "../src/engine/trace.js";
import { explainStep } from "../src/explanations/step.js";

const estate = readFileSync(
  fileURLToPath(new URL("../fixtures/estate.pl", import.meta.url)),
  "utf8"
);
const program = parse(lex(estate).tokens).clauses;

function goals(text: string) {
  return parse(lex(`q :- ${text}.`).tokens).clauses[0].body;
}

function nodes(root: TraceNode, out: TraceNode[] = []): TraceNode[] {
  out.push(root);
  root.children.forEach(child => nodes(child, out));
  return out;
}

describe("explainStep", () => {
  it("explains a fact match with the binding the goal needed", () => {
    const result = solve(program, goals("heir(X, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions") throw new Error("unexpected limit");
    expect(result.solutions.length).toBe(3);

    const tree = buildTree(result.solutions[2].steps);
    const fact = nodes(tree).find(n => n.sourceLine === 8 && n.result === "match");
    expect(fact).toBeDefined();
    const text = explainStep(fact as TraceNode);
    expect(text).toContain("Line 8 is a fact");
    expect(text).toContain("C = emma");
  });

  it("explains a rule, and why a clause did not match", () => {
    const result = solve(program, goals("heir(noah, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions") throw new Error("unexpected limit");
    expect(result.solutions).toEqual([]);
    if (!result.failureTrace) throw new Error("expected a failure trace");

    const tree = buildTree(result.failureTrace);
    const rule = nodes(tree).find(n => n.sourceLine === 21 && n.result === "match");
    expect(rule).toBeDefined();
    expect(explainStep(rule as TraceNode)).toContain("is a rule");

    const failed = nodes(tree).find(n => n.sourceLine === 10 && n.result === "fail");
    expect(failed).toBeDefined();
    const text = explainStep(failed as TraceNode);
    expect(text).toContain("Line 10 does not match parent(susan, noah)");
  });

  it("explains the query itself", () => {
    const result = solve(program, goals("heir(X, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions") throw new Error("unexpected limit");
    const root = buildTree(result.solutions[0].steps);
    expect(explainStep(root)).toContain("This is the query");
  });

  it("says which bindings a rule match produced", () => {
    const result = solve(program, goals("heir(noah, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions" || !result.failureTrace) throw new Error("expected a failure trace");
    const rule = nodes(buildTree(result.failureTrace)).find(
      n => n.sourceLine === 27 && n.result === "match"
    );
    const text = explainStep(rule as TraceNode);
    expect(text).toMatch(/^Line 27 is a rule\. It matches heir\(noah, Basis\) with /);
    expect(text).toContain("X = noah");
    expect(text).toMatch(/so the solver proves the body next\.$/);
  });

  it("explains a built-in", () => {
    const result = solve(program, goals("child_of(X, mary), X = john"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions") throw new Error("unexpected limit");
    expect(result.solutions.length).toBe(1);
    const builtin = nodes(buildTree(result.solutions[0].steps)).find(n => n.result === "builtin");
    expect(builtin).toBeDefined();
    expect(explainStep(builtin as TraceNode)).toBe(
      "A built-in. The engine evaluates it directly."
    );
  });

  it("states the exact fact and failure wording", () => {
    const result = solve(program, goals("heir(noah, Basis)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    if (result.kind !== "solutions" || !result.failureTrace) throw new Error("expected a failure trace");
    const failed = nodes(buildTree(result.failureTrace)).find(
      n => n.sourceLine === 10 && n.result === "fail"
    );
    expect(explainStep(failed as TraceNode)).toBe(
      "Line 10 does not match parent(susan, noah), so the solver moves to the next clause."
    );
  });});
