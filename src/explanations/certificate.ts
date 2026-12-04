import type { Term } from "../engine/terms.js";
import { displayTerm } from "../engine/terms.js";
import type { SolveResult } from "../engine/resolve.js";
import { summarize } from "./summary.js";
import type { DecisionSummary, Reason } from "./summary.js";

// A proof certificate: a plain Markdown record of one approved query, the program it
// ran against and what the solver concluded. It is built only from the solver's
// result. Nothing here calls a model, a clock or the network, so the same inputs
// always give the same text.
export type CertificateInput = {
  programName: string;
  programFile: string;
  // The source the solver actually ran on.
  source: string;
  question: string;
  // "Offline" or "Live: Google Gemini (model gemini-3.5-flash)".
  translation: string;
  // True when the reviewer changed the translated query before approving it.
  queryEdited: boolean;
  query: string;
  goals: Term[];
  result: SolveResult;
  maxSteps: number;
  maxSolutions: number;
  // Lines that differ from the fixture, empty when the program is unmodified.
  changes: Array<{ line: number; before: string | null; after: string | null }>;
};

export type Verdict = "Proven" | "Not Proven" | "Undecided";

export function verdictOf(result: SolveResult): Verdict {
  if (result.kind === "limit") return "Undecided";
  return result.solutions.length > 0 ? "Proven" : "Not Proven";
}

// The outcome as a fixed, ordered string. Bindings are sorted by variable name and
// every solution lists its own step count.
export function canonicalOutcome(result: SolveResult): string {
  if (result.kind === "limit") {
    return `undecided;steps=${result.stepsUsed};solutions=${result.solutions.length}`;
  }
  if (result.solutions.length === 0) return "not-proven;solutions=0";
  const rows = result.solutions.map((s, i) => {
    const binds = Object.keys(s.bindings)
      .sort()
      .map(k => `${k}=${s.bindings[k]}`)
      .join(",");
    return `#${i + 1}[${binds}]proved=${s.proved.map(displayTerm).join(",")};steps=${s.steps.length}`;
  });
  return `proven;solutions=${result.solutions.length}${result.truncated ? "+" : ""};${rows.join(";")}`;
}

// What gets hashed. A JSON array keeps the three parts unambiguous, which plain
// concatenation would not.
export function digestPayload(source: string, query: string, outcome: string): string {
  return JSON.stringify([source.replace(/\r\n?/g, "\n"), query.trim(), outcome]);
}

export function inputPayload(input: CertificateInput): string {
  return digestPayload(input.source, input.query, canonicalOutcome(input.result));
}

export function certificateFilename(question: string, query: string): string {
  const base = (question.trim() || query)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return `augur-proof-${base || "query"}.md`;
}

const TAG: Record<Reason["status"], string> = {
  proved: "proved",
  failed: "failed",
  "head-mismatch": "head does not match",
  "not-reached": "not reached",
  stopped: "stopped",
};

function reasonLines(reasons: Reason[], depth = 0): string[] {
  const out: string[] = [];
  for (const r of reasons) {
    out.push(`${"  ".repeat(depth)}- **${TAG[r.status]}**: ${oneLine(r.text)}`);
    if (r.details && r.details.length > 0) out.push(...reasonLines(r.details, depth + 1));
  }
  return out;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// The question is free text from the user. Escape what Markdown or HTML would act on.
function escapeInline(text: string): string {
  return oneLine(text)
    .replace(/[\\`*_[\]]/g, m => `\\${m}`)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function section(title: string, reasons: Reason[]): string[] {
  return reasons.length === 0 ? [] : [`#### ${title}`, "", ...reasonLines(reasons), ""];
}

function evidence(s: DecisionSummary): string[] {
  return [
    ...section("Rules applied", s.rules),
    ...section("Facts matched", s.facts),
    ...section("Comparisons that held", s.comparisons),
  ];
}

function fence(text: string): string[] {
  // A fence longer than any backtick run inside the text cannot be closed early.
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map(m => m.length));
  const ticks = "`".repeat(longest + 1);
  return [ticks, text.replace(/\s+$/, ""), ticks];
}

function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(m => m.length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${text.replace(/\n/g, " ")}${ticks}`;
}

export function buildCertificate(input: CertificateInput, digest: string): string {
  const verdict = verdictOf(input.result);
  const modified = input.changes.length > 0;
  const lines: string[] = [];
  lines.push("# AUGUR proof certificate", "");
  lines.push(`**Verdict: ${verdict}**`, "");
  lines.push("## Question and translation", "");
  lines.push(`- Original question: ${escapeInline(input.question) || "(none)"}`);
  lines.push(`- Translation mode: ${input.translation}`);
  lines.push(`- Approved logical query: ${code(input.query)}`);
  lines.push(
    `- Query approval: ${input.queryEdited ? "edited by the reviewer, then approved" : "approved as translated"}`
  );
  lines.push("");
  lines.push("## Program", "");
  lines.push(`- Program: ${input.programName} (${input.programFile})`);
  lines.push(`- Version: ${modified ? "**Modified ruleset (What-If)**" : "Original"}`);
  if (modified) {
    lines.push("- Changes from the original:");
    for (const c of input.changes) {
      lines.push(
        `  - line ${c.line}: ${c.before === null ? "(added)" : code(c.before)} \u2192 ${c.after === null ? "(removed)" : code(c.after)}`
      );
    }
  }
  lines.push("");
  lines.push("## Deterministic outcome", "");
  const r = input.result;
  if (r.kind === "limit") {
    lines.push(`- Verdict: Undecided. The search stopped at the ${input.maxSteps}-step limit after ${r.stepsUsed} steps.`);
    lines.push("- This is not a \"no\". The engine did not finish.");
  } else if (r.solutions.length === 0) {
    lines.push("- Verdict: Not Proven. The search finished and no derivation exists.");
  } else {
    const n = r.solutions.length;
    lines.push(`- Verdict: Proven, with ${n}${r.truncated ? "+" : ""} ${n === 1 ? "solution" : "solutions"}.`);
    if (r.truncated) lines.push(`- The search stopped at the ${input.maxSolutions}-solution cap. More may exist.`);
  }
  if (r.kind === "solutions" && r.solutions.length > 0) {
    r.solutions.forEach((s, i) => {
      const binds = Object.entries(s.bindings).map(([k, v]) => `${k} = ${v}`);
      lines.push(
        `- Solution ${i + 1}: ${binds.length > 0 ? binds.join(", ") : "holds (no variables)"} \u00b7 ${s.steps.length} steps`
      );
    });
  }
  lines.push("");
  lines.push("## Evidence from the source", "");
  const opts = { goals: input.goals, result: r, maxSteps: input.maxSteps, maxSolutions: input.maxSolutions };
  if (r.kind === "solutions" && r.solutions.length > 0) {
    r.solutions.forEach((_s, i) => {
      const s = summarize({ ...opts, solutionIndex: i });
      lines.push(`### Proof ${i + 1}: ${s.headline.replace(/^Proven: /, "")}`, "");
      lines.push(...evidence(s));
      for (const n of s.notes) lines.push(`> ${oneLine(n)}`, "");
    });
  } else {
    const s = summarize({ ...opts, solutionIndex: 0 });
    lines.push(`### ${s.headline}`, "");
    lines.push(oneLine(s.meaning), "");
    lines.push(...section("Clauses tried", s.rules));
    lines.push(...section("Where the search stopped", s.blocks));
    for (const n of s.notes) lines.push(`> ${oneLine(n)}`, "");
    lines.push(
      "Status words: **failed** means a goal or comparison was evaluated and did not hold. **not reached** means a goal was never evaluated because an earlier condition of the same rule had already failed.",
      ""
    );
  }
  lines.push("## Reproducibility digest", "");
  lines.push(`- Algorithm: SHA-256`);
  lines.push(`- Digest: \`${digest}\``);
  lines.push(
    "- Input: `JSON.stringify([programSource, approvedQuery, canonicalOutcome])`, with the program source using LF line endings. Both inputs are reproduced below."
  );
  lines.push("- Verification: Zero LLM involvement in decision or explanation. The solver is deterministic Prolog resolution, and this text is generated from its result.");
  lines.push("");
  lines.push("### Canonical outcome", "");
  lines.push(...fence(canonicalOutcome(r)), "");
  lines.push(`### Program source${modified ? " (modified)" : ""}`, "");
  lines.push(...fence(input.source.replace(/\r\n?/g, "\n")), "");
  return lines.join("\n");
}
