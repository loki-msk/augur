import type { Clause, Solution, Step, Term } from "../engine/terms.js";
import { displayTerm } from "../engine/terms.js";
import type { SolveResult } from "../engine/resolve.js";

// A deterministic decision summary built only from the solver's result. It never
// calls a model and never states a fact the trace does not contain.
//
// Every reason carries a status so the reader can tell these apart:
//   proved         a goal that was evaluated and held
//   failed         a goal or comparison that was evaluated and did not hold
//   head-mismatch  a clause that was tried and whose head did not match the goal
//   not-reached    a body goal that was never evaluated because an earlier one failed
//   stopped        the search ended at the step limit before reaching a conclusion
export type ReasonStatus = "proved" | "failed" | "head-mismatch" | "not-reached" | "stopped";

export type Reason = {
  status: ReasonStatus;
  text: string;
  // Source lines of the clause behind this reason, when there is one.
  line?: number;
  endLine?: number;
  // The solver step to select in the proof tree.
  stepId?: number;
  // What happened inside this clause (failure only).
  details?: Reason[];
};

export type DecisionSummary = {
  outcome: "proven" | "not-proven" | "incomplete";
  headline: string;
  // One sentence on what the outcome means.
  meaning: string;
  rules: Reason[]; // rules applied (success) or entered (failure)
  facts: Reason[]; // facts matched (success only)
  comparisons: Reason[]; // built-ins that held (success)
  blocks: Reason[]; // why it failed, in the order the search met each block (failure)
  notes: string[];
};

export type SummaryInput = {
  goals: Term[];
  result: SolveResult;
  solutionIndex: number;
  maxSteps: number;
  maxSolutions: number;
};

function show(terms: Term[]): string {
  return terms.map(displayTerm).join(", ");
}

function clauseLines(clause: Clause): { line: number; endLine: number } {
  return { line: clause.source.line, endLine: clause.source.endLine ?? clause.source.line };
}

function lineLabel(clause: Clause): string {
  const { line, endLine } = clauseLines(clause);
  return endLine > line ? `lines ${line}-${endLine}` : `line ${line}`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function empty(outcome: DecisionSummary["outcome"], headline: string, meaning: string): DecisionSummary {
  return { outcome, headline, meaning, rules: [], facts: [], comparisons: [], blocks: [], notes: [] };
}

export function summarize(input: SummaryInput): DecisionSummary {
  const { goals, result } = input;
  const query = show(goals);

  if (result.kind === "limit") {
    const s = empty(
      "incomplete",
      `Undecided: ${query}`,
      `The search stopped after ${result.stepsUsed} steps, the configured limit. This is not a "no". The engine did not finish, so it has not shown that the query holds or that it fails.`
    );
    s.blocks.push({
      status: "stopped",
      text: `Execution limit of ${input.maxSteps} steps reached.`,
    });
    if (result.solutions.length > 0) {
      s.notes.push(
        `${plural(result.solutions.length, "solution was", "solutions were")} found before the limit. The list is partial and the search may not terminate.`
      );
    }
    return s;
  }

  if (result.solutions.length > 0) {
    const solution = result.solutions[Math.min(input.solutionIndex, result.solutions.length - 1)];
    return summarizeSuccess(solution, result.truncated === true, input);
  }
  return summarizeFailure(input, result);
}

function summarizeSuccess(solution: Solution, truncated: boolean, input: SummaryInput): DecisionSummary {
  const s = empty(
    "proven",
    `Proven: ${show(solution.proved)}`,
    "The engine derived this from the program's facts and rules. Each item below is a step in that derivation."
  );
  let failedAttempts = 0;
  for (const step of solution.steps) {
    if (step.result === "fail") {
      failedAttempts++;
      continue;
    }
    if (step.result === "builtin") {
      s.comparisons.push({
        status: "proved",
        text: `${displayTerm(step.goal)} holds.`,
        stepId: step.id,
      });
      continue;
    }
    if (step.clause === null) continue;
    const c = step.clause;
    const where = clauseLines(c);
    if (c.body.length === 0) {
      s.facts.push({
        status: "proved",
        text: `${c.source.text} (${lineLabel(c)})`,
        ...where,
        stepId: step.id,
      });
    } else {
      s.rules.push({
        status: "proved",
        text: `${c.source.text} (${lineLabel(c)}) applied to ${displayTerm(step.goal)}. Its conditions: ${show(c.body)}.`,
        ...where,
        stepId: step.id,
      });
    }
  }
  if (failedAttempts > 0) {
    s.notes.push(
      `${plural(failedAttempts, "clause was", "clauses were")} tried and did not match on the way to this proof. They are leaves marked failed in the proof tree.`
    );
  }
  if (truncated) {
    s.notes.push(
      `The search stopped at the ${input.maxSolutions}-solution cap. More solutions may exist.`
    );
  }
  return s;
}

function summarizeFailure(
  input: SummaryInput,
  result: Extract<SolveResult, { kind: "solutions" }>
): DecisionSummary {
  const query = show(input.goals);
  const s = empty(
    "not-proven",
    `Not proven: ${query}`,
    "The search finished and no derivation exists. Each clause the engine tried for the query is listed with what happened to it."
  );
  const deadEnds = result.deadEnds ?? [];

  // A clause attempt is identified by its source line and the goal it was tried on.
  const keyOf = (st: Step): string =>
    st.clause === null ? `builtin|${displayTerm(st.goal)}` : `${st.clause.source.line}|${displayTerm(st.goal)}`;

  type Group = { details: Reason[]; notReached: Set<string> };
  const groups = new Map<string, Group>();
  const groupFor = (key: string): Group => {
    let g = groups.get(key);
    if (g === undefined) {
      g = { details: [], notReached: new Set() };
      groups.set(key, g);
    }
    return g;
  };

  for (const path of deadEnds) {
    if (path.length === 0) continue;
    const byId = new Map<number, Step>();
    for (const st of path) byId.set(st.id, st);

    // The dead end is the trailing fail steps (one per clause tried for the
    // blocked goal) or a single failed built-in.
    let i = path.length - 1;
    while (i > 0 && path[i - 1].result === "fail" && sameGoalAttempt(path[i - 1], path[i])) i--;
    const tail = path.slice(i);
    const blocked = tail[0];

    // The top-level step this dead end sits under.
    let root: Step = blocked;
    for (let cur: Step | undefined = blocked; cur !== undefined; ) {
      root = cur;
      cur = cur.parent === null ? undefined : byId.get(cur.parent);
    }
    const group = groupFor(keyOf(root));
    const goalText = displayTerm(blocked.goal);

    if (blocked.clause === null) {
      group.details.push({
        status: "failed",
        text: `The comparison ${goalText} is false.`,
        stepId: blocked.id,
      });
    } else if (blocked.parent !== null) {
      const tried = tail.filter(t => t.clause !== null);
      const listed = tried
        .slice(0, 3)
        .map(t => `${t.clause!.source.text} (${lineLabel(t.clause!)})`)
        .join("; ");
      const more = tried.length > 3 ? `; and ${tried.length - 3} more` : "";
      group.details.push({
        status: "failed",
        text: `${goalText} cannot be proved: no clause matches. Tried ${listed}${more}.`,
        stepId: blocked.id,
      });
    }

    // Body goals after the blocked one in its parent clause were never evaluated.
    if (blocked.parent !== null) {
      const parent = byId.get(blocked.parent);
      if (parent?.clause) {
        let solvedBefore = 0;
        for (const st of path) {
          if (st.parent === blocked.parent && st.id !== blocked.id && st.result !== "fail") {
            solvedBefore++;
          }
        }
        for (const g of parent.clause.body.slice(solvedBefore + 1)) {
          group.notReached.add(displayTerm(g));
        }
      }
    }
  }

  const rendered = new Set<string>();
  for (const attempt of result.topAttempts ?? []) {
    const c = attempt.clause;
    if (c === null) continue;
    const key = keyOf(attempt);
    if (rendered.has(key)) continue;
    rendered.add(key);
    const where = clauseLines(c);
    const goal = displayTerm(attempt.goal);
    if (attempt.result === "fail") {
      s.rules.push({
        status: "head-mismatch",
        text: `${c.source.text} (${lineLabel(c)}): its head does not match ${goal}, so it was not applied.`,
        ...where,
        stepId: attempt.id,
      });
      continue;
    }
    const g = groups.get(key);
    const details: Reason[] = [];
    if (g) {
      for (const d of g.details) if (!details.some(x => x.text === d.text)) details.push(d);
      for (const text of g.notReached) {
        details.push({
          status: "not-reached",
          text: `${text} was not evaluated, because an earlier condition of this rule had already failed.`,
        });
      }
    }
    s.rules.push({
      status: g ? "failed" : "proved",
      text: g
        ? `${c.source.text} (${lineLabel(c)}) matched ${goal}, but its conditions did not all hold.`
        : `${c.source.text} (${lineLabel(c)}) matched ${goal} and its conditions held, but a later goal in the query failed.`,
      ...where,
      stepId: attempt.id,
      details,
    });
  }
  // A failed built-in directly in the query has no clause to list.
  for (const [key, g] of groups) {
    if (key.startsWith("builtin|")) for (const d of g.details) s.blocks.push(d);
  }

  if (result.deadEndsTruncated) {
    s.notes.push("More dead ends exist than are listed. Only the first 50 the search reached were recorded.");
  }
  return s;
}
// Consecutive fail steps belong to one blocked goal when they share goal text and parent.
function sameGoalAttempt(a: Step, b: Step): boolean {
  return a.parent === b.parent && a.depth === b.depth && displayTerm(a.goal) === displayTerm(b.goal);
}
