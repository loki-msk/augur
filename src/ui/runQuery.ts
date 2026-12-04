import type { Clause, Term } from "../engine/terms.js";
import { solve } from "../engine/resolve.js";
import type { SolveResult } from "../engine/resolve.js";
import { checkQuery } from "./queryCheck.js";
import { parseQuery } from "./parseQuery.js";

export const DEFAULT_MAX_STEPS = 10_000;
export const MAX_SOLUTIONS = 50;
// A query longer than this is not something the translator should produce. It is
// refused before parsing so a pasted or hostile string cannot make the parser work hard.
export const MAX_QUERY_CHARS = 500;

// The path from query text to solver. The solver is reached only through the
// `executed` outcome, which requires the text to parse and every goal to call a
// predicate the program defines (or an allowed comparison). Editing the text
// means calling this again, so an earlier result never carries over to a new query.
type Rejected = { stage: "rejected"; reason: "empty" | "too-long" | "syntax" | "unknown-predicate"; message: string };
export type RunOutcome = Rejected | { stage: "executed"; goals: Term[]; result: SolveResult };
export type Validation = { ok: true; goals: Term[] } | ({ ok: false } & Omit<Rejected, "stage">);

// Every check a query must pass before the solver may see it. It never runs the
// solver. The approval screen shows this result live, and runQuery applies the same
// function, so what the reviewer sees is exactly what the gateway enforces.
export function validateQuery(queryText: string, program: Clause[]): Validation {
  if (queryText.trim() === "") {
    return { ok: false, reason: "empty", message: "Enter a query first." };
  }
  if (queryText.length > MAX_QUERY_CHARS) {
    return { ok: false, reason: "too-long", message: `A query is limited to ${MAX_QUERY_CHARS} characters.` };
  }
  const parsed = parseQuery(queryText);
  if ("error" in parsed) {
    return { ok: false, reason: "syntax", message: parsed.error };
  }
  const check = checkQuery(parsed.goals, program);
  if (!check.ok) {
    return { ok: false, reason: "unknown-predicate", message: check.message };
  }
  return { ok: true, goals: parsed.goals };
}

export function runQuery(
  queryText: string,
  program: Clause[],
  // Injected so tests can prove the solver is not reached for rejected queries.
  solver: typeof solve = solve,
  opts: { maxSteps: number; maxSolutions: number } = {
    maxSteps: DEFAULT_MAX_STEPS,
    maxSolutions: MAX_SOLUTIONS,
  }
): RunOutcome {
  const v = validateQuery(queryText, program);
  if (!v.ok) return { stage: "rejected", reason: v.reason, message: v.message };
  return { stage: "executed", goals: v.goals, result: solver(program, v.goals, opts) };
}