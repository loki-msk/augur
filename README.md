# AUGUR

**From natural-language questions to verifiable logical proofs.**

Ask in plain English. Inspect the query. Approve the execution. See exactly which rules produced the answer, including why an answer failed.

**AI translates. Logic decides. You inspect the proof.**

AUGUR turns a question into one logical query, shows you the query, and runs it only when you approve. A deterministic engine written in TypeScript runs the query against a fixed set of facts and rules. The result is a proof, or a failure trace, that points at the exact clauses behind every step. A model never produces or sees the answer.

[Live demo](https://loki-msk.github.io/augur/) | Kiroween 2026, Resurrection | [How Kiro was used](KIRO.md) | [Demo script](docs/DEMO_SCRIPT.md)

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
- The query is parsed with the engine's grammar and every predicate and arity is checked against the program. A rejected query never reaches the solver.
- The solver runs locally in your browser. It has no network, clock or randomness. Same program and query give the same solutions, in the same order, with the same trace.
- The status strip at the top of the page shows which stage you are in, using only states the app is really in.

## Try it in 60 seconds

1. Open the [live demo](https://loki-msk.github.io/augur/). No key is needed.
2. Click **Who inherits Mary's estate?**. The query `heir(X, Basis)` appears. Nothing has run.
3. Click **Approve and run**. Three proofs are found.
4. Click **Next proof** twice, then **show in proof** beside `parent(susan, emma). (line 8)`. The node is selected, line 8 of the will highlights, and the inspector explains the binding.
5. **Ask another question**, then **Does Noah inherit?**. Read why it fails.
6. Open the **Benefits** tab and ask **Is Cleo eligible?** then **Is Dev eligible?**.
7. Type **How much tax does Noah need to pay?** to see an out-of-scope refusal.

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
| Estate | `fixtures/estate.pl` | Who inherits? Does Noah inherit? |
| Benefits | `fixtures/benefits.pl` | Is Cleo eligible? (disability limit) Is Dev eligible? (5200 =< 4200 is false) |

Each program lists what it can answer, what it cannot, and the predicates a query may use ("Supported by this program" on the question screen). A question outside that scope is refused. It is not translated into a different question.

## Why not just ask a chatbot?

| | Chatbot | AUGUR |
|---|---|---|
| Produces the answer | the model | the solver |
| Explanation | generated text | the execution trace |
| Same question twice | may differ | identical |
| Failure | "I couldn't find..." | the clauses tried and the comparison that was false |
| Unsupported question | often answered anyway | refused, nothing runs |
| Human check | after the fact | before execution |

## Real-world applications

These are potential applications. AUGUR is a demonstration with two small sample programs. It is not deployed in any of these settings and has no integrations.

- **Financial services:** which rule produced a limit or a flag.
- **Government benefit eligibility:** why a household qualifies or does not.
- **Enterprise policy decisions:** which clause of a policy applied.
- **Business rule debugging:** which branch of a rule set fired.

## Architecture

```
src/engine/        lexer, parser, terms, unification, SLD resolution, trace   (pure TypeScript)
src/explanations/  decision summary and step explanations, from solver results only
src/translator/    question to query text; provider adapters; offline fallback
src/programs/      the programs, with example questions and scope metadata
src/ui/            React views; runQuery.ts is the only path from query text to the solver
fixtures/          estate.pl, benefits.pl, estate.cases.json
.kiro/             spec, steering, property-gate hook, adversary agent
```

`src/engine/` imports nothing outside itself. `src/explanations/` imports only from `src/engine/`.

## Technical implementation

- **Terms:** atoms, variables (numeric ids, never names, during solving), numbers, compounds.
- **Unification:** occurs check, no mutation of inputs. Substitutions are persistent layers, so extending one is O(1). This removed a quadratic cost: a 10,000-step left-recursive query went from about 2.5 s to about 0.2 s.
- **Resolution:** depth first, left to right, clauses in source order, backtracking, clause variables renamed apart each time. Built-ins: `=`, `<`, `>`, `=<`, `>=`.
- **Outcomes:** solutions (success, with a `truncated` flag if the 50-solution cap ended the search), an empty list (logical failure, with dead ends), or `limit` (incomplete, `maxSteps` of 10,000 reached, partial solutions kept).
- **Provenance:** each step has an id, its parent step's id, the clause, and the clause's first and last source line. The proof tree is built from those links.
- **Explanations:** `src/explanations/summary.ts` reads the result and nothing else. No model call.
- **Limits:** `maxSteps` bounds the number of resolution steps, not memory or time per step. The solver runs on the main thread. The bundled programs finish in a few milliseconds. A Web Worker was evaluated and not added; see [docs/SECURITY.md](docs/SECURITY.md).

## Testing

118 tests in 15 files, run with Vitest and fast-check.

- **Properties:** unification (success makes both terms identical, `unify(a, a)` changes nothing, failure leaves the input untouched, the occurs check); resolution (two runs give identical output, `maxSteps` is respected, including on recursive programs); the persistent substitution against a plain `Map` model; step ids and parent links on generated queries.
- **Golden and regression:** `estate.cases.json`; Noah's 12-step failure trace; benefits expected solutions; Cleo and Dev summaries including the `5200 =< 4200` comparison.
- **Outcome distinctions:** logical failure, head mismatch, not reached, step limit with partial solutions, solution cap.
- **Approval boundary:** empty, malformed, multi-statement, rule-shaped, unknown-predicate, wrong-arity, variable, number and over-long queries never reach the solver (checked with a spy). Hostile model output (`assertz`, `retract`, `call`, `:-`, `;`) is rejected.
- **Scope:** out-of-scope questions are refused offline; every example question still translates.
- **Providers:** request shape and reply parsing for each provider, https-only endpoints, no key in URLs or error messages, cancellation, specific messages for 401, 404 and 429.
- **Journey:** question, translation, approval, validation, execution, summary, for success and failure.
- **Performance:** left recursion, a branching program, a 2,000-fact base.

Live provider calls are not part of the test suite: tests mock `fetch`. Header-based Gemini authentication has not been checked against the live service.

## Live AI translation and API keys

The app works with no key. Offline mode uses prepared translations for the example questions, and the badge says "offline translation". The solver is identical either way.

To let a model translate any question, open **Want live AI translation?**, choose a provider and paste a key.

| Provider | Default model | Key from |
|---|---|---|
| Google Gemini | `gemini-3.5-flash` (falls back to `gemini-3.6-flash`) | aistudio.google.com/apikey |
| OpenAI | `gpt-4o-mini` | platform.openai.com/api-keys |
| Anthropic Claude | `claude-haiku-4-5` | console.anthropic.com/settings/keys |
| Other (OpenAI-compatible) | your choice | OpenRouter, Groq, a local Ollama |

The default model names are taken from `src/translator/providers.ts`. Provider model names change; set your own in the model field if one is rejected (the error says "Check the model name").

- The key is held in `sessionStorage` for that tab and is gone when the tab closes. **Clear** removes it sooner.
- It is sent only to the provider's host, shown in the box. Gemini receives it in a header. A custom endpoint must be https (http only for localhost).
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

There is no AUGUR backend, database or login. With offline translation no external request is made. With live translation your question, the program text and your key go to the provider you chose, and nowhere else. The solver and the explanations run in your browser. Full threat model: [docs/SECURITY.md](docs/SECURITY.md).

## Scope and limitations

- One program at a time, one query, one proof. You cannot upload your own program.
- A Prolog subset: no cuts, no negation as failure, no lists, no arithmetic beyond the five comparisons. Comparing an unbound variable fails.
- The facts and rules are trusted inputs. AUGUR does not check that they are true, and it does not establish legal validity.
- The failure trace keeps the longest dead end as a tree, plus up to 50 dead ends for the summary. A very large failing search is summarised, not listed in full.
- A valid but wrong query is possible. You are expected to read it.
- The solver is synchronous. The step limit bounds steps, not wall time.
- This is a demonstration, not a production decision-making platform.
- Accessibility has had a keyboard and semantic-markup pass. It has not been tested with a screen reader.

## Future possibilities

Loading a user's own rule file with validation, a Web Worker for large programs, negation as failure, and a diff view between two runs. None of these exist today.

## License

Apache-2.0.
