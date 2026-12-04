import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { extendSubst, makeAtom } from "../../src/engine/terms.js";
import type { Substitution } from "../../src/engine/terms.js";
import { lex } from "../../src/engine/lexer.js";
import { parse } from "../../src/engine/parser.js";
import { solve } from "../../src/engine/resolve.js";

describe("persistent substitution", () => {
  it("behaves like a plain Map built by the same sequence of bindings", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 300 }), fc.string({ minLength: 1, maxLength: 3 })), {
          maxLength: 400,
        }),
        pairs => {
          const model = new Map<number, string>();
          let s: Substitution = new Map();
          for (const [id, name] of pairs) {
            if (model.has(id)) continue; // a variable is bound at most once
            model.set(id, name);
            s = extendSubst(s, id, makeAtom(name));
          }
          for (let id = 0; id <= 300; id++) {
            const got = s.get(id);
            const want = model.get(id);
            if (want === undefined) expect(got).toBeUndefined();
            else expect(got).toEqual(makeAtom(want));
          }
        }
      )
    );
  });

  it("extending never changes the substitution it was built from", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 500 }), { minLength: 2, maxLength: 200 }), ids => {
        let s: Substitution = new Map();
        const snapshots: Array<[Substitution, number[]]> = [];
        const bound: number[] = [];
        for (const id of ids) {
          snapshots.push([s, [...bound]]);
          s = extendSubst(s, id, makeAtom("a"));
          bound.push(id);
        }
        for (const [snap, expected] of snapshots) {
          for (const id of ids) {
            expect(snap.get(id) !== undefined).toBe(expected.includes(id));
          }
        }
      })
    );
  });
});

describe("trace provenance", () => {
  const program = parse(
    lex("n(0). n(s(X)) :- n(X). d(X) :- n(X), n(X). e(a). e(b). pair(X, Y) :- e(X), e(Y).").tokens
  ).clauses;

  it("step ids are unique and every parent precedes its child, for any solution", () => {
    const queries = ["n(X)", "d(Y)", "pair(A, B)", "n(s(s(0)))", "e(c)"];
    fc.assert(
      fc.property(fc.constantFrom(...queries), fc.integer({ min: 5, max: 400 }), (q, maxSteps) => {
        const goals = parse(lex(`q :- ${q}.`).tokens).clauses[0].body;
        const r = solve(program, goals, { maxSteps, maxSolutions: 20 });
        for (const sol of r.solutions) {
          const seen = new Set<number>();
          for (const st of sol.steps) {
            expect(seen.has(st.id)).toBe(false);
            if (st.parent !== null) expect(seen.has(st.parent)).toBe(true);
            seen.add(st.id);
          }
        }
      })
    );
  });

  it("never uses more steps than allowed and reports a limit instead of a false failure", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), maxSteps => {
        const goals = parse(lex("q :- n(X).").tokens).clauses[0].body;
        const r = solve(program, goals, { maxSteps, maxSolutions: 1000 });
        if (r.kind === "limit") expect(r.stepsUsed).toBeLessThanOrEqual(maxSteps);
        else expect(r.solutions.length).toBeGreaterThan(0);
      })
    );
  });
});
