# Tasks: Prolog engine

Each task ends with a file (or small set of files) that compiles cleanly under
`tsc --noEmit`. Engine tasks come before UI tasks. Run `npm run typecheck` after
each task to confirm.

---

## ~~Task 1 - Project scaffold~~ ✅
**Goal:** a compiling, empty project.

Files to create:
- `package.json` - scripts: `dev`, `build`, `typecheck`, `test`
- `tsconfig.json` - strict mode, `moduleResolution: bundler`, `jsx: react-jsx`
- `vite.config.ts` - React plugin, `test: { globals: true }`
- `src/main.tsx` - mounts `<div id="root"/>`, no logic
- `src/vite-env.d.ts` - `/// <reference types="vite/client" />`

Dependencies to install: `react`, `react-dom`, `vite`, `@vitejs/plugin-react`,
`typescript`, `vitest`, `fast-check`, `@types/react`, `@types/react-dom`.

Acceptance: `npm run typecheck` exits 0, `npm run build` produces `dist/`.

---

## ~~Task 2 - `src/engine/terms.ts`~~ ✅
**Goal:** type definitions and pure term helpers that compile with no imports
from outside this file.

Exports:
- `Term`, `Clause`, `Substitution`, `Step`, `Solution` (types)
- `makeAtom`, `makeVar`, `makeNum`, `makeCompound` (constructors)
- `walkTerm(term: Term, subst: Substitution): Term`
- `applySubst(term: Term, subst: Substitution): Term`
- `termToString(term: Term): string` (for display and test assertions)

Acceptance: `npm run typecheck` exits 0. No test file yet.

---

## ~~Task 3 - `src/engine/lexer.ts`~~ ✅
**Goal:** source text → `Token[]`.

Exports:
- `Token` type: `{ kind: "atom"|"variable"|"number"|"eof"; text: string; line: number; col: number }`
- `LexError` type: `{ message: string; line: number; col: number }`
- `lex(source: string): { tokens: Token[]; errors: LexError[] }`

Rules:
- Atoms: lowercase-initial identifiers, operator symbols (`:-`, `,`, `.`, `(`,
  `)`, `=`, `<`, `>`, `=<`, `>=`), and single-quoted strings.
- Variables: uppercase-initial or `_`-initial identifiers.
- Numbers: integer and decimal literals.
- Comments: `%` to end of line, skipped.
- Unknown characters produce a `LexError` and are skipped (req 1.6).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 4 - `src/engine/parser.ts`~~ ✅
**Goal:** `Token[]` → `ParseResult`.

Exports:
- `ParseResult` type: `{ clauses: Clause[]; errors: Array<{ message: string; line: number; col: number }> }`
- `parse(tokens: Token[]): ParseResult`

Rules:
- Assign each clause a fresh variable-id counter; every occurrence of the same
  name within one clause gets the same id; different clauses get different id
  ranges (req 1.2, 1.3).
- Store `source.text` and `source.line` on each clause (req 1.7).
- Skip clauses with parse errors; add to `errors` (req 1.6).
- Facts: `head.` Body defaults to `[]`.
- Rules: `head :- goal, goal, ... .`

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 5 - `src/engine/unify.ts`~~ ✅
**Goal:** pure unification with occurs check.

Exports:
- `unify(a: Term, b: Term, subst: Substitution): Substitution | null`

Invariants (from `tech.md` and req section 2):
- Never mutates `a`, `b`, or `subst`.
- Returns a new `Map` that extends `subst` on success.
- Returns `null` on failure; `subst` is unchanged.
- Performs occurs check before binding a variable (req 2.3).
- Compounds must match name and arity (req 2.5).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 6 - `tests/properties/unify.test.ts`~~ ✅
**Goal:** four property tests for unification (correctness targets from spec).

Tests (using `vitest` + `fast-check`):

1. **Idempotence / correctness** - for any two generated terms `a` and `b`, if
   `unify(a, b, new Map())` returns `s`, then `applySubst(a, s)` and
   `applySubst(b, s)` are equal under `termToString` (req 2.1).
2. **Self-unification** - `unify(a, a, new Map())` succeeds and `applySubst(a,
   result)` equals `applySubst(a, new Map())` for any `a` (req 2.4, target 2).
3. **Failure atomicity** - when `unify` returns `null`, the input `Map` object
   is the same reference as before the call (req 2.6, target 1 partial).
4. **Occurs check** - `unify(X, f(X), new Map())` where `X` is a variable
   returns `null` (req 2.3).

Include a term generator that produces atoms, numbers, and simple compounds to
depth 3.

Acceptance: `npm test` exits 0 for this file.

---

## ~~Task 7 - `src/engine/resolve.ts`~~ ✅
**Goal:** depth-first resolver with built-ins and step counting.

Exports:
- `SolveResult` type: `{ kind: "solutions"; solutions: Solution[] } | { kind: "limit"; stepsUsed: number }`
- `solve(program: Clause[], query: Term[], opts: { maxSteps: number; maxSolutions: number }): SolveResult`

Built-ins handled inside `solve`:
- `=/2` - calls `unify`, records `result: "builtin"` (req 3.6).
- `</2`, `>/2`, `=</2`, `>=/2` - applies `applySubst` to both args, extracts
  `num` values, compares; fails if either arg is not a ground number (req 3.7).

Algorithm notes (see design.md § resolve.ts):
- Rename-apart before each clause attempt; fresh ids minted here only.
- Backtracking via stack; substitution restored by popping (req 3.5).
- Solution bindings extracted from query variables only (req 3.3).
- Step counter incremented every clause attempt; returns `limit` at `maxSteps`
  (req 5.3).
- No randomness, no `Date.now()`, no network (req 5.2, invariant 2).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 8 - `fixtures/estate.cases.json` and `tests/properties/resolve.test.ts`~~ ✅
**Goal:** regression fixture and three property tests for the resolver.

Create `fixtures/estate.cases.json`:
- Run the solver against `fixtures/estate.pl` for the following queries and
  record results:
  - `heir(X, Y)` - expect all heirs and their categories.
  - `heir(john, surviving_child)` - expect one solution.
  - `heir(susan, surviving_child)` - expect failure (empty solutions).
- Format: `[{ "query": "...", "solutions": [...] }]`

Tests in `tests/properties/resolve.test.ts`:

1. **Determinism** - for any program/query pair in a constrained generator, two
   consecutive `solve` calls return `JSON.stringify`-identical results (req 5.1,
   target 3).
2. **Bounded** - `solve` always returns (never throws) within `maxSteps` steps;
   the step count in a `limit` result is ≤ `maxSteps` (req 5.3, target 4).
3. **Fixture regression** - load `estate.pl`, parse it, and assert that each
   case in `estate.cases.json` produces the recorded solutions exactly.

Acceptance: `npm test` exits 0.

---

## ~~Task 9 - `src/engine/trace.ts`~~ ✅
**Goal:** shape flat `Step[]` into a navigable `TraceNode` tree.

Exports:
- `TraceNode` type (see design.md § trace.ts)
- `buildTree(steps: Step[]): TraceNode`
- `findClauseText(node: TraceNode): string | null` - returns
  `clause.source.text` if the node has a clause, otherwise `null`

Rules:
- Failure branches are retained as leaves with `result: "fail"` (req 4.3).
- Every node carries `sourceLine` from `clause.source.line` (req 4.4).
- The root node represents the original query goal.

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 10 - `src/translator/toQuery.ts`~~ ✅
**Goal:** one-function module that calls the translate API.

Exports:
- `TranslateResult` type: `{ kind: "query"; text: string } | { kind: "error"; message: string }`
- `translateToQuery(question: string, apiKey: string): Promise<TranslateResult>`

Rules:
- `POST` to the configured endpoint with a system prompt instructing the model
  to return only a valid Prolog query string, no prose.
- Returns `{ kind: "query", text }` on success.
- Returns `{ kind: "error", message }` on network error or non-200 response.
- Never imports from `engine/` or `ui/` (invariant 1).
- Never called by `engine/` (invariant 1).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 11 - `src/ui/Tree.tsx`~~ ✅
**Goal:** collapsible derivation tree component.

Props:
```ts
{ node: TraceNode; onSelect: (node: TraceNode) => void }
```

Rules:
- Renders the goal as a string using `termToString`.
- Shows result badge: ✓ for `match`, ✗ for `fail`, ⊕ for `builtin`.
- Nodes past depth 3 are collapsed by default; clicking a node toggles collapse.
- Clicking a node also calls `onSelect` (req 4.5).
- 200-node tree must render without jank; use React.memo on the node component.
- No page reload required (req 7.3).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 12 - `src/ui/Answer.tsx`~~ ✅
**Goal:** plain-language answer display with solution navigation.

Props:
```ts
{ solutions: Solution[]; index: number; onPrev: () => void; onNext: () => void }
```

Rules:
- Renders a human sentence derived from `bindings` of the current solution
  (req 7.1). Template: `"Answer: <key> = <value>, ..."`.
- Shows Previous / Next buttons; buttons are disabled when at the boundary
  (req 7.2).
- Stepping through solutions does not re-run the solver (req 7.2).

Acceptance: `npm run typecheck` exits 0.

---

## ~~Task 13 - `src/ui/App.tsx` and `src/main.tsx`~~ ✅
**Goal:** complete, runnable application.

State machine states: `idle | translating | confirming | running | results | limit`.

Behaviour:
- Loads `fixtures/estate.pl` via `import estateSource from "../../fixtures/estate.pl?raw"`.
- In `idle`, shows a text area for the question and a Submit button. Submit
  triggers `translateToQuery`, which calls Gemini when `VITE_GEMINI_KEY` is set
  and otherwise returns a prepared query for the demo questions (req 6.4).
- In `translating`, shows a spinner.
- In `confirming`, shows the generated (or empty) query in an editable field
  with a Run button (req 6.1, 6.3). Parses on Run; if parse fails, shows the
  error and stays in `confirming` (req 6.2).
- In `running`, calls `solve` synchronously and transitions to `results` or
  `limit`.
- In `results`, renders `<Answer>` and `<Tree>` for the current solution.
  Clicking a node in `Tree` shows the clause source text below the tree (req
  4.5). Stepping through solutions via `<Answer>` swaps the tree without
  re-running the solver (req 7.2, 7.3).
- In `limit`, shows the step count and an option to retry with a larger limit.

Acceptance: `npm run build` exits 0 and `npm run dev` loads the app in a browser
without console errors.

---

## ~~Task 14 - End-to-end smoke test~~ ✅
**Goal:** confirm the full pipeline on `estate.pl` from parse to rendered tree.

Add to `tests/properties/resolve.test.ts` (or a new file `tests/e2e.test.ts`):

1. Parse `estate.pl`, run `heir(X, Y)` with defaults, assert at least two
   solutions are returned.
2. Assert every solution's bindings contain `X` bound to a ground atom.
3. Assert the trace for the first solution contains at least one node with a
   non-null `sourceLine`.
4. Assert `buildTree` on the first solution's steps returns a root node whose
   children are non-empty.

Acceptance: `npm test` exits 0 for all test files.











## Addendum: improvement pass
Tasks 15 to 20 were added after the first submission build. Each ended with the suite green.
- ~~Task 15 - persistent substitution, linked trace path, explicit outcomes (8.1 to 8.3)~~ ✅
- ~~Task 16 - step ids, parent links, clause end line (8.4, 8.5)~~ ✅
- ~~Task 17 - `src/explanations/` decision summary with per-statement status (8.6)~~ ✅
- ~~Task 18 - out-of-scope refusal and program scope metadata (8.7)~~ ✅
- ~~Task 19 - `src/ui/runQuery.ts` as the only path from query text to the solver (8.8)~~ ✅
- ~~Task 20 - trust-boundary status strip, summary view, proof inspector links~~ ✅
