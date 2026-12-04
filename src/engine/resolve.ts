import type { Clause, Solution, Step, Substitution, Term } from "./terms.js";
import { TermTooLarge, applySubst, termToString } from "./terms.js";
import { unify } from "./unify.js";

// Three distinct outcomes, never conflated:
//   solutions, non-empty   success. `truncated` means the maxSolutions cap ended
//                          the search while alternatives remained.
//   solutions, empty       logical failure: the search finished and found nothing.
//   limit                  incomplete: maxSteps was reached before a conclusion.
//                          Solutions found before that point are kept, but they
//                          are not a complete answer.
export type SolveResult =
  | {
      kind: "solutions";
      solutions: Solution[];
      truncated?: boolean;
      // Only when there are no solutions: the longest dead end, and up to
      // MAX_DEAD_ENDS dead ends in the order the search reached them.
      failureTrace?: Step[];
      deadEnds?: Step[][];
      // Every clause tried against a top-level query goal, in order: matches and
      // head mismatches. Lists clauses that never appear on a dead-end path.
      topAttempts?: Step[];
      deadEndsTruncated?: boolean;
    }
  | { kind: "limit"; stepsUsed: number; solutions: Solution[] };

export const MAX_DEAD_ENDS = 50;
const MAX_TOP_ATTEMPTS = 200;

type Goal = { term: Term; depth: number; parent: number | null };

// The steps taken so far form a persistent linked list, so extending a path is
// O(1) instead of copying every earlier step.
type Path = { step: Step; prev: Path | null; len: number } | null;

// One alternative state of the search. Frames are immutable once pushed.
type Frame = { goals: Goal[]; subst: Substitution; path: Path };

function extend(path: Path, step: Step): Path {
  return { step, prev: path, len: (path?.len ?? 0) + 1 };
}

function materialize(path: Path): Step[] {
  const out: Step[] = [];
  for (let p = path; p !== null; p = p.prev) out.push(p.step);
  return out.reverse();
}

const COMPARISONS: Record<string, (a: number, b: number) => boolean> = {
  "<": (a, b) => a < b,
  ">": (a, b) => a > b,
  "=<": (a, b) => a <= b,
  ">=": (a, b) => a >= b,
};

function functorOf(t: Term): { name: string; arity: number } | null {
  if (t.kind === "atom") return { name: t.name, arity: 0 };
  if (t.kind === "compound") return { name: t.name, arity: t.args.length };
  return null;
}

function collectVars(t: Term, out: Map<string, Term>): void {
  if (t.kind === "var") {
    if (!out.has(t.name)) out.set(t.name, t);
  } else if (t.kind === "compound") {
    for (const a of t.args) collectVars(a, out);
  }
}

function maxVarId(t: Term): number {
  if (t.kind === "var") return t.id;
  if (t.kind === "compound") return t.args.reduce((m, a) => Math.max(m, maxVarId(a)), -1);
  return -1;
}

export function solve(
  program: Clause[],
  query: Term[],
  opts: { maxSteps: number; maxSolutions: number }
): SolveResult {
  // Query variables, in first-appearance order (bindings report only these).
  const queryVars = new Map<string, Term>();
  for (const g of query) collectVars(g, queryVars);

  // Fresh ids are minted only here, starting above any id in the query.
  let nextId = query.reduce((m, g) => Math.max(m, maxVarId(g)), -1) + 1;

  function renameClause(clause: Clause): { head: Term; body: Term[] } {
    const mapping = new Map<number, Term>();
    const rename = (t: Term): Term => {
      if (t.kind === "var") {
        let v = mapping.get(t.id);
        if (v === undefined) {
          v = { kind: "var", name: t.name, id: nextId++ };
          mapping.set(t.id, v);
        }
        return v;
      }
      if (t.kind === "compound") {
        return { kind: "compound", name: t.name, args: t.args.map(rename) };
      }
      return t;
    };
    return { head: rename(clause.head), body: clause.body.map(rename) };
  }

  const solutions: Solution[] = [];
  let steps = 0;
  let nextStepId = 0;
  const mk = (
    goal: Goal,
    term: Term,
    clause: Clause | null,
    result: Step["result"]
  ): Step => ({
    id: nextStepId++,
    parent: goal.parent,
    depth: goal.depth,
    goal: term,
    clause,
    result,
  });

  // The longest dead end seen, kept so a failed query can still show its proof attempt.
  let longest: Path = null;
  const deadEnds: Path[] = [];
  let deadEndsTruncated = false;
  const topAttempts: Step[] = [];
  const noteTop = (step: Step) => {
    if (step.parent === null && topAttempts.length < MAX_TOP_ATTEMPTS) topAttempts.push(step);
  };
  const noteDeadEnd = (path: Path) => {
    if ((path?.len ?? 0) > (longest?.len ?? 0)) longest = path;
    if (deadEnds.length < MAX_DEAD_ENDS) deadEnds.push(path);
    else deadEndsTruncated = true;
  };

  const stack: Frame[] = [
    {
      goals: query.map(term => ({ term, depth: 0, parent: null })),
      subst: new Map(),
      path: null,
    },
  ];

  try {
  while (stack.length > 0) {
    const frame = stack.pop()!;

    // All goals proved: emit a solution with query-variable bindings only.
    if (frame.goals.length === 0) {
      const bindings: Record<string, string> = {};
      for (const [name, v] of queryVars) {
        // defineProperty, because `bindings["__proto__"] = ...` is silently ignored.
        Object.defineProperty(bindings, name, {
          value: termToString(applySubst(v, frame.subst)),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      solutions.push({
        bindings,
        proved: query.map(g => applySubst(g, frame.subst)),
        steps: materialize(frame.path),
      });
      if (solutions.length >= opts.maxSolutions) {
        return stack.length > 0
          ? { kind: "solutions", solutions, truncated: true }
          : { kind: "solutions", solutions };
      }
      continue;
    }

    const [current, ...rest] = frame.goals;
    const goal = applySubst(current.term, frame.subst);

    // Built-ins
    if (goal.kind === "compound" && goal.args.length === 2) {
      const isEq = goal.name === "=";
      const cmp = COMPARISONS[goal.name];
      if (isEq || cmp) {
        if (steps >= opts.maxSteps) return { kind: "limit", stepsUsed: steps, solutions };
        steps++;
        let next: Substitution | null = null;
        if (isEq) {
          next = unify(goal.args[0], goal.args[1], frame.subst);
        } else {
          const [l, r] = goal.args;
          if (l.kind === "num" && r.kind === "num" && cmp(l.value, r.value)) {
            next = frame.subst;
          }
        }
        if (next !== null) {
          stack.push({
            goals: rest,
            subst: next,
            path: extend(frame.path, mk(current, goal, null, "builtin")),
          });
        } else {
          noteDeadEnd(extend(frame.path, mk(current, goal, null, "fail")));
        }
        continue;
      }
    }

    // User-defined predicates
    const f = functorOf(goal);
    if (f === null) continue; // numbers and variables are not callable

    // Failures seen so far. Each child keeps the failures that happened before
    // the clause it matched, so the trace shows this branch's real attempts.
    let failPath: Path = frame.path;
    const children: Frame[] = [];

    for (const clause of program) {
      const cf = functorOf(clause.head);
      if (cf === null || cf.name !== f.name || cf.arity !== f.arity) continue;
      if (steps >= opts.maxSteps) return { kind: "limit", stepsUsed: steps, solutions };
      steps++;
      const renamed = renameClause(clause);
      const next = unify(goal, renamed.head, frame.subst);
      if (next === null) {
        const failed = mk(current, goal, clause, "fail");
        noteTop(failed);
        failPath = extend(failPath, failed);
        continue;
      }
      const matched = mk(current, goal, clause, "match");
      noteTop(matched);
      children.push({
        goals: [
          ...renamed.body.map(term => ({ term, depth: current.depth + 1, parent: matched.id })),
          ...rest,
        ],
        subst: next,
        path: extend(failPath, matched),
      });
    }

    if (children.length === 0) noteDeadEnd(failPath);

    // Push in reverse so the first clause is popped first (req 3.1).
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  } catch (e) {
    // A term that would expand past the size budget is treated like the step limit:
    // the search did not finish, so it is reported as incomplete, never as a "no".
    if (e instanceof TermTooLarge) return { kind: "limit", stepsUsed: steps, solutions };
    throw e;
  }
  if (solutions.length > 0) return { kind: "solutions", solutions };
  return {
    kind: "solutions",
    solutions,
    failureTrace: materialize(longest),
    deadEnds: deadEnds.map(materialize),
    topAttempts,
    ...(deadEndsTruncated ? { deadEndsTruncated } : {}),
  };
}
