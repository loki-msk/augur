import type { Term, Substitution } from "./terms.js";
import { MAX_TERM_NODES, TermTooLarge, extendSubst, walkTerm } from "./terms.js";

export function unify(a: Term, b: Term, subst: Substitution): Substitution | null {
  const walkedA = walkTerm(a, subst);
  const walkedB = walkTerm(b, subst);

  // Same variable
  if (walkedA.kind === "var" && walkedB.kind === "var" && walkedA.id === walkedB.id) {
    return subst;
  }

  // Bind variable A
  if (walkedA.kind === "var") {
    if (occursCheck(walkedA.id, walkedB, subst)) {
      return null;
    }
    return extendSubst(subst, walkedA.id, walkedB);
  }

  // Bind variable B
  if (walkedB.kind === "var") {
    if (occursCheck(walkedB.id, walkedA, subst)) {
      return null;
    }
    return extendSubst(subst, walkedB.id, walkedA);
  }

  // Both atoms
  if (walkedA.kind === "atom" && walkedB.kind === "atom") {
    return walkedA.name === walkedB.name ? subst : null;
  }

  // Both numbers
  if (walkedA.kind === "num" && walkedB.kind === "num") {
    return walkedA.value === walkedB.value ? subst : null;
  }

  // Both compounds
  if (walkedA.kind === "compound" && walkedB.kind === "compound") {
    if (walkedA.name !== walkedB.name || walkedA.args.length !== walkedB.args.length) {
      return null;
    }

    let currentSubst = subst;
    for (let i = 0; i < walkedA.args.length; i++) {
      const nextSubst = unify(walkedA.args[i], walkedB.args[i], currentSubst);
      if (nextSubst === null) {
        return null;
      }
      currentSubst = nextSubst;
    }
    return currentSubst;
  }

  // Type mismatch
  return null;
}

function occursCheck(
  varId: number,
  term: Term,
  subst: Substitution,
  budget: { n: number } = { n: MAX_TERM_NODES }
): boolean {
  if (--budget.n < 0) throw new TermTooLarge();
  const walked = walkTerm(term, subst);

  if (walked.kind === "var") {
    return walked.id === varId;
  }

  if (walked.kind === "compound") {
    return walked.args.some(arg => occursCheck(varId, arg, subst, budget));
  }

  return false;
}
