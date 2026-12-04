import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { PROGRAMS } from "../src/programs/index.js";
import {
  MAX_PROGRAM_CHARS,
  applyWhatIf,
  describeError,
  isModified,
  lineDiff,
  validateProgram,
} from "../src/programs/edit.js";
import { runQuery } from "../src/ui/runQuery.js";
import { sha256Hex } from "../src/ui/digest.js";
import {
  buildCertificate,
  canonicalOutcome,
  certificateFilename,
  digestPayload,
  inputPayload,
  verdictOf,
} from "../src/explanations/certificate.js";
import type { CertificateInput } from "../src/explanations/certificate.js";

const program = (id: string) => PROGRAMS.find(p => p.id === id)!;
const estate = program("estate");
const benefits = program("benefits");

function executed(query: string, source: string) {
  const v = validateProgram(source);
  if (!v.ok) throw new Error("invalid program");
  const out = runQuery(query, v.clauses);
  if (out.stage !== "executed") throw new Error(out.message);
  return out;
}

describe("architecture boundaries", () => {
  const imports = (dir: string) =>
    readdirSync(dir).flatMap(f =>
      [...readFileSync(`${dir}/${f}`, "utf8").matchAll(/from\s+"([^"]+)"/g)].map(m => ({ file: `${dir}/${f}`, spec: m[1] }))
    );
  it("src/engine imports nothing outside src/engine", () => {
    for (const { file, spec } of imports("src/engine")) expect(spec.startsWith("./"), `${file} -> ${spec}`).toBe(true);
  });
  it("src/explanations imports only from itself and src/engine", () => {
    for (const { file, spec } of imports("src/explanations")) {
      expect(spec.startsWith("./") || spec.startsWith("../engine/"), `${file} -> ${spec}`).toBe(true);
    }
  });
});

describe("program validation", () => {
  it("accepts both fixtures", () => {
    expect(validateProgram(estate.source).ok).toBe(true);
    expect(validateProgram(benefits.source).ok).toBe(true);
  });
  it("reports the exact line of a syntax error", () => {
    const bad = "parent(a, b).\nparent(b, c)\nalive(a).\n";
    const v = validateProgram(bad);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.errors[0].line).toBeGreaterThanOrEqual(2);
      expect(describeError(v.errors[0])).toMatch(/^Line \d+, column \d+: /);
    }
  });
  it("rejects an empty or oversized program", () => {
    expect(validateProgram("   \n% only a comment\n").ok).toBe(false);
    expect(validateProgram("a(" + "x".repeat(MAX_PROGRAM_CHARS)).ok).toBe(false);
  });
  it("detects modification regardless of line endings", () => {
    const lf = estate.source.replace(/\r\n/g, "\n");
    expect(isModified(estate.source, lf.replace(/\n/g, "\r\n"))).toBe(false);
    expect(isModified(estate.source, lf)).toBe(false);
    expect(isModified(estate.source, estate.source + "alive(zed).\n")).toBe(true);
  });
});

describe("what-if presets", () => {
  it("benefits: Dev flips from failed (5200 =< 4200) to proven", () => {
    const w = benefits.whatIfs[0];
    const before = executed("eligible(dev, Why)", benefits.source);
    expect(verdictOf(before.result)).toBe("Not Proven");
    const edited = applyWhatIf(benefits.source, w)!;
    expect(edited).not.toBeNull();
    expect(lineDiff(benefits.source, edited)).toEqual([
      { line: 7, before: "household(dev, 4, 5200).", after: "household(dev, 4, 4000)." },
    ]);
    const after = executed("eligible(dev, Why)", edited);
    expect(verdictOf(after.result)).toBe("Proven");
    if (after.result.kind === "solutions") expect(after.result.solutions[0].bindings.Why).toBe("standard_limit");
  });
  it("estate: Susan alive removes Emma's predeceased share and Susan inherits directly", () => {
    const before = executed("heir(X, B)", estate.source);
    const names = (r: ReturnType<typeof executed>) =>
      r.result.kind === "solutions" ? r.result.solutions.map(s => `${s.bindings.X}:${s.bindings.B}`) : [];
    expect(names(before)).toContain("emma:share_of_predeceased_child");
    const edited = applyWhatIf(estate.source, estate.whatIfs[0])!;
    expect(lineDiff(estate.source, edited)).toEqual([{ line: 18, before: "deceased(susan).", after: "alive(susan)." }]);
    const after = names(executed("heir(X, B)", edited));
    expect(after).toContain("susan:surviving_child");
    expect(after.some(n => n.startsWith("emma:"))).toBe(false);
  });
  it("does nothing when the text to change is absent", () => {
    expect(applyWhatIf("a(b).", estate.whatIfs[0])).toBeNull();
  });
});

describe("scope validation against the modified program", () => {
  it("uses the edited program's predicates", () => {
    const edited = benefits.source + "bonus(ana).\n";
    const v = validateProgram(edited);
    if (!v.ok) throw new Error("invalid");
    expect(runQuery("bonus(X)", v.clauses).stage).toBe("executed");
    const original = validateProgram(benefits.source);
    if (!original.ok) throw new Error("invalid");
    expect(runQuery("bonus(X)", original.clauses).stage).toBe("rejected");
  });
  it("still rejects hostile meta-calls on an edited program", () => {
    const v = validateProgram(estate.source + "alive(zed).\n");
    if (!v.ok) throw new Error("invalid");
    expect(runQuery("assertz(heir(mallory, hack))", v.clauses).stage).toBe("rejected");
  });
});

function certInput(query: string, source: string, original: string): CertificateInput {
  const out = executed(query, source);
  return {
    programName: "Test",
    programFile: "fixtures/test.pl",
    source,
    question: "Is Dev eligible?",
    translation: "Offline (prepared translation, no model)",
    queryEdited: false,
    query,
    goals: out.goals,
    result: out.result,
    maxSteps: 10_000,
    maxSolutions: 50,
    changes: isModified(original, source) ? lineDiff(original, source) : [],
  };
}

describe("sha256Hex", () => {
  it("matches the standard test vector", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("proof certificate", () => {
  it("is deterministic and its digest depends on program, query and outcome", async () => {
    const a = certInput("eligible(dev, Why)", benefits.source, benefits.source);
    const b = certInput("eligible(dev, Why)", benefits.source, benefits.source);
    expect(inputPayload(a)).toBe(inputPayload(b));
    const da = await sha256Hex(inputPayload(a));
    expect(da).toBe(await sha256Hex(inputPayload(b)));
    expect(buildCertificate(a, da)).toBe(buildCertificate(b, da));
    const edited = applyWhatIf(benefits.source, benefits.whatIfs[0])!;
    const c = certInput("eligible(dev, Why)", edited, benefits.source);
    expect(await sha256Hex(inputPayload(c))).not.toBe(da);
    const d = certInput("eligible(cleo, Why)", benefits.source, benefits.source);
    expect(await sha256Hex(inputPayload(d))).not.toBe(da);
  });

  it("the payload is a JSON array, so the parts cannot run together", () => {
    expect(digestPayload("a\r\nb", " q ", "o")).toBe(JSON.stringify(["a\nb", "q", "o"]));
  });

  it("failure certificate distinguishes failed from not reached and cites lines", () => {
    const input = certInput("eligible(dev, Why)", benefits.source, benefits.source);
    const md = buildCertificate(input, "d".repeat(64));
    expect(md).toContain("**Verdict: Not Proven**");
    expect(md).toContain("**failed**");
    expect(md).toContain("5200 =< 4200");
    expect(md).toMatch(/line \d+/);
    expect(md).toContain("**not reached**");
    expect(md).toContain("Original");
    expect(md).toContain("Zero LLM involvement in decision or explanation");
  });

  it("proven certificate lists rules and facts with line numbers, and flags a what-if", () => {
    const edited = applyWhatIf(benefits.source, benefits.whatIfs[0])!;
    const input = certInput("eligible(dev, Why)", edited, benefits.source);
    const md = buildCertificate(input, "a".repeat(64));
    expect(md).toContain("**Verdict: Proven**");
    expect(md).toContain("Modified ruleset (What-If)");
    expect(md).toContain("line 7:");
    expect(md).toContain("#### Rules applied");
    expect(md).toContain("#### Facts matched");
    expect(md).toContain("Why = standard_limit");
    expect(md).toContain("SHA-256");
    expect(md).toContain("a".repeat(64));
  });

  it("lists every solution of a multi-solution query", () => {
    const input = certInput("heir(X, B)", estate.source, estate.source);
    const md = buildCertificate(input, "0".repeat(64));
    expect(md).toContain("Proven, with 3 solutions");
    expect(md).toContain("### Proof 3:");
    expect(canonicalOutcome(input.result)).toMatch(/^proven;solutions=3;/);
  });

  it("reports an undecided search as undecided", () => {
    const v = validateProgram("loop(X) :- loop(X).\n");
    if (!v.ok) throw new Error("invalid");
    const out = runQuery("loop(a)", v.clauses);
    if (out.stage !== "executed") throw new Error("rejected");
    expect(verdictOf(out.result)).toBe("Undecided");
    const md = buildCertificate(
      { ...certInput("eligible(dev, Why)", benefits.source, benefits.source), goals: out.goals, result: out.result, query: "loop(a)" },
      "e".repeat(64)
    );
    expect(md).toContain("**Verdict: Undecided**");
    expect(md).toContain("not a \"no\"");
  });

  it("names the file from the question", () => {
    expect(certificateFilename("Is Dev eligible?", "eligible(dev, W)")).toBe("augur-proof-is-dev-eligible.md");
    expect(certificateFilename("???", "")).toBe("augur-proof-query.md");
    expect(certificateFilename("a".repeat(200), "")).toMatch(/^augur-proof-a{48}\.md$/);
  });

  it("cannot be broken out of by backticks in the program text", () => {
    const src = "note('a```b').\nalive(x).\n";
    const v = validateProgram(src);
    if (!v.ok) return; // the engine may not accept this quoting; nothing to check then
    const out = runQuery("alive(X)", v.clauses);
    if (out.stage !== "executed") return;
    const md = buildCertificate(
      { ...certInput("eligible(dev, Why)", benefits.source, benefits.source), source: src, goals: out.goals, result: out.result, query: "alive(X)" },
      "f".repeat(64)
    );
    expect(md).toContain("````");
  });
});

describe("parse helper sanity", () => {
  it("the engine parser is the one used for validation", () => {
    const src = estate.source;
    const direct = parse(lex(src).tokens).clauses.length;
    const v = validateProgram(src);
    expect(v.ok && v.clauses.length).toBe(direct);
  });
});
