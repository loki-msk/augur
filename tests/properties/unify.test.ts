import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { unify } from "../../src/engine/unify.js";
import {
  applySubst,
  termToString,
  makeAtom,
  makeVar,
  makeNum,
  makeCompound,
} from "../../src/engine/terms.js";
import type { Term, Substitution } from "../../src/engine/terms.js";

// ---------------------------------------------------------------------------
// Term generator (atoms, numbers, variables, compounds up to depth 3)
// ---------------------------------------------------------------------------

function termArb(maxDepth = 3): fc.Arbitrary<Term> {
  const atom = fc
    .oneof(
      fc.constantFrom("a", "b", "c", "foo", "bar"),
      fc.integer({ min: 0, max: 99 }).map(n => `atom${n}`)
    )
    .map(makeAtom);

  const num = fc.integer({ min: -10, max: 10 }).map(makeNum);

  // Variables use ids 100-199 so they don't clash with ids used elsewhere
  const variable = fc
    .integer({ min: 0, max: 9 })
    .map(i => makeVar(`V${i}`, 100 + i));

  if (maxDepth === 0) {
    return fc.oneof(atom, num, variable);
  }

  const compound = fc
    .tuple(
      fc.constantFrom("f", "g", "h"),
      fc.array(termArb(maxDepth - 1), { minLength: 1, maxLength: 2 })
    )
    .map(([name, args]) => makeCompound(name, args));

  return fc.oneof(atom, num, variable, compound);
}

// ---------------------------------------------------------------------------
// 1. Idempotence / correctness - if unify succeeds, applying the substitution
//    makes both sides structurally identical (req 2.1)
// ---------------------------------------------------------------------------
describe("unify", () => {
  it("1. correctness: if unify(a,b,s) succeeds, applying s makes both sides identical", () => {
    fc.assert(
      fc.property(termArb(), termArb(), (a, b) => {
        const empty: Substitution = new Map();
        const result = unify(a, b, empty);
        if (result === null) return; // failure is fine - just skip
        expect(termToString(applySubst(a, result))).toBe(
          termToString(applySubst(b, result))
        );
      })
    );
  });

  // ---------------------------------------------------------------------------
  // 2. Self-unification - unify(a, a, ∅) always succeeds and leaves a unchanged
  //    (req 2.4, correctness target 2)
  // ---------------------------------------------------------------------------
  it("2. self-unification: unify(a, a, ∅) succeeds and a is unchanged", () => {
    fc.assert(
      fc.property(termArb(), a => {
        const empty: Substitution = new Map();
        const result = unify(a, a, empty);
        expect(result).not.toBeNull();
        // applying the result substitution must leave a identical to applying empty
        expect(termToString(applySubst(a, result!))).toBe(
          termToString(applySubst(a, empty))
        );
      })
    );
  });

  // ---------------------------------------------------------------------------
  // 3. Failure atomicity - when unify returns null, the input Map is unchanged
  //    (req 2.6, correctness target 1 partial)
  // ---------------------------------------------------------------------------
  it("3. failure atomicity: when unify returns null, the input subst is untouched", () => {
    fc.assert(
      fc.property(termArb(), termArb(), (a, b) => {
        const empty: Substitution = new Map();
        const result = unify(a, b, empty);
        if (result !== null) return; // only test the failure case
        // The original map must still be empty (size 0)
        expect(empty.size).toBe(0);
      })
    );
  });

  // ---------------------------------------------------------------------------
  // 4. Occurs check - unify(X, f(X), ∅) must return null (req 2.3)
  // ---------------------------------------------------------------------------
  it("4. occurs check: unify(X, f(X), ∅) returns null", () => {
    const X = makeVar("X", 42);
    const fX = makeCompound("f", [X]);
    const result = unify(X, fX, new Map());
    expect(result).toBeNull();
  });
});
