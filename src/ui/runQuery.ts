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
export type RunOutcome =
  | { stage: "rejected"; reason: "empty" | "too-long" | "syntax" | "unknown-predicate"; message: string }
  | { stage: "executed"; goals: Term[]; result: SolveResult };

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
  if (queryText.trim() === "") {
    return { stage: "rejected", reason: "empty", message: "Enter a query first." };
  }
  if (queryText.length > MAX_QUERY_CHARS) {
    return {
      stage: "rejected",
      reason: "too-long",
      message: `A query is limited to ${MAX_QUERY_CHARS} characters.`,
    };
  }
  const parsed = parseQuery(queryText);
  if ("error" in parsed) {
    return { stage: "rejected", reason: "syntax", message: parsed.error };
  }
  const check = checkQuery(parsed.goals, program);
  if (!check.ok) {
    return { stage: "rejected", reason: "unknown-predicate", message: check.message };
  }
  return { stage: "executed", goals: parsed.goals, result: solver(program, parsed.goals, opts) };
}
