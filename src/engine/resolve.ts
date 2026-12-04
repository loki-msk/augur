import type { Clause, Solution, Step, Substitution, Term } from "./terms.js";
import { applySubst, termToString } from "./terms.js";
import { unify } from "./unify.js";

export type SolveResult =
  | { kind: "solutions"; solutions: Solution[]; failureTrace?: Step[] }
  | { kind: "limit"; stepsUsed: number };

type Goal = { term: Term; depth: number };

// One alternative state of the search. Frames are immutable once pushed.
type Frame = { goals: Goal[]; subst: Substitution; steps: Step[] };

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
  // The longest dead end seen, kept so a failed query can still show its proof attempt.
  let failureTrace: Step[] = [];

  const stack: Frame[] = [
    {
      goals: query.map(term => ({ term, depth: 0 })),
      subst: new Map(),
      steps: [],
    },
  ];

  while (stack.length > 0) {
    const frame = stack.pop()!;

    // All goals proved: emit a solution with query-variable bindings only.
    if (frame.goals.length === 0) {
      const bindings: Record<string, string> = {};
      for (const [name, v] of queryVars) {
        bindings[name] = termToString(applySubst(v, frame.subst));
      }
      solutions.push({ bindings, steps: frame.steps });
      if (solutions.length >= opts.maxSolutions) {
        return { kind: "solutions", solutions };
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
        if (steps >= opts.maxSteps) return { kind: "limit", stepsUsed: steps };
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
            steps: [
              ...frame.steps,
              { depth: current.depth, goal, clause: null, result: "builtin" },
            ],
          });
        } else {
          const trace = [
            ...frame.steps,
            { depth: current.depth, goal, clause: null, result: "fail" as const },
          ];
          if (trace.length > failureTrace.length) failureTrace = trace;
        }
        continue;
      }
    }

    // User-defined predicates
    const f = functorOf(goal);
    if (f === null) continue; // numbers and variables are not callable

    // Failures seen so far. Each child keeps the failures that happened before
    // the clause it matched, so the trace shows this branch's real attempts.
    const failSteps: Step[] = [];
    const children: Frame[] = [];

    for (const clause of program) {
      const cf = functorOf(clause.head);
      if (cf === null || cf.name !== f.name || cf.arity !== f.arity) continue;

      if (steps >= opts.maxSteps) return { kind: "limit", stepsUsed: steps };
      steps++;

      const renamed = renameClause(clause);
      const next = unify(goal, renamed.head, frame.subst);
      if (next === null) {
        failSteps.push({ depth: current.depth, goal, clause, result: "fail" });
        continue;
      }
      children.push({
        goals: [
          ...renamed.body.map(term => ({ term, depth: current.depth + 1 })),
          ...rest,
        ],
        subst: next,
        steps: [
          ...frame.steps,
          ...failSteps,
          { depth: current.depth, goal, clause, result: "match" },
        ],
      });
    }

    if (children.length === 0) {
      const trace = [...frame.steps, ...failSteps];
      if (trace.length > failureTrace.length) failureTrace = trace;
    }

    // Push in reverse so the first clause is popped first (req 3.1).
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return solutions.length === 0
    ? { kind: "solutions", solutions, failureTrace }
    : { kind: "solutions", solutions };
}
