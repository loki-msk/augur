import type { Clause, Step, Term } from "./terms.js";
import { makeAtom, makeCompound } from "./terms.js";

export type TraceNode = {
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
  depth: number;
  children: TraceNode[];
  sourceLine: number | null;
};

// Steps arrive in depth-first pre-order: a goal's step is followed by the steps
// of its body goals (depth + 1) before the next goal at the same depth. Nesting
// by depth therefore reconstructs the derivation. Failed clause attempts are
// leaves with result "fail" (req 4.3).
//
// The root is a synthetic node (depth -1) whose goal is `query(g1, ..., gn)`
// built from the top-level goals, or the atom `query` when there are none.
export function buildTree(steps: Step[]): TraceNode {
  const topGoals = steps
    .filter(s => s.depth === 0 && s.result !== "fail")
    .map(s => s.goal);

  const root: TraceNode = {
    goal: topGoals.length > 0 ? makeCompound("query", topGoals) : makeAtom("query"),
    clause: null,
    result: "match",
    depth: -1,
    children: [],
    sourceLine: null,
  };

  const stack: TraceNode[] = [root];

  for (const step of steps) {
    const node: TraceNode = {
      goal: step.goal,
      clause: step.clause,
      result: step.result,
      depth: step.depth,
      children: [],
      sourceLine: step.clause ? step.clause.source.line : null,
    };

    while (stack.length > 1 && stack[stack.length - 1].depth >= node.depth) {
      stack.pop();
    }
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }

  return root;
}

export function findClauseText(node: TraceNode): string | null {
  return node.clause ? node.clause.source.text : null;
}
