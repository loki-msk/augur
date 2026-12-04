import type { Term } from "../engine/terms.js";
import { applySubst, displayTerm } from "../engine/terms.js";
import type { TraceNode } from "../engine/trace.js";
import { unify } from "../engine/unify.js";

// Collect variables by id, with the goal's variables before the clause's. The
// goal's names are the ones the reader has been following, so they win when a
// clause happens to reuse a name.
function collectVars(term: Term, out: Term[]): void {
  if (term.kind === "var") {
    if (!out.some(v => v.kind === "var" && v.id === term.id)) out.push(term);
  } else if (term.kind === "compound") {
    for (const arg of term.args) collectVars(arg, out);
  }
}

function maxVarId(term: Term): number {
  if (term.kind === "var") return term.id;
  if (term.kind === "compound") return term.args.reduce((m, a) => Math.max(m, maxVarId(a)), -1);
  return -1;
}

function shiftVars(term: Term, offset: number): Term {
  if (term.kind === "var") return { ...term, id: term.id + offset };
  if (term.kind === "compound") {
    return { ...term, args: term.args.map(a => shiftVars(a, offset)) };
  }
  return term;
}

export type Binding = { name: string; value: string };

function bindingPairs(goal: Term, clauseHead: Term): Binding[] {
  // The goal comes from the query and the head from the stored clause, so both
  // may use the same ids. Move the clause out of the goal's id range, the same
  // way the resolver renames a clause apart before it tries it.
  const head = shiftVars(clauseHead, maxVarId(goal) + 1);
  const subst = unify(goal, head, new Map());
  if (subst === null) return [];

  const vars: Term[] = [];
  collectVars(goal, vars);
  collectVars(head, vars);

  const seen = new Set<string>();
  const pairs: Binding[] = [];
  for (const v of vars) {
    if (v.kind !== "var") continue;
    const value = applySubst(v, subst);
    if (value.kind === "var") continue;
    if (seen.has(v.name)) continue;
    seen.add(v.name);
    pairs.push({ name: v.name, value: displayTerm(value) });
  }
  return pairs;
}

function bindings(goal: Term, clauseHead: Term): string {
  return bindingPairs(goal, clauseHead)
    .map(b => `${b.name} = ${b.value}`)
    .join(", ");
}

// The variable bindings the selected step established, as structured pairs. This
// is the same unification explainStep reports in words. Failed steps bind nothing.
export function nodeBindings(node: TraceNode): Binding[] {
  if (node.clause === null || node.result === "fail") return [];
  return bindingPairs(node.goal, node.clause.head);
}

// A deterministic, engine-derived sentence for the selected node. It never
// calls a model, so it cannot invent a reason that the trace does not contain.
export function explainStep(node: TraceNode): string {
  if (node.clause === null) {
    if (node.goal.kind === "compound" && node.goal.name === "query") {
      return "This is the query. The solver tries the program's clauses in source order, depth first.";
    }
    if (node.result === "builtin") {
      return "A built-in. The engine evaluates it directly.";
    }
    if (node.result === "fail") {
      return "A built-in. The engine evaluates it directly, and this one fails.";
    }
    return "This step has no clause.";
  }

  const line = node.clause.source.line;
  const goal = displayTerm(node.goal);

  if (node.result === "fail") {
    return `Line ${line} does not match ${goal}, so the solver moves to the next clause.`;
  }

  const bound = bindings(node.goal, node.clause.head);
  const withText = bound ? ` with ${bound}` : "";
  if (node.clause.body.length === 0) {
    return `Line ${line} is a fact. It matches ${goal}${withText}.`;
  }
  return `Line ${line} is a rule. It matches ${goal}${withText}, so the solver proves the body next.`;
}
