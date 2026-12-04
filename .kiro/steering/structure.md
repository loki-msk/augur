# Structure

```
augur/
├── .kiro/
│   ├── steering/
│   │   ├── product.md
│   │   ├── tech.md
│   │   ├── structure.md
│   │   └── invariants.md        # the three rules, always included
│   ├── specs/
│   │   └── prolog-engine/
│   │       ├── requirements.md
│   │       ├── design.md
│   │       └── tasks.md
│   ├── hooks/
│   │   └── property-gate.json   # run properties when engine/ changes
│   └── agents/
│       └── adversary.json       # tries to break the solver, no write tools
├── src/
│   ├── engine/
│   │   ├── lexer.ts
│   │   ├── parser.ts
│   │   ├── terms.ts
│   │   ├── unify.ts
│   │   ├── resolve.ts
│   │   └── trace.ts
│   ├── translator/
│   │   └── toQuery.ts
│   ├── ui/
│   │   ├── App.tsx
│   │   ├── Tree.tsx
│   │   └── Answer.tsx
│   └── main.tsx
├── fixtures/
│   ├── estate.pl
│   └── estate.cases.json
├── tests/
│   └── properties/
│       ├── unify.test.ts
│       └── resolve.test.ts
├── LICENSE
└── README.md
```

## Rules

- One spec. Do not create a second one unless the first is complete.
- `fixtures/estate.pl` is the only program used in the demo. It is read-only.
- Every file in `src/engine/` must be reachable from `resolve.ts`.
