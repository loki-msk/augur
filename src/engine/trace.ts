import type { Clause, Step, Term } from "./terms.js";
import { makeAtom, makeCompound } from "./terms.js";

export type TraceNode = {
  // The step id from solve(); -1 for the synthetic query root.
  id: number;
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
  depth: number;
  children: TraceNode[];
  sourceLine: number | null;
  sourceEndLine: number | null;
};

// Each step names the step whose clause body it came from, so the tree is built
// from those explicit parent links. Failed clause attempts are leaves with
// result "fail" and share the parent of the goal they tried (req 4.3).
//
// The root is a synthetic node (id -1, depth -1) whose goal is `query(g1, ..., gn)`
// built from the top-level goals, or the atom `query` when there are none.
export function buildTree(steps: Step[]): TraceNode {
  const topGoals = steps
    .filter(s => s.parent === null && s.result !== "fail")
    .map(s => s.goal);
  const root: TraceNode = {
    id: -1,
    goal: topGoals.length > 0 ? makeCompound("query", topGoals) : makeAtom("query"),
    clause: null,
    result: "match",
    depth: -1,
    children: [],
    sourceLine: null,
    sourceEndLine: null,
  };
  const byId = new Map<number, TraceNode>();
  for (const step of steps) {
    const node: TraceNode = {
      id: step.id,
      goal: step.goal,
      clause: step.clause,
      result: step.result,
      depth: step.depth,
      children: [],
      sourceLine: step.clause ? step.clause.source.line : null,
      sourceEndLine: step.clause
        ? (step.clause.source.endLine ?? step.clause.source.line)
        : null,
    };
    const parent = step.parent === null ? root : (byId.get(step.parent) ?? root);
    parent.children.push(node);
    byId.set(step.id, node);
  }
  return root;
}
export function findClauseText(node: TraceNode): string | null {
  return node.clause ? node.clause.source.text : null;
}
