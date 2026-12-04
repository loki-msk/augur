// Core type definitions for the Prolog engine

export type Term =
  | { kind: "atom"; name: string }
  | { kind: "var"; name: string; id: number }
  | { kind: "num"; value: number }
  | { kind: "compound"; name: string; args: Term[] };

export type Clause = {
  head: Term;
  body: Term[];
  source: { text: string; line: number };
};

export type Substitution = Map<number, Term>;

export type Step = {
  depth: number;
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
};

export type Solution = {
  bindings: Record<string, string>;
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

// walkTerm: dereference a variable chain without recursing into compound arguments
export function walkTerm(term: Term, subst: Substitution): Term {
  if (term.kind === "var") {
    const binding = subst.get(term.id);
    if (binding !== undefined) {
      return walkTerm(binding, subst);
    }
  }
  return term;
}

// applySubst: fully substitute all variables, producing a ground-or-partial term
export function applySubst(term: Term, subst: Substitution): Term {
  const walked = walkTerm(term, subst);
  
  if (walked.kind === "compound") {
    return {
      kind: "compound",
      name: walked.name,
      args: walked.args.map(arg => applySubst(arg, subst))
    };
  }
  
  return walked;
}

// displayTerm: like termToString, but keeps the variable's written name and
// drops the internal id, so a proof reads like its source.
export function displayTerm(term: Term): string {
  switch (term.kind) {
    case "atom":
      return term.name;
    case "num":
      return String(term.value);
    case "var":
      return term.name;
    case "compound":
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
