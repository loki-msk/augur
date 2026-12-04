# AUGUR

**A logic oracle for questions you have to defend.** Ask in plain English, see the one query a model wrote, and get an answer with the clause behind every step.

[Live demo](https://loki-msk.github.io/augur/) | Kiroween 2026, Resurrection | [How Kiro was used](KIRO.md)

![AUGUR showing Emma's proof, with line 8 of the will highlighted and the step explained](docs/proof.png)

## Try it in 60 seconds

1. Open the [live demo](https://loki-msk.github.io/augur/).
2. Click **Ask AUGUR** with the default estate question.
3. Read the query. Nothing has run yet. Click **Run the solver**.
4. Step to proof 3 (Emma). Click `parent(susan, C)` in the tree. Line 8 of the will highlights and the inspector explains the binding.
5. Click **Ask another question**, run "Does Noah inherit?", and click a failed `parent(susan, noah)` node.

## The trust boundary

![The question goes to a model, which writes one query. You approve it. A deterministic engine produces the answer and proof. The model never sees the answer.](docs/architecture.svg)

The model writes one query and stops. It cannot execute anything, and it never sees the answer.

The engine has no network access, no clock and no randomness. Given the same program and query it returns the same solutions in the same order, with the same trace.

The query is shown to you before anything runs. You can edit it. If it does not parse, nothing executes.

## What it does

The demo program is a will, in `fixtures/estate.pl`. Mary has died. Her estate goes to her surviving children, and a child who died before her passes that share to the child's own children.

Ask "Who inherits Mary's estate?" and AUGUR writes `heir(X, Basis)`. The solver finds three proofs:

- John, as a surviving child. 4 trace steps.
- Robert, as a surviving child. 5 trace steps.
- Emma, in place of her mother Susan, who died before Mary. 13 trace steps.

Click any node in the tree to see the clause that produced it, with its line highlighted in the will. A plain sentence explains what the step did, for example "Line 8 is a fact. It matches parent(susan, C) with C = emma."

Ask "Does Noah inherit?" and the answer is no. AUGUR keeps the failing attempt on screen: 12 trace steps ending at `parent(susan, noah)`. Noah's father Liam died before Mary, and the will only passes a share down one generation. The failure is the explanation.

## Why not just ask a chatbot?

A chatbot can produce a plausible answer. It cannot show the clause that forced the answer, the branch that failed, or the same derivation twice.

AUGUR separates translation from proof. The model is good at turning a question into a query, and that is all it does. The solver is deterministic and checkable, and it decides the answer.

## Where this matters

An estate. A benefits rule. A policy or configuration branch. Any place where someone will ask "why?" and the honest answer is a specific rule.

Any decision that has to be explained, not just predicted.

## How it works

```
src/engine/       lexer, parser, unification, SLD resolution, proof trace (pure TypeScript)
src/translator/   one Gemini call that writes a query, plus an offline fallback
src/ui/           React views: question, query approval, proof tree, clause inspector
.kiro/            spec, steering docs, a property-gate hook and a reviewer agent
fixtures/         estate.pl and the recorded cases the tests check against
```

`src/engine/` imports nothing from `src/ui/` or `src/translator/`. The engine has no Prolog library behind it. It implements atoms, variables, numbers, compound terms, facts, rules, unification with an occurs check, depth-first left-to-right resolution, backtracking, and the comparison built-ins `=/2`, `</2`, `>/2`, `=</2` and `>=/2`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run typecheck
npm run build
```

There is no backend, database or login.

For live translation, create `.env.local` with a Gemini key:

```
VITE_GEMINI_KEY=your-key
```

Without a key the app still runs. It uses prepared translations for the example questions and the badge in the UI says "prepared example". The solver is identical either way.

The deployed demo ships no key. Visitors can paste their own Gemini key under "Use your own Gemini key" and it stays in that browser tab. A key in `.env.local` is read at build time and ends up in the bundle, so use it for local dev only.

## Tests

18 tests across four files, run with Vitest and fast-check.

- **Six property tests.** Four on unification: success makes both terms identical under the substitution, `unify(a, a)` leaves `a` unchanged, failure leaves the incoming substitution untouched, and `unify(X, f(X))` fails. Two on resolution: two runs give byte-identical results, and the solver always returns within `maxSteps`, including on recursive programs. Five run on generated inputs. The occurs check runs on one fixed pair.
- **Golden fixture.** `fixtures/estate.cases.json` records the expected solutions for three queries on `estate.pl`.
- **Noah failure-trace regression.** `heir(noah, Basis)` must return no solutions and a 12-step trace that contains the failed `parent(susan, noah)` attempt.
- **End to end and explanations.** Four tests parse the will and check the trace tree. Six tests check the step explanations for facts, rules, failures, built-ins and the query itself.

## Scope

One program, one query, one proof. The demo has no cuts, no negation as failure and no arithmetic beyond comparison. It is not a Prolog IDE and not a theorem prover. A question outside the program is refused, and a query that calls a predicate the program does not define is stopped before the solver runs.

## License

Apache-2.0.