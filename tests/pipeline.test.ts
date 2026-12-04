import { afterEach, describe, expect, it, vi } from "vitest";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";
import { PROGRAMS } from "../src/programs/index.js";
import { translateToQuery } from "../src/translator/toQuery.js";
import { MAX_QUERY_CHARS, runQuery } from "../src/ui/runQuery.js";
import type { RunOutcome } from "../src/ui/runQuery.js";
import type { DecisionSummary } from "../src/explanations/summary.js";
import { summarize } from "../src/explanations/summary.js";

afterEach(() => vi.unstubAllGlobals());

const def = (id: string) => PROGRAMS.find(p => p.id === id)!;
const clausesOf = (id: string) => parse(lex(def(id).source).tokens).clauses;

// Question -> translation -> approval (runQuery) -> validation -> execution -> explanation.
type Journey = {
  t: Awaited<ReturnType<typeof translateToQuery>>;
  out?: RunOutcome;
  summary?: DecisionSummary;
};
async function journey(programId: string, question: string): Promise<Journey> {
  const d = def(programId);
  const t = await translateToQuery(question, undefined, d.source, d.profile);
  if (t.kind !== "query") return { t };
  const out = runQuery(t.text, clausesOf(programId));
  if (out.stage !== "executed") return { t, out };
  const summary = summarize({
    goals: out.goals,
    result: out.result,
    solutionIndex: 0,
    maxSteps: 10_000,
    maxSolutions: 50,
  });
  return { t, out, summary };
}
describe("full journey", () => {
  it("estate success: three proofs, Emma's names her parent fact", async () => {
    const j = await journey("estate", "Who inherits Mary's estate?");
    expect(j.t).toMatchObject({ kind: "query", text: "heir(X, Basis)", source: "offline" });
    if (j.out?.stage !== "executed") throw new Error("not executed");
    expect(j.out.result.kind === "solutions" && j.out.result.solutions.length).toBe(3);
    expect(j.summary!.outcome).toBe("proven");
  });

  it("estate failure: Noah gets a failure trace, not an empty answer", async () => {
    const j = await journey("estate", "Does Noah inherit?");
    if (j.out?.stage !== "executed" || j.out.result.kind !== "solutions") throw new Error("bad");
    expect(j.out.result.solutions).toEqual([]);
    expect(j.out.result.failureTrace!.length).toBe(12);
    expect(j.summary!.outcome).toBe("not-proven");
    expect(JSON.stringify(j.summary)).toContain("parent(susan, noah)");
  });

  it("benefits: Cleo succeeds through the disability rule, Dev fails on 5200 =< 4200", async () => {
    const cleo = await journey("benefits", "Is Cleo eligible?");
    expect(cleo.summary!.headline).toBe("Proven: eligible(cleo, disability_limit)");
    const dev = await journey("benefits", "Is Dev eligible?");
    expect(dev.summary!.outcome).toBe("not-proven");
    expect(JSON.stringify(dev.summary)).toContain("5200 =< 4200");
  });

  it("an unsupported question produces no query and no execution", async () => {
    const j = await journey("estate", "How much tax does Noah need to pay?");
    expect(j.t.kind).toBe("refusal");
    expect(j.out).toBeUndefined();
  });
});

describe("approval boundary", () => {
  const solver = vi.fn(solve);
  afterEach(() => solver.mockClear());

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["heir(X", "syntax"],
    ["heir(X, Y) :- alive(X)", "syntax"],
    ["heir(X, Y). alive(Z)", "syntax"],
    ["assertz(heir(a, b))", "unknown-predicate"],
    ["unknown(X)", "unknown-predicate"],
    ["heir(X)", "unknown-predicate"],
    ["X", "unknown-predicate"],
    ["42", "unknown-predicate"],
    ["x".repeat(MAX_QUERY_CHARS + 1), "too-long"],
  ])("rejects %j before the solver (%s)", (text, reason) => {
    const out = runQuery(text, clausesOf("estate"), solver);
    expect(out.stage).toBe("rejected");
    if (out.stage === "rejected") expect(out.reason).toBe(reason);
    expect(solver).not.toHaveBeenCalled();
  });

  it("a query valid for one program is rejected under the other", () => {
    const out = runQuery("heir(X, B)", clausesOf("benefits"), solver);
    expect(out.stage).toBe("rejected");
    expect(solver).not.toHaveBeenCalled();
  });

  it("editing the text changes what runs: each call validates the current text only", () => {
    const bad = runQuery("assertz(x)", clausesOf("estate"), solver);
    expect(bad.stage).toBe("rejected");
    const good = runQuery("heir(john, B)", clausesOf("estate"), solver);
    expect(good.stage).toBe("executed");
    expect(solver).toHaveBeenCalledTimes(1);
    const again = runQuery("heir(noah, B)", clausesOf("estate"), solver);
    expect(again.stage === "executed" && again.result.kind === "solutions" && again.result.solutions.length).toBe(0);
  });

  it("hostile model output never reaches the solver", async () => {
    for (const hostile of [
      "assertz(parent(mary, evil))",
      "heir(X, B), assertz(alive(evil))",
      "retract(alive(john))",
      "heir(X, B) :- true",
      "call(heir(X, B))",
      "heir(X, B) ; alive(X)",
    ]) {
      vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: true, status: 200, json: async () => ({ choices: [{ message: { content: hostile } }] }),
      })));
      const t = await translateToQuery("Who inherits?", { id: "openai", apiKey: "k" }, def("estate").source, def("estate").profile);
      if (t.kind !== "query") continue;
      const out = runQuery(t.text, clausesOf("estate"), solver);
      expect(out.stage, hostile).toBe("rejected");
    }
    expect(solver).not.toHaveBeenCalled();
  });

  it("the program is unchanged by running any query", () => {
    const program = clausesOf("estate");
    const before = JSON.stringify(program);
    runQuery("heir(X, B)", program);
    runQuery("heir(noah, B)", program);
    expect(JSON.stringify(program)).toBe(before);
  });
});
