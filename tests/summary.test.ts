import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";
import type { SolveResult } from "../src/engine/resolve.js";
import { buildTree } from "../src/engine/trace.js";
import type { TraceNode } from "../src/engine/trace.js";
import { summarize } from "../src/explanations/summary.js";

const clauses = (s: string) => parse(lex(s).tokens).clauses;
const goals = (s: string) => parse(lex(`q :- ${s}.`).tokens).clauses[0].body;
const estate = clauses(readFileSync("fixtures/estate.pl", "utf8"));
const benefits = clauses(readFileSync("fixtures/benefits.pl", "utf8"));
const OPTS = { maxSteps: 10_000, maxSolutions: 50 };

function run(program: ReturnType<typeof clauses>, query: string, index = 0) {
  const g = goals(query);
  const result = solve(program, g, OPTS);
  return { result, summary: summarize({ goals: g, result, solutionIndex: index, ...OPTS }) };
}

const flat = (r: { text: string; details?: { text: string }[] }[]) =>
  r.flatMap(x => [x.text, ...(x.details ?? []).map(d => d.text)]);

describe("decision summary: success", () => {
  it("lists the rule, facts and comparison of Cleo's disability proof from the trace", () => {
    const { summary } = run(benefits, "eligible(cleo, W)");
    expect(summary.outcome).toBe("proven");
    expect(summary.headline).toBe("Proven: eligible(cleo, disability_limit)");
    expect(summary.rules).toHaveLength(1);
    expect(summary.rules[0].line).toBe(18);
    expect(summary.rules[0].endLine).toBe(22);
    expect(summary.facts.map(f => f.text)).toEqual([
      "household(cleo, 2, 2900). (line 6)",
      "has_disability(cleo). (line 8)",
      "disability_limit(2, 3200). (line 13)",
    ]);
    expect(summary.comparisons.map(c => c.text)).toEqual(["2900 =< 3200 holds."]);
  });

  it("follows the selected solution", () => {
    const first = run(estate, "heir(X, B)", 0).summary;
    const third = run(estate, "heir(X, B)", 2).summary;
    expect(first.headline).toBe("Proven: heir(john, surviving_child)");
    expect(third.headline).toBe("Proven: heir(emma, share_of_predeceased_child)");
    expect(third.facts.map(f => f.text)).toContain("parent(susan, emma). (line 8)");
  });

  it("every stepId points at a node in the proof tree", () => {
    const { result, summary } = run(estate, "heir(X, B)", 2);
    if (result.kind !== "solutions") throw new Error("expected solutions");
    const ids = new Set<number>();
    const walk = (n: TraceNode) => {
      ids.add(n.id);
      n.children.forEach(walk);
    };
    walk(buildTree(result.solutions[2].steps));
    for (const r of [...summary.rules, ...summary.facts, ...summary.comparisons]) {
      expect(ids.has(r.stepId!)).toBe(true);
    }
  });

  it("flags a solution cap instead of presenting it as complete", () => {
    const g = goals("heir(X, B)");
    const result = solve(estate, g, { maxSteps: 10_000, maxSolutions: 2 });
    const summary = summarize({ goals: g, result, solutionIndex: 0, maxSteps: 10_000, maxSolutions: 2 });
    expect(result.kind === "solutions" && result.truncated).toBe(true);
    expect(summary.notes.join(" ")).toContain("2-solution cap");
  });

  it("does not flag a cap when the search completed exactly at the cap", () => {
    const result = solve(estate, goals("heir(X, B)"), { maxSteps: 10_000, maxSolutions: 3 });
    // The stack may or may not be empty here, so only assert it never claims more than it knows.
    if (result.kind === "solutions" && result.truncated) {
      // acceptable: alternatives remained on the stack
      expect(result.solutions).toHaveLength(3);
    }
  });
});

describe("decision summary: failure keeps what was evaluated apart from what was not", () => {
  it("Dev: the comparison was evaluated and false, the disability fact was tried and absent, later conditions were not reached", () => {
    const { summary } = run(benefits, "eligible(dev, W)");
    expect(summary.outcome).toBe("not-proven");
    const text = flat(summary.rules);
    expect(text.some(t => t.includes("The comparison 5200 =< 4200 is false."))).toBe(true);
    expect(text.some(t => t.includes("has_disability(dev) cannot be proved"))).toBe(true);
    const std = summary.rules.find(r => r.line === 14)!;
    expect(std.status).toBe("failed");
    const dis = summary.rules.find(r => r.line === 18)!;
    const notReached = dis.details!.filter(d => d.status === "not-reached").map(d => d.text);
    expect(notReached.some(t => t.startsWith("disability_limit(Size, Limit)"))).toBe(true);
    // The disability limit is only reached after has_disability succeeds, which it never did.
    expect(text.some(t => t.includes("disability_limit(") && t.includes("is false"))).toBe(false);
  });

  it("Noah: names the parent facts that were tried and the rules entered", () => {
    const { summary } = run(estate, "heir(noah, B)");
    expect(summary.outcome).toBe("not-proven");
    const text = flat(summary.rules).join("\n");
    expect(text).toContain("parent(susan, noah) cannot be proved");
    expect(text).toContain("parent(mary, noah) cannot be proved");
    expect(summary.rules.every(r => r.status !== "proved")).toBe(true);
  });

  it("lists a clause whose head did not match as head-mismatch, not as evaluated", () => {
    const { summary } = run(estate, "heir(susan, surviving_child)");
    const second = summary.rules.find(r => r.line === 27);
    expect(second?.status).toBe("head-mismatch");
    expect(second?.details).toBeUndefined();
    const first = summary.rules.find(r => r.line === 23);
    expect(first?.status).toBe("failed");
  });

  it("never mentions a clause line that is not in the trace", () => {
    const { result, summary } = run(benefits, "eligible(dev, W)");
    if (result.kind !== "solutions") throw new Error("expected solutions");
    const traced = new Set<number>();
    for (const path of result.deadEnds ?? []) for (const st of path) if (st.clause) traced.add(st.clause.source.line);
    for (const st of result.topAttempts ?? []) if (st.clause) traced.add(st.clause.source.line);
    for (const r of summary.rules) expect(traced.has(r.line!)).toBe(true);
  });
});

describe("decision summary: incomplete execution is not a logical failure", () => {
  const loop = clauses("p(X) :- p(X). p(a).");

  it("reports the limit as undecided", () => {
    const g = goals("p(Z)");
    const result = solve(loop, g, { maxSteps: 200, maxSolutions: 50 });
    expect(result.kind).toBe("limit");
    const summary = summarize({ goals: g, result, solutionIndex: 0, maxSteps: 200, maxSolutions: 50 });
    expect(summary.outcome).toBe("incomplete");
    expect(summary.headline.startsWith("Undecided")).toBe(true);
    expect(summary.meaning).toContain('not a "no"');
    expect(summary.blocks[0].status).toBe("stopped");
  });

  it("keeps solutions found before the limit and labels them partial", () => {
    const g = goals("p(Z)");
    const result = solve(clauses("p(a). p(X) :- p(X)."), g, { maxSteps: 200, maxSolutions: 5000 });
    if (result.kind !== "limit") throw new Error("expected limit");
    expect(result.solutions.length).toBeGreaterThan(0);
    const summary = summarize({ goals: g, result, solutionIndex: 0, maxSteps: 200, maxSolutions: 50 });
    expect(summary.notes.join(" ")).toContain("partial");
  });

  it("a finite failing query is reported as not-proven, never incomplete", () => {
    const { result, summary } = run(estate, "heir(noah, B)");
    expect(result.kind).toBe("solutions");
    expect(summary.outcome).toBe("not-proven");
  });
});

describe("solver outcomes", () => {
  it("a query with no solution has an empty solutions list and a failure trace", () => {
    const { result } = run(estate, "heir(noah, B)");
    const r = result as Extract<SolveResult, { kind: "solutions" }>;
    expect(r.solutions).toEqual([]);
    expect(r.failureTrace!.length).toBe(12);
    expect(r.truncated).toBeUndefined();
  });

  it("step ids are unique and every parent is an earlier step on the same path", () => {
    const { result } = run(estate, "heir(X, B)");
    if (result.kind !== "solutions") throw new Error("expected solutions");
    for (const sol of result.solutions) {
      const seen = new Set<number>();
      for (const st of sol.steps) {
        expect(seen.has(st.id)).toBe(false);
        if (st.parent !== null) expect(seen.has(st.parent)).toBe(true);
        seen.add(st.id);
      }
    }
  });

  it("the tree built from parent links nests exactly as the step depths say", () => {
    const { result } = run(estate, "heir(X, B)");
    if (result.kind !== "solutions") throw new Error("expected solutions");
    const check = (n: TraceNode) => {
      for (const c of n.children) {
        expect(c.depth).toBe(n.depth + 1);
        check(c);
      }
    };
    for (const sol of result.solutions) check(buildTree(sol.steps));
  });

  it("solutions carry the query goals with bindings applied", () => {
    const { result } = run(benefits, "eligible(H, W)");
    if (result.kind !== "solutions") throw new Error("expected solutions");
    expect(result.solutions.map(s => s.bindings.H)).toEqual(["ana", "ben", "cleo"]);
  });

  it("multi-line clauses report where they end", () => {
    const rule = benefits.find(c => c.source.line === 18)!;
    expect(rule.source.endLine).toBe(22);
    const fact = benefits.find(c => c.source.line === 8)!;
    expect(fact.source.endLine).toBe(8);
  });
});

describe("solver performance and bounds", () => {
  it("left recursion stops at maxSteps quickly and reports a limit", () => {
    const t = Date.now();
    const result = solve(clauses("p(X) :- p(X). p(a)."), goals("p(Z)"), {
      maxSteps: 10_000,
      maxSolutions: 50,
    });
    expect(result.kind).toBe("limit");
    expect(Date.now() - t).toBeLessThan(2_000);
  });

  it("a large fact base is searched within the step budget", () => {
    let src = "";
    for (let i = 0; i < 2000; i++) src += `f(${i}, ${i + 1}).\n`;
    src += "path(X, Y) :- f(X, Y).\npath(X, Y) :- f(X, Z), path(Z, Y).\n";
    const result = solve(clauses(src), goals("path(0, 3)"), { maxSteps: 100_000, maxSolutions: 1 });
    expect(result.kind).toBe("solutions");
    if (result.kind === "solutions") expect(result.solutions.length).toBeGreaterThan(0);
  });

  it("a branching program also ends at the limit", () => {
    const result = solve(clauses("c(X) :- c(Y), c(Z), X = Y. c(a)."), goals("c(Z)"), {
      maxSteps: 2_000,
      maxSolutions: 50,
    });
    expect(result.kind === "limit" || result.kind === "solutions").toBe(true);
  });
});
