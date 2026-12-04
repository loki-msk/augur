# Tech

## Stack

- TypeScript, strict mode
- Vite + React 19
- No backend, no database, no auth
- Deploys as static files to GitHub Pages
- Vitest + fast-check for properties

The engine is written from scratch. No Prolog library is permitted. The point of
the project is the interpreter; importing one would delete the submission.

## Architecture

```
ui/          React views: question, query, derivation tree, answer
engine/      tokens -> terms -> clauses -> unify -> resolve -> solutions
engine/trace records every resolution step into a derivable tree
translator/  natural language -> query text (the only model call)
```

Three rules that must hold at all times:

1. `engine/` imports nothing from `ui/` and nothing from `translator/`.
2. `engine/` contains no network calls, no randomness, no `Date.now()`.
3. `translator/` output is always displayed before `engine/` executes it, and reaches the solver only through `ui/runQuery.ts`.

## Data model

```ts
type Term =
  | { kind: "atom"; name: string }
  | { kind: "var"; name: string; id: number }
  | { kind: "num"; value: number }
  | { kind: "compound"; name: string; args: Term[] };

type Clause = {
  head: Term;
  body: Term[];
  source: { text: string; line: number };
};

type Substitution = Map<number, Term>;

type Step = {
  id: number;             // unique within one solve
  parent: number | null;  // the step whose clause body held this goal
  depth: number;
  goal: Term;
  clause: Clause | null;
  result: "match" | "fail" | "builtin";
};

type Solution = { bindings: Record<string, string>; proved: Term[]; steps: Step[] };
```

## Invariants

- Unification never mutates its inputs.
- A variable is identified by a numeric id, never by name, during solving.
- Resolution order is fixed: depth first, left to right, clauses in source order.
- Every solution carries the steps that produced it.
- The solver returns at most `maxSolutions`. The demo sets it to 50.
- The solver stops at `maxSteps`, default 10000, and reports a limit, never hangs.

## Performance

- Bundled programs: 16 and 12 clauses, a few milliseconds per query.
- UI must render a tree of 200 nodes without jank.
- No animation longer than 200 ms.

## Testing

- Vitest for unit tests.
- fast-check properties on unification, resolution, the persistent substitution and trace provenance.
- Fixture programs in `fixtures/` are used by both tests and the demo.

## Deployment

Static build, published to GitHub Pages by `.github/workflows/deploy.yml`. One URL.
No environment variables are required. The visitor's own key lives in session storage. `VITE_GEMINI_KEY` is a local-development convenience only and must not be set for a deployed build.
