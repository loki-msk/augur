// Core type definitions for the Prolog engine

export type Term =
  | { kind: "atom"; name: string }
  | { kind: "var"; name: string; id: number }
  | { kind: "num"; value: number }
  | { kind: "compound"; name: string; args: Term[] };

export type Clause = {
  head: Term;
  body: Term[];
  // endLine is the line of the closing ".", so a multi-line rule can be highlighted whole.
  source: { text: string; line: number; endLine?: number };
};

export type Substitution = Map<number, Term>;

export type Step = {
  // Unique within one solve() call, assigned in creation order (deterministic).
  id: number;
  // The step whose clause body contained this goal. null for top-level query goals.
  parent: number | null;
  depth: number;
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
};

export type Solution = {
  bindings: Record<string, string>;
  // The query goals with this solution's bindings applied.
  proved: Term[];
  steps: Step[];
};

// Constructors

export function makeAtom(name: string): Term {
  return { kind: "atom", name };
}

export function makeVar(name: string, id: number): Term {
  return { kind: "var", name, id };
}

export function makeNum(value: number): Term {
  return { kind: "num", value };
}

export function makeCompound(name: string, args: Term[]): Term {
  return { kind: "compound", name, args };
}

// A substitution that adds bindings without copying earlier ones. Extending is
// O(1). Lookups walk a chain of layers that is flattened once it is longer than\n// max(32, sqrt(total bindings)), which keeps both lookup time and memory\n// roughly O(n * sqrt(n)) for n bindings.
// Layers are never mutated after they are returned, so an older substitution is
// unaffected by anything built on top of it.
const MAX_LAYERS = 32;
class Layer extends Map<number, Term> {
  readonly parent: Layer | null;
  readonly depth: number;
  // Total bindings visible from this layer (own + ancestors).
  total: number;
  constructor(parent: Layer | null, total: number) {
    super();
    this.parent = parent;
    this.depth = parent === null ? 0 : parent.depth + 1;
    this.total = total;
  }
  override get(id: number): Term | undefined {
    for (let l: Layer | null = this; l !== null; l = l.parent) {
      const v = Map.prototype.get.call(l, id) as Term | undefined;
      if (v !== undefined) return v;
    }
    return undefined;
  }
  override has(id: number): boolean {
    return this.get(id) !== undefined;
  }
}

// Returns a new substitution that equals `subst` plus id -> term. `subst` is not modified.
export function extendSubst(subst: Substitution, id: number, term: Term): Substitution {
  let parent: Layer;
  if (subst instanceof Layer && subst.depth < Math.max(MAX_LAYERS, Math.sqrt(subst.total))) {
    parent = subst;
  } else {
    // Start a fresh root holding every binding of `subst`.
    parent = new Layer(null, 0);
    if (subst instanceof Layer) {
      const chain: Layer[] = [];
      for (let l: Layer | null = subst; l !== null; l = l.parent) chain.push(l);
      for (let i = chain.length - 1; i >= 0; i--) {
        for (const [k, v] of chain[i].entries()) Map.prototype.set.call(parent, k, v);
      }
    } else {
      for (const [k, v] of subst) Map.prototype.set.call(parent, k, v);
    }
    parent.total = parent.size;
  }
  const next = new Layer(parent, parent.total + 1);
  Map.prototype.set.call(next, id, term);
  return next;
}

// walkTerm: dereference a variable chain without recursing into compound arguments
export function walkTerm(term: Term, subst: Substitution): Term {
  let current = term;
  while (current.kind === "var") {
    const binding = subst.get(current.id);
    if (binding === undefined) break;
    current = binding;
  }
  return current;
}
// applySubst: fully substitute all variables, producing a ground-or-partial term
// Thrown when expanding a term would exceed MAX_TERM_NODES. Shared variables are
// expanded as a tree, so a short chain like A=f(B,B), B=f(C,C), ... doubles per goal.
export class TermTooLarge extends Error {
  constructor() {
    super("TERM_TOO_LARGE");
  }
}
export const MAX_TERM_NODES = 10_000;

export function applySubst(
  term: Term,
  subst: Substitution,
  budget: { n: number } = { n: MAX_TERM_NODES }
): Term {
  if (--budget.n < 0) throw new TermTooLarge();
  const walked = walkTerm(term, subst);
  if (walked.kind === "compound") {
    return {
      kind: "compound",
      name: walked.name,
      args: walked.args.map(arg => applySubst(arg, subst, budget))
    };
  }
  return walked;
}


// displayTerm: like termToString, but keeps the variable's written name and
// drops the internal id, so a proof reads like its source.
const INFIX = new Set(["=", "<", ">", "=<", ">="]);
export function displayTerm(term: Term): string {
  switch (term.kind) {
    case "atom":
      return term.name;
    case "num":
      return String(term.value);
    case "var":
      return term.name;
    case "compound":
      if (term.args.length === 2 && INFIX.has(term.name)) {
        return `${displayTerm(term.args[0])} ${term.name} ${displayTerm(term.args[1])}`;
      }
      return term.args.length === 0
        ? term.name
        : `${term.name}(${term.args.map(displayTerm).join(", ")})`;
  }
}

// termToString: convert a term to string for display and test assertions
export function termToString(term: Term): string {
  switch (term.kind) {
    case "atom":
      return term.name;
    case "var":
      return `${term.name}_${term.id}`;
    case "num":
      return term.value.toString();
    case "compound":
      if (term.args.length === 0) {
        return term.name;
      }
      return `${term.name}(${term.args.map(termToString).join(", ")})`;
  }
}
