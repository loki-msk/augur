import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";
import { buildTree, findClauseText } from "../src/engine/trace.js";
import type { TraceNode } from "../src/engine/trace.js";

const estate = readFileSync(
  fileURLToPath(new URL("../fixtures/estate.pl", import.meta.url)),
  "utf8"
);

function run() {
  const parsed = parse(lex(estate).tokens);
  expect(parsed.errors).toEqual([]);
  const query = parse(lex("q :- heir(X, Y).").tokens).clauses[0].body;
  const result = solve(parsed.clauses, query, { maxSteps: 10_000, maxSolutions: 50 });
  if (result.kind !== "solutions") throw new Error("unexpected limit");
  return result.solutions;
}

function collect(node: TraceNode, out: TraceNode[] = []): TraceNode[] {
  out.push(node);
  node.children.forEach(c => collect(c, out));
  return out;
}

describe("end to end: estate.pl", () => {
  it("returns at least two solutions for heir(X, Y)", () => {
    expect(run().length).toBeGreaterThanOrEqual(2);
  });

  it("binds X to a ground atom in every solution", () => {
    for (const s of run()) {
      expect(s.bindings.X).toMatch(/^[a-z][a-z0-9]*$/);
    }
  });

  it("first solution's trace has a node with a non-null sourceLine", () => {
    const [first] = run();
    const nodes = collect(buildTree(first.steps));
    expect(nodes.some(n => n.sourceLine !== null)).toBe(true);
  });

  it("buildTree gives a root with children, and clause text is retrievable", () => {
    const [first] = run();
    const root = buildTree(first.steps);
    expect(root.children.length).toBeGreaterThan(0);
    const heirNode = root.children[0];
    expect(findClauseText(heirNode)).toContain("heir(");
  });
});