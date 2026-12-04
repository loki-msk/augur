import { describe, it, expect, vi } from "vitest";
import { PROGRAMS } from "../src/programs/index.js";
import { mentions, validateProgram } from "../src/programs/edit.js";
import { translateToQuery } from "../src/translator/toQuery.js";
import { runQuery, validateQuery } from "../src/ui/runQuery.js";
import { indicatorsOf } from "../src/ui/queryCheck.js";
import { parseQuery } from "../src/ui/parseQuery.js";
import { HOSTILE_QUERY } from "../src/ui/QueryReview.js";

const program = (id: string) => PROGRAMS.find(p => p.id === id)!;
const clausesOf = (id: string) => {
  const v = validateProgram(program(id).source);
  if (!v.ok) throw new Error("fixture invalid");
  return v.clauses;
};

describe("3-act TRY tour", () => {
  it("each program has three acts in order: answer, failure, refusal", () => {
    expect(program("estate").tour.map(t => [t.question, t.label])).toEqual([
      ["Who inherits Mary's estate?", "Multi-proof"],
      ["Does Noah inherit?", "Failure trace"],
      ["How much tax does Noah need to pay?", "Scope refusal"],
    ]);
    expect(program("benefits").tour.map(t => [t.question, t.label])).toEqual([
      ["Is Cleo eligible?", "Proven"],
      ["Is Dev eligible?", "Failure trace"],
      ["What is the interest rate on Dev's loan?", "Scope refusal"],
    ]);
  });

  it.each(PROGRAMS.flatMap(p => p.tour.map(t => [p.id, t] as const)))("%s: offline behaviour of %j", async (id, t) => {
    const def = program(id);
    const r = await translateToQuery(t.question, undefined, def.source, def.profile);
    expect(r.kind).toBe(t.refused ? "refusal" : "query");
  });

  it("only the answerable questions are listed as examples", () => {
    for (const def of PROGRAMS) {
      expect(def.examples).toEqual(def.tour.filter(t => !t.refused).map(t => t.question));
    }
  });

  it("benefits still answers normal questions that mention a household", async () => {
    const def = program("benefits");
    for (const q of ["Does Dev qualify?", "Is Ana eligible?", "Who has a disability?"]) {
      expect((await translateToQuery(q, undefined, def.source, def.profile)).kind, q).toBe("query");
    }
  });
});

describe("approval gate validation", () => {
  it("accepts a valid query and names its predicates", () => {
    const v = validateQuery("heir(X, B)", clausesOf("estate"));
    expect(v.ok).toBe(true);
    if (v.ok) expect(indicatorsOf(v.goals)).toBe("heir/2");
  });

  it("lists each predicate once, including comparisons", () => {
    const v = validateQuery("child_of(X, susan), alive(X), child_of(Y, susan)", clausesOf("estate"));
    if (!v.ok) throw new Error(v.message);
    expect(indicatorsOf(v.goals)).toBe("child_of/2, alive/1");
  });

  it("rejects the hostile query before the engine, with a specific reason", () => {
    const v = validateQuery(HOSTILE_QUERY, clausesOf("estate"));
    expect(HOSTILE_QUERY).toBe("assertz(heir(mallory, hack))");
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.reason).toBe("unknown-predicate");
      expect(v.message).toContain("assertz/1");
    }
  });

  it("the solver is never reached for the hostile query", () => {
    const solver = vi.fn();
    const out = runQuery(HOSTILE_QUERY, clausesOf("estate"), solver as never);
    expect(out.stage).toBe("rejected");
    expect(solver).not.toHaveBeenCalled();
  });

  it("validateQuery and runQuery agree on every outcome", () => {
    const clauses = clausesOf("benefits");
    for (const q of ["", "   ", "eligible(dev, W)", "eligible(dev,", "nope(x)", "eligible(dev)", "x".repeat(600), "call(eligible(dev, W))"]) {
      const v = validateQuery(q, clauses);
      const out = runQuery(q, clauses);
      expect(out.stage === "executed", q).toBe(v.ok);
      if (!v.ok && out.stage === "rejected") {
        expect(out.reason).toBe(v.reason);
        expect(out.message).toBe(v.message);
      }
    }
  });

  it("a parse failure is reported as a syntax rejection", () => {
    expect("error" in parseQuery("eligible(dev,")).toBe(true);
    const v = validateQuery("eligible(dev,", clausesOf("benefits"));
    expect(!v.ok && v.reason).toBe("syntax");
  });
});

describe("what-if hints after a failure", () => {
  it("suggests a preset only when the query names something the edit is about", () => {
    const [estateIf] = program("estate").whatIfs;
    const [benefitsIf] = program("benefits").whatIfs;
    expect(mentions(benefitsIf, "eligible(dev, Why)")).toBe(true);
    expect(mentions(benefitsIf, "eligible(cleo, Why)")).toBe(false);
    expect(mentions(benefitsIf, "eligible(H, Why)")).toBe(false);
    expect(mentions(estateIf, "heir(susan, Basis)")).toBe(true);
    expect(mentions(estateIf, "heir(noah, Basis)")).toBe(false);
  });
  it("never counts the predicate name of the edited fact as a match", () => {
    const [benefitsIf] = program("benefits").whatIfs;
    expect(mentions(benefitsIf, "household(H, S, I)")).toBe(false);
  });
});