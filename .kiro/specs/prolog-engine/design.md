# Design: Prolog engine

## Overview

AUGUR is a static single-page application. The browser holds the full Prolog
program text, runs the engine, renders the derivation tree, and optionally calls
a translation API. There is no server for the core path.

The source is split into four directories that reflect strict dependency ordering:

```
engine/      pure logic - no DOM, no network, no randomness
translator/  one model call; engine-unaware
ui/          React views; imports engine and translator
fixtures/    checked-in programs used by tests and the demo
```

The three hard rules from `tech.md` hold at all times:

1. `engine/` imports nothing from `ui/` or `translator/`.
2. `engine/` makes no network calls, uses no randomness, and never reads
   `Date.now()`.
3. Translator output is always shown to the user before the engine executes it.

---

## Data model

The types below are the single source of truth. They are defined once in
`src/engine/terms.ts` and re-exported from each layer that needs them.

```ts
type Term =
  | { kind: "atom"; name: string }
  | { kind: "var"; name: string; id: number }
  | { kind: "num"; value: number }
  | { kind: "compound"; name: string; args: Term[] };

type Clause = {
  head: Term;
  body: Term[];            // empty for facts
  source: { text: string; line: number };
};

type Substitution = Map<number, Term>;

type Step = {
  depth: number;
  goal: Term;
  clause: Clause | null;   // null for built-ins
  result: "match" | "fail" | "builtin";
};

type Solution = { bindings: Record<string, string>; steps: Step[] };
```

Variables are identified by numeric `id` during solving, never by name. Two
clauses with a variable named `X` get different ids during the rename-apart
step in the resolver; within one clause every occurrence of `X` shares the same
id.

---

## Engine layer (`src/engine/`)

### `terms.ts`

Exports the type definitions above and three helpers:

- `makeAtom(name)`, `makeVar(name, id)`, `makeNum(value)`, `makeCompound(name, args)`
- `walkTerm(term, subst)` - dereferences a variable chain without recursing into
  compound arguments; used inside unification.
- `applySubst(term, subst)` - fully substitutes all variables, producing a
  ground-or-partial term for display.

No side-effects. No imports outside this file.

### `lexer.ts`

Converts a source string into a flat `Token[]`. Token kinds:

| Kind | Examples |
|---|---|
| `atom` | `mary`, `child_of`, `:-`, `.`, `,`, `(`, `)` |
| `variable` | `X`, `Child`, `_Foo` |
| `number` | `42`, `3.14` |
| `eof` | (sentinel) |

Each token carries `{ line, col }`. The lexer is a single-pass character scan.
It reports a `LexError` with line and column for any character it cannot
classify (req 1.6).

### `parser.ts`

Takes a `Token[]` and returns `ParseResult`:

```ts
type ParseResult = {
  clauses: Clause[];
  errors: Array<{ message: string; line: number; col: number }>;
};
```

The parser is a recursive-descent reader:

- A **fact** is `functor.` or `atom.`
- A **rule** is `head :- body.` where body is a comma-separated goal list.
- Terms are parsed with standard Prolog precedence (atoms, variables, numbers,
  and compound terms `f(a, b)`).

Each successfully parsed clause is assigned a fresh variable-id counter scoped
to that clause, satisfying req 1.2 and 1.3. Source text and line number are
stored on `Clause.source` (req 1.7). Clauses with errors are skipped; the error
is included in `ParseResult.errors` (req 1.6).

### `unify.ts`

Exports one function:

```ts
function unify(a: Term, b: Term, subst: Substitution): Substitution | null
```

The function:

1. Dereferences both terms through `subst` via `walkTerm`.
2. If both are the same variable id, returns `subst` unchanged.
3. If one is a variable, checks the occurs check (req 2.3), then returns a new
   `Map` that extends `subst` with the binding (req 2.4 - the original `subst`
   is never mutated).
4. If both are atoms or numbers, compares by value.
5. If both are compounds, checks name and arity (req 2.5), then recurse over
   argument pairs; each step extends the substitution or returns `null`.
6. On failure, returns `null` without touching the input `subst` (req 2.6).

### `resolve.ts`

Exports:

```ts
function solve(
  program: Clause[],
  query: Term[],
  opts: { maxSteps: number; maxSolutions: number }
): SolveResult

type SolveResult =
  | { kind: "solutions"; solutions: Solution[] }
  | { kind: "limit"; stepsUsed: number }
```

Algorithm:

1. **Rename apart** - before trying a clause, generate fresh variable ids for
   all variables in that clause. This is the only place variable ids are minted.
2. **Depth-first, left-to-right** - the resolver maintains a stack of
   `{ goals: Term[], subst: Substitution, steps: Step[] }` frames. It pops the
   first goal from the current frame and tries matching clauses in source order
   (req 3.1).
3. **Built-ins** - `=/2` calls `unify` and records a `builtin` step. The
   arithmetic comparisons (`<`, `>`, `=<`, `>=`) evaluate both arguments with
   `applySubst`, extract numbers, compare, and either succeed with the current
   substitution or fail (req 3.6, 3.7).
4. **Backtracking** - on failure the resolver pops the stack and tries the next
   clause. Solution substitutions are restored (req 3.5).
5. **Solution capture** - when `goals` is empty, extract query-variable bindings
   with `applySubst` and push to the solution list (req 3.3). Search continues
   to find up to `maxSolutions` solutions.
6. **Step counting** - every clause attempt increments a counter. When it
   reaches `maxSteps` the resolver returns `{ kind: "limit" }` (req 5.3, 5.4).
7. **Determinism** - the algorithm reads no external state; given the same input
   it produces the same output in the same order (req 5.1, 5.2).

### `trace.ts`

Wraps `solve` and shapes the flat `Step[]` from each solution into a tree:

```ts
type TraceNode = {
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
  depth: number;
  children: TraceNode[];
  sourceLine: number | null;
};

function buildTree(steps: Step[]): TraceNode
```

The tree is built by walking the step list and nesting nodes by depth. Failure
branches are retained as leaves with `result: "fail"` (req 4.3). Every node
carries the source line from `clause.source.line` (req 4.4). The derivation
root is the query; leaves are matched facts or built-ins (req 4.2).

---

## Translator layer (`src/translator/`)

### `toQuery.ts`

Exports:

```ts
async function translateToQuery(
  question: string,
  apiKey: string
): Promise<TranslateResult>

type TranslateResult =
  | { kind: "query"; text: string }
  | { kind: "error"; message: string }
```

Sends the question to the configured model with a system prompt that instructs
it to return only a valid Prolog query string. The UI displays the returned
`text` to the user before passing it to the parser (req 6.1, 6.3). If no key is
configured this function is never called; the UI falls back to a text input
(req 6.4).

---

## UI layer (`src/ui/`)

Three React components, all client-side only.

### `App.tsx`

Top-level state machine. States:

```
idle → translating → confirming → running → results
                                           ↘ limit
```

- In `translating`, calls `translateToQuery` and transitions to `confirming`.
- In `confirming`, shows the generated query in an editable field (req 6.1, 6.3).
- In `running`, calls `solve` synchronously (the demo program is small enough
  that this does not block).
- In `results`, holds `Solution[]`, the current solution index, and the trace
  tree for the displayed solution.

### `Answer.tsx`

Renders the plain-language answer for the current solution (req 7.1) and
previous/next buttons when more than one solution exists (req 7.2). Derives a
human sentence from `bindings` using simple template substitution.

### `Tree.tsx`

Renders a `TraceNode` tree as a collapsible indented list (req 7.3). No page
reload required; collapse state is React component state. Clicking a node calls
a callback that sets `App` state; `App` passes the clause source text back down
(req 4.5). Tree re-renders must handle 200 nodes without jank (from `tech.md`);
nodes are rendered lazily by collapsing by default past depth 3.

---

## Fixtures and tests

### `fixtures/estate.pl`

Read-only. The demo program. Used by both the UI (loaded at build time via
`?raw` import) and the test suite.

### `fixtures/estate.cases.json`

A checked-in list of `{ query, solutions }` pairs derived from `estate.pl`.
Tests assert that `solve` on these inputs returns exactly the recorded solutions,
giving a regression target.

### `tests/properties/unify.test.ts`

Four property checks using `fast-check`:

1. For any terms `a` and `b`, if `unify(a, b, empty)` returns `s`, then
   `applySubst(a, s)` and `applySubst(b, s)` are structurally equal (req 2.1).
2. For any term `a`, `unify(a, a, empty)` returns a substitution that is a
   superset of `empty` and leaves `a` structurally unchanged (req 2.4, corr.
   to correctness target 2).
3. For any `a`, `b`, if unification fails, the input substitution is returned
   unchanged, specifically `null` is returned and the input `Map` is the same
   object reference (req 2.6).
4. Occurs check: `unify(X, f(X), empty)` returns `null` (req 2.3).

### `tests/properties/resolve.test.ts`

Three property checks:

1. For any program and query in a constrained generator, two consecutive calls
   to `solve` return byte-identical JSON (req 5.1, 5.2).
2. `solve` always returns within `maxSteps` steps; it never throws (req 5.3).
3. If `solve` returns solutions, each solution's bindings satisfy the query
   under the program (a semantic check using `unify`).

---

## Build and deployment

```
vite build  →  dist/   (static, no env vars required for core demo)
```

The translator key is read from `import.meta.env.VITE_GEMINI_KEY` at build
time. If the variable is absent or empty, `translateToQuery` returns a prepared
query for the demo questions instead of calling the model. The build does not
fail without the key.

GitHub Pages deployment: `.github/workflows/deploy.yml` runs the tests and
`vite build` on each push to `main` and publishes `dist/`. No serverless functions
are needed.
