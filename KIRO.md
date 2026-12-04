# How Kiro was used

AUGUR was built with **Kiro IDE**, using spec-driven development, steering docs, a property gate hook, and a read-only adversary agent. Everything below happened during Kiroween 2026. The repository contains the actual `.kiro` directory used, not a reconstruction.

## Kiro artifacts in this repo

- `.kiro/specs/prolog-engine/requirements.md`: 36 numbered requirements in EARS form, plus four correctness targets (and, since the improvement pass, a section 8 on outcomes, provenance and explanations).
- `.kiro/specs/prolog-engine/design.md`: the data model and the module design.
- `.kiro/specs/prolog-engine/tasks.md`: 14 tasks, ordered engine first, each ending in a file that compiles, and six more for the improvement pass.
- `.kiro/steering/product.md`, `tech.md`, `structure.md`: the thesis, the stack and invariants, and the scope limits.
- `.kiro/hooks/property-gate.json`: runs the property suite when a file under `src/engine/` is saved.
- `.kiro/agents/adversary.json`: a read-only reviewer that tries to break the solver.

## Surface

I used **Kiro IDE only**. The interpreter is a pure TypeScript module, and the property suite is the part of the build most likely to catch a wrong answer, so the surface with Correctness and property-based testing in the IDE was the right one. I did not use CLI, Web, Crew, or Mobile; with roughly a day left, adding a second surface would have produced a shallower build, not a better one, and I said so in the steering docs before writing code.

## Spec-driven development

I wrote the requirements first, in EARS, before any engine code existed. `.kiro/specs/prolog-engine/requirements.md` has 36 numbered requirements across parsing, unification, resolution, the proof tree, determinism, translation, and presentation, plus four correctness targets written as properties.

I gave Kiro that file and asked for `design.md` and `tasks.md` in the same folder, with one constraint: the design must obey the invariants in `.kiro/steering/tech.md`, and every task must end in a file that compiles. Kiro produced a 14-task plan that ordered the engine before the UI.

Then I executed the tasks **one at a time**, in order, with a typecheck and test run after each one. That is the difference from vibe coding: the spec fixed the interfaces before the code existed, so a later task could not quietly rename a term or change what a solution contains. When the resolver tests in Task 8 showed that the parser had no infix operators, the fix stayed inside `parser.ts` and did not touch the rest of the app.

One place the spec earned its keep: the requirement that the resolver restore the substitution before looking for the next solution. Without it, the third solution would have been wrong or missing. Because it was written down as 3.5, it was implemented and tested, not forgotten.

## Steering docs

Three steering files were loaded into every request:

- `product.md`: the thesis, the demo sentence, and the non-goals. It stopped the build from growing a second feature every time the agent had a good idea.
- `tech.md`: the stack, the data model, and three invariants. The important one: `engine/` imports nothing from `ui/` or `translator/`, contains no network calls, no randomness, and no `Date.now()`.
- `structure.md`: one spec, one fixture, one demo program.

The invariant that mattered most was the import rule. It kept the solver portable and testable, and it made the property suite possible without mocking a browser. It also made the trust story true: the model cannot reach the code that decides the answer.

## Property-based testing

The correctness targets in the spec were already property-shaped, so Kiro implemented them with `fast-check`:

- if unification succeeds, applying the substitution makes both terms structurally identical;
- `unify(a, a)` succeeds and leaves `a` unchanged;
- failed unification leaves the incoming substitution untouched;
- `unify(X, f(X))` fails (occurs check);
- two runs of the same program and query are byte-identical;
- the solver always returns within `maxSteps`, even on recursive and left-recursive programs.

The generators build terms to depth 3 and programs with recursive rules, so the boundedness property actually exercises non-termination instead of a happy path. The determinism property matters because the UI replays a stored trace: if the solver were order-dependent, the picture would drift from the answer.

## The failure trace

The first version of the trace only kept the path to each solution. Ask `heir(noah, Basis)` and the solver correctly returned nothing, and the UI had nothing to draw. Requirement 4.3 says a failed branch is retained in the trace, so an empty page for a failed query broke the spec, not only the demo.

The fix had three parts. The resolver records each failed clause attempt before the clause that matched, so a branch reads in the order the solver tried it. The tree builder nests steps by depth. When a query has no solution, the solver keeps the longest dead end as `failureTrace`. The Noah query became the regression test: no solutions, a 12-step trace, and the failed `parent(susan, noah)` attempt must be in it.

## Hooks

`.kiro/hooks/property-gate.json` runs the property suite whenever a file under `src/engine/` is saved. The engine is the only part of the app where a passing typecheck proves almost nothing: a unifier can typecheck and still be unsound. Gating saves on the properties keeps that boundary honest.

## Custom agent

`.kiro/agents/adversary.json` is a read-only reviewer with shell access limited to the test commands. Its job is to try to break the solver with queries the demo never uses: cyclic terms, repeated variables, arity mismatches, deeply nested compounds, and programs that recurse forever. It cannot edit files, so it cannot "fix" a failing property by weakening it.

## The improvement pass

After the first build, a second Kiro session audited the project against the running app and fixed what it found. The spec, steering and tests were the control surface: requirements 8.1 to 8.8 were appended to the same spec, tasks 15 to 20 to its task list, and the steering docs were brought up to date. Each item below was found by running something, not by reading.

| Problem | How it was found | Change | Verification |
|---|---|---|---|
| The offline translator turned "How much tax does Noah need to pay?" into `heir(noah, Basis)`, answering a different question | Playwright typed the question; the query box held `heir(noah, Basis)` | Each program has an out-of-scope pattern, checked before the prepared translation | `tests/scope.test.ts` (refusals) and a check that every example question still translates |
| Hitting `maxSteps` threw away solutions already found, and the 50-solution cap was silent | Reading `resolve.ts` against requirement 5.3 | `limit` keeps partial solutions; `truncated` flags the cap; the UI shows "Undecided", not "no" | `tests/summary.test.ts` |
| A 10,000-step left-recursive query took 2.5 s and a 100,000-step one exhausted the heap | A probe script timed it | Persistent substitution layers and a linked trace path | Golden, determinism and property suites unchanged; new property compares the layers with a plain `Map`; timings in `docs/SECURITY.md` |
| A reply from a slow provider could land after the user switched program | Reading `App.tsx` | Requests carry an `AbortSignal`, with a 20 s timeout | `tests/scope.test.ts` (cancellation) |
| The Gemini key travelled in the URL | Reading `providers.ts` | `x-goog-api-key` header | `tests/scope.test.ts`. Later checked by hand in Chrome: the header request passed CORS and returned 200. |
| The tree was rebuilt by nesting on depth, and only a rule's first line was highlighted | Reading `trace.ts`, then the screenshot | Step ids and parents, clause end line | Parent-before-child property; `summary.test.ts` |

What this does not claim: no part of the improvement pass used a Kiro feature that the first build did not already use. The spec and steering were edited, the existing hook still guards `src/engine/`, and the adversary agent file is unchanged. The adversary agent was not re-run in this pass. The property gate hook fired on edits to `src/engine/` only if Kiro IDE was running it; the suite itself was run by hand after every engine change.

## What I would do next

A user-supplied program with validation, a Web Worker when programs stop being bundled, and negation as failure. The benefits fixture, which an earlier version of this section listed as future work, now exists.
## Not used

- **MCP servers.** Nothing in the build needed an external tool. The engine is local and the translator is one `fetch` call, so an MCP server would only have added a dependency. The adversary agent sets `includeMcpJson` to false for the same reason.
- **Powers.** No Kiro power covers a hand-written Prolog interpreter. The adversary agent sets `includePowers` to false.
- **Kiro Crew.** This was a one-person build with one critical path, engine before UI. There was no parallel work to hand to a crew.
- **Kiro CLI, Web and Mobile.** See the Surface section.

## Honest limits

The translator is a single model call with a strict prompt and `temperature: 0`; it is not an agent. The two demo programs are fixed files that the app never writes. The What-If editor changes a copy in the browser tab, and a modified ruleset is labelled as such everywhere it appears. The engine has no cuts, no negation, and no arithmetic beyond comparison. The decision summary is deterministic code, not a model. Those are scope decisions written into the spec, and the UI does not pretend otherwise.
