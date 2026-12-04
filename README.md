# AUGUR
**From natural-language questions to verifiable logical proofs.**

In 1982 Japan launched the Fifth Generation Computer Systems project, a ten-year national bet that logic programming would become the foundation of computing. Prolog was its language. The project wound down in 1992. **The idea was not wrong. The interface was.** To ask Prolog anything, you had to already speak Prolog.

AUGUR puts a plain-English front door on that idea, and keeps the part that made it worth betting on: an answer that comes with its proof. You ask a question. A model (or a prepared offline translation) turns it into one logical query. You read the query and approve it. A deterministic engine written in TypeScript then runs it against a fixed set of facts and rules, and shows the proof, or the exact failure trace, with the source line behind every step. A model never produces or sees the answer.

**AI translates. Logic decides. You inspect the proof.**

[Live demo](https://loki-msk.github.io/augur/) | Kiroween 2026, Resurrection | [How Kiro was used](KIRO.md)

![AUGUR showing Emma's proof: the decision summary, the selected parent(susan, C) node, and line 8 of the will highlighted](docs/proof.png)

## The problem
AI systems write convincing answers. A decision you have to defend needs more than a convincing explanation. Someone will ask which rule applied, which fact matched, which condition failed, and whether the same inputs give the same result next week.

A chatbot's explanation is written by the same process that wrote the answer. It can be fluent and wrong, and it can change between runs. For a benefits decision, a policy check or a compliance review, that is a weak foundation.

## How AUGUR solves it
It splits the work in two.

1. **Understanding the question** is done by a model, or by a prepared offline translation. Its only output is one query.
2. **Establishing the answer** is done by a deterministic solver (unification, SLD resolution, backtracking), with no Prolog library behind it.

The explanation is not generated afterwards. It is the record of how the answer was computed. AUGUR does not ask a model why it decided something. It runs a procedure whose steps are the reason.

## The trust boundary
![Zone A is probabilistic: question and AI translation. Zone B is deterministic: human approval, validation, logic engine, proof or failure trace, explained result. Nothing flows from Zone B back to the model.](docs/architecture.svg)

- The model reads your question and the program text, and writes one line. It cannot run anything and never sees the result.
- You see the query before anything runs. You can edit it. Running means approving the text in the box at that moment.
- A live pill on the approval screen shows what the validator will do with the text: `✓ Valid query · predicate heir/2`, or `✕ Rejected before engine: <reason>`. **Test hostile query** fills in `assertz(heir(mallory, hack))` so you can watch the boundary refuse it.
- The query is parsed with the engine's grammar and every predicate and arity is checked against the program. A rejected query never reaches the solver. The live pill and the run button use the same `validateQuery` function.
- The solver runs locally in your browser. It has no network, clock or randomness. Same program and query give the same solutions, in the same order, with the same trace.
- The status strip at the top of the page shows which stage you are in, using only states the app is really in.

## Try it in 60 seconds
The **Try** chips on the question screen are a three-act tour.

1. Open the [live demo](https://loki-msk.github.io/augur/). No key is needed.
2. **Act 1, Multi-proof:** click **Who inherits Mary's estate?**, then **Approve and run**. The headline names all three heirs, and the card reads `Proof 1 of 3 · John — Surviving child`. Pick Emma, then click **Show in proof tree →** beside `parent(susan, emma). (line 8)`. The node is selected and line 8 of the will scrolls into view with a gold accent.
3. **Act 2, Failure trace:** **Ask another question**, then **Does Noah inherit?**. Read why it fails.
4. **Act 3, Scope refusal:** click **How much tax does Noah need to pay?**. It is refused and nothing runs.
5. Open the **Benefits** tab: **Is Cleo eligible?** (proven), **Is Dev eligible?** (fails on `5200 =< 4200`), **What is the interest rate on Dev's loan?** (refused).
6. On Dev's failure, click **What if Dev's income is 4000?** in the What-if card. The same query is re-proved on the edited rules and flips to Proven.
7. Click **Export proof certificate** to download the audit file.

## What-If editor
The rulebook is a workbench, not a read-only page. Open **Edit rules / What-if** from the rulebook drawer on the question screen, or from the What-if card on the results screen.

- Edit the program's Prolog source in place. Every keystroke is lexed and parsed by the engine's own parser. A syntax error shows its line and column (`Line 3, column 12: ...`), and **Apply** stays disabled until the program is valid. Programs are capped at 20,000 characters.
- A **Modified ruleset** badge appears on the rulebook, the What-if card and the result, and the metadata strip shows `Ruleset: Modified (What-If)`. **Reset to original** puts the fixture back.
- One-click presets:
  - **Benefits: What if Dev's income is 4000?** changes `household(dev, 4, 5200).` to `household(dev, 4, 4000).`, and `Is Dev eligible?` flips from failed to proven.
  - **Estate: What if Susan is alive?** changes `deceased(susan).` to `alive(susan).`. Susan inherits directly and Emma's predeceased-child share disappears.
- **Apply & Re-prove** re-runs the same approved query on the edited program. Nothing runs on its own: applying is a click, and on the question screen it only stores the edit. If an edit removes a predicate the query needs, you are returned to the approval screen with the rejection.
- Edits live in the browser tab. Fixture files are never written. Scope validation and offline translation check against the active program, so a predicate you add becomes queryable and the hostile-query block still holds.

## Export audit proof (SHA-256)
**Export proof certificate** downloads `augur-proof-<slug>.md`, a human-readable record of one decision:

- the original question and translation mode (offline, or live provider and configured model), and whether you edited the query before approving it;
- the approved logical query, and the program with a line-by-line diff if it was a What-If;
- the verdict (Proven, Not Proven or Undecided), every solution's bindings and step count;
- the rules applied and facts matched with exact source lines, or the dead-end trace with `failed`, `not reached` and `head does not match` kept distinct;
- a SHA-256 digest and the line **Zero LLM involvement in decision or explanation**.

The digest is computed in the browser with `crypto.subtle.digest` over `JSON.stringify([programSource, approvedQuery, canonicalOutcome])`. The certificate includes the canonical outcome and the full program source, so anyone can recompute it. The file has no timestamp, so the same inputs give the same bytes. **Copy digest** and **Copy Markdown** are next to the export button. Nothing is uploaded.

## A successful proof
`heir(X, Basis)` on the will, proof 3 of 3:
```
Proven: heir(emma, share_of_predeceased_child)
Rules applied    heir(X, share_of_predeceased_child) :- child_of(C, mary), deceased(C),
                 child_of(X, C), alive(X).                       (lines 27-31)
Facts matched    parent(mary, susan). (line 6)    deceased(susan). (line 18)
                 parent(susan, emma). (line 8)    alive(emma).     (line 14)
```
13 resolution steps. Every line above links to a node in the proof tree and to its source line. Six clauses were tried and did not match on the way. They are shown in the tree as `failed`.

## A failed proof
`heir(noah, Basis)` (abridged; the page lists every dead end it recorded):
```
Not proven: heir(noah, Basis)
line 23 rule matched heir(noah, Basis), but its conditions did not all hold
   failed   parent(mary, noah) cannot be proved: no clause matches. Tried ...
line 27 rule matched heir(noah, Basis), but its conditions did not all hold
   failed   parent(susan, noah) cannot be proved: no clause matches. Tried ...
   not reached   alive(X) was not evaluated, because an earlier condition had failed
```
The answer is no, and the page says which clauses were tried and what stopped each. The 12-step failure trace is in the inspector. Noah's father Liam died before Mary, and the will only passes a share down one generation.

The summary distinguishes five statements and never mixes them: **holds**, **failed** (evaluated and false), **no match** (the clause head did not match), **not reached** (never evaluated), and **stopped** (the step limit ended the search). A step limit is shown as **Undecided**, never as "no".

## Two programs, one engine
| Program | File | Try |
|---|---|---|
| Estate | `fixtures/estate.pl` | Who inherits? Does Noah inherit? What if Susan is alive? |
| Benefits | `fixtures/benefits.pl` | Is Cleo eligible? (disability limit) Is Dev eligible? (5200 =< 4200 is false) What if Dev's income is 4000? |

Each program lists what it can answer, what it cannot, and the predicates a query may use. A question outside that scope is refused. It is not translated into a different question.

## Why not just ask a chatbot?
| | Chatbot | AUGUR |
|---|---|---|
| Produces the answer | the model | the solver |
| Explanation | generated text | the execution trace |
| Same question twice | may differ | identical |
| Failure | "I couldn't find..." | the clauses tried and the comparison that was false |
| Unsupported question | often answered anyway | refused, nothing runs |
| Human check | after the fact | before execution |
| Record you can hand over | a transcript | a certificate with a reproducible SHA-256 digest |

## How Kiro built and hardened AUGUR
AUGUR was built in **Kiro IDE** with specs, steering, a hook and a custom agent, all kept in `.kiro/`. The full account is in [KIRO.md](KIRO.md). The short version:

- **Spec first.** `.kiro/specs/prolog-engine/requirements.md` has 44 numbered EARS requirements and four correctness targets written as properties. Kiro produced `design.md` and a 14-task plan from it, and tasks ran one at a time with a typecheck and test run after each.
  - *Caught:* requirement 3.5 (restore the substitution before looking for the next solution). Without it the third heir would have been wrong or missing.
  - *Caught:* requirement 4.3 (a failed branch stays in the trace). The first build returned nothing for `heir(noah, Basis)` and drew an empty page. That broke the spec, and the Noah query is now a regression test: no solutions, a 12-step trace, the failed `parent(susan, noah)` attempt present.
  - *Contained:* when the resolver tests showed the parser had no infix operators, the fix stayed inside `parser.ts` because the interfaces were already fixed.
- **Steering docs** (`product.md`, `tech.md`, `structure.md`) were loaded into every request. The invariant that mattered: `src/engine/` imports nothing outside itself and has no network, clock or randomness. This pass added a test that fails if `src/engine/` or `src/explanations/` imports from anywhere they should not.
- **Property-gate hook** (`.kiro/hooks/property-gate.json`) runs `npx vitest run tests/properties` whenever a file under `src/engine/` is saved. A unifier can typecheck and still be unsound. The properties it guards: unification success makes both terms identical, `unify(a, a)` changes nothing, a failed unification leaves its input untouched, the occurs check, byte-identical reruns, and `maxSteps` holding on recursive programs. The persistent-substitution refactor (a 10,000-step left-recursive query from about 2.5 s to about 0.2 s) was made with this suite as the safety net.
- **Adversary agent** (`.kiro/agents/adversary.json`) is read-only, with shell access limited to test commands, so it cannot weaken a property to make it pass. Its attack list covers cyclic terms, repeated variables, clauses that reuse variable names, arity mismatches, atomic failure and non-terminating recursion. For this release I ran those attacks by hand against the engine: `X = f(X)`, `p(Y,Y)` against `p(A, f(A))`, `p(X,X)` against `p(a, b)`, two clauses sharing a variable name, a late failure that must backtrack, left and right recursion, an unbound comparison and the solution cap. All behaved as the spec requires. The agent itself was not launched in this pass, and the engine was not modified.
- **Found by running the app, then fixed under test:** the offline translator answered "How much tax does Noah need to pay?" as `heir(noah, Basis)` (now refused, `tests/scope.test.ts`); hitting `maxSteps` discarded solutions already found (now `Undecided` with partial solutions kept); the Gemini key travelled in the URL (now the `x-goog-api-key` header). In this release, a test written for the Gemini fallback showed that an unknown model name (HTTP 404) stopped the request instead of trying the fallback model. That is fixed.

## Deliberate engineering boundaries
AUGUR's limits are design decisions. Each one buys a guarantee.

- **A constrained Prolog subset: no cuts, no negation as failure, no lists, five comparisons.** Every feature removed is a way for a proof to stop meaning what it says. Without cuts, clause order never silently prunes the search. Without negation as failure, "not proven" never gets mistaken for "false". The subset keeps every step explainable in one sentence.
- **Zero side effects.** There is no `assertz`, `retract`, `call`, I/O or database. A query cannot change the program, so a result depends only on the program and the query. This is what lets the certificate's digest be recomputed by anyone.
- **A step cap (10,000 steps, 50 solutions).** Resolution can loop forever on a recursive rule. The cap guarantees termination, and hitting it is reported as **Undecided**, never as "no". Partial solutions are kept.
- **Deterministic by construction.** No clock, network or randomness in `src/engine/`. Same input gives the same solutions, in the same order, with the same trace.
- **Provenance on every step.** Each step carries its clause and source lines, so every sentence on the page points at a line of the program.
- **No model in the decision or the explanation.** The model can only write a query, which a person reads and the validator checks first. It never sees a result, so there is no hallucination surface in the answer. A wrong query is possible. That is why you approve it.
- **Facts are trusted inputs.** AUGUR proves what follows from the facts and rules. It does not check that they are true or legally valid, which is what the What-If editor is for: change an input and see what follows.

## Real-world applications
These are potential applications. AUGUR ships with two small sample programs and has no integrations.

- **Financial services:** which rule produced a limit or a flag.
- **Government benefit eligibility:** why a household qualifies or does not, and what would change it.
- **Enterprise policy decisions:** which clause of a policy applied.
- **Business rule debugging:** which branch of a rule set fired, and what happens if a rule changes.

## Architecture
```
src/engine/        lexer, parser, terms, unification, SLD resolution, trace   (pure TypeScript)
src/explanations/  decision summary, step explanations, headlines, proof certificate (solver results only)
src/translator/    question to query text; provider adapters; offline fallback
src/programs/      the programs, tour questions, what-if presets, program validation
src/ui/            React views; runQuery.ts is the only path from query text to the solver
fixtures/          estate.pl, benefits.pl, estate.cases.json
.kiro/             spec, steering, property-gate hook, adversary agent
```
`src/engine/` imports nothing outside itself. `src/explanations/` imports only from `src/engine/` and itself. Both rules are tested. The SHA-256 digest is computed in `src/ui/`, not in the engine.

## Technical implementation
- **Terms:** atoms, variables (numeric ids, never names, during solving), numbers, compounds.
- **Unification:** occurs check, no mutation of inputs. Substitutions are persistent layers, so extending one is O(1).
- **Resolution:** depth first, left to right, clauses in source order, backtracking, clause variables renamed apart each time. Built-ins: `=`, `<`, `>`, `=<`, `>=`.
- **Outcomes:** solutions (success, with a `truncated` flag if the 50-solution cap ended the search), an empty list (logical failure, with dead ends), or `limit` (incomplete, `maxSteps` of 10,000 reached, partial solutions kept).
- **Provenance:** each step has an id, its parent step's id, the clause, and the clause's first and last source line. The proof tree is built from those links.
- **Explanations:** `src/explanations/` reads the solver result and nothing else. No model call. That includes the multi-solution headline (`3 heirs established: John, Robert, and Emma.`) and the certificate.
- **Limits:** `maxSteps` bounds the number of resolution steps, not memory or time per step. The solver runs on the main thread. The bundled programs finish in a few milliseconds. A Web Worker was evaluated and not added; see [docs/SECURITY.md](docs/SECURITY.md).

## Testing
207 tests in 20 files, run with Vitest and fast-check.

- **Properties:** unification, resolution, and the persistent substitution against a plain `Map` model; step ids and parent links on generated queries.
- **Golden and regression:** `estate.cases.json`; Noah's 12-step failure trace; benefits expected solutions; Cleo and Dev summaries including the `5200 =< 4200` comparison.
- **Approval boundary:** empty, malformed, multi-statement, rule-shaped, unknown-predicate, wrong-arity, variable, number and over-long queries never reach the solver (checked with a spy). Hostile model output (`assertz`, `retract`, `call`, `:-`, `;`) is rejected, and the live validation pill agrees with the gateway on every case.
- **What-If:** program validation with exact error lines; both presets flip the results they promise, changing exactly one line; scope validation and the hostile query against an edited program.
- **Certificate:** SHA-256 test vector; the digest changes with the program, the query and the outcome; failure certificates keep `failed` and `not reached` apart; modified programs are flagged; backticks in program text cannot break the Markdown.
- **Headlines and tour:** `3 heirs established: John, Robert, and Emma.`, `Proof 1 of 3 · John — Surviving child`, the six tour questions (answers proved, refusals refused offline).
- **Providers:** request shape and reply parsing for each provider, https-only endpoints, the Gemini key only in the `x-goog-api-key` header and in no URL or error message, the 404 fallback, cancellation.
- **Architecture:** `src/engine/` and `src/explanations/` import only what they are allowed to.

Live provider calls are not part of the test suite: tests mock `fetch`. Gemini was checked by hand against the live service from the Vite dev server in Chrome: a browser request with the `x-goog-api-key` header passed the CORS preflight and `gemini-3.5-flash` and `gemini-3.6-flash` returned 200. `gemini-3.8-flash` did not respond for that key, so it is not the default. OpenAI, Anthropic and custom endpoints were not run live.

## Live AI translation and API keys
The app works with no key. Offline mode uses prepared translations for the example questions, and the badge says "offline translation". The solver is identical either way.

To let a model translate any question, open **Live AI translation** (**Set up**, in the drawer beside the rulebook), choose a provider and paste a key.

| Provider | Default model | Key from |
|---|---|---|
| Google Gemini | `gemini-3.5-flash` (falls back to `gemini-3.6-flash`) | aistudio.google.com/apikey |
| OpenAI | `gpt-4o-mini` | platform.openai.com/api-keys |
| Anthropic Claude | `claude-haiku-4-5` | console.anthropic.com/settings/keys |
| Other (OpenAI-compatible) | your choice | OpenRouter, Groq, a local Ollama |

The default model names are taken from `src/translator/providers.ts`. Provider model names change; set your own in the model field if one is rejected (the error says "Check the model name"). For Gemini, an unknown model name (HTTP 404) retries once on the fallback model.

- The key is held in `sessionStorage` for that tab and is gone when the tab closes. **Remove key** removes it sooner.
- It is sent only to the provider's host, shown in the box. Gemini receives it in the `x-goog-api-key` header. A custom endpoint must be https (http only for localhost and 127.0.0.1).
- Requests time out after 20 seconds and can be cancelled.
- The deployed demo ships no key. Use a throwaway key with a spending limit.

## Local development
```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run typecheck
npm run build
```
`VITE_GEMINI_KEY` in `.env.local` is an optional local shortcut. It is read at build time and would end up in the bundle, so never set it for a deployed build.

## Security and privacy
There is no AUGUR backend, database or login. With offline translation no external request is made. With live translation your question, the program text (including any What-If edits) and your key go to the provider you chose, and nowhere else. The solver, the explanations and the certificate digest run in your browser. Full threat model: [docs/SECURITY.md](docs/SECURITY.md).

## Known gaps
- One program at a time, one query, one proof. You can edit a bundled program in the tab, but you cannot upload your own file.
- The failure trace keeps the longest dead end as a tree, plus up to 50 dead ends for the summary. A very large failing search is summarised, not listed in full.
- The solver is synchronous. The step limit bounds steps, not wall time.
- The certificate proves that a program, a query and an outcome belong together. It does not sign who produced it.
- Accessibility has had a keyboard and semantic-markup pass. It has not been tested with a screen reader.

## Future possibilities
Loading a user's own rule file, a Web Worker for large programs, negation as failure, and a diff view between two runs. None of these exist today.

## License
Apache-2.0.
