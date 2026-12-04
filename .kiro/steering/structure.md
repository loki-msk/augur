# Structure

```
augur/
  .kiro/            steering, one spec (prolog-engine), property-gate hook, adversary agent
  src/engine/       lexer, parser, terms, unify, resolve, trace. Pure TypeScript.
  src/explanations/ decision summary and step explanations, derived from solver results
  src/translator/   question to query text: provider adapters and the offline fallback
  src/programs/     the programs you can pick, with scope metadata
  src/ui/           React views, runQuery.ts (query text to solver), queryCheck.ts
  fixtures/         estate.pl, benefits.pl, estate.cases.json
  tests/            unit, integration and tests/properties (fast-check)
  docs/             audit, positioning, security, demo script, final review
```

## Rules
- One spec. Requirements added later go into the same spec, in a new section.
- `fixtures/*.pl` are read-only inputs. A query can never add to them.
- Every file in `src/engine/` must be reachable from `resolve.ts`, except `lexer.ts` and `parser.ts`, which feed it.
- `src/explanations/` imports from `src/engine/` only. It never imports from `ui/` or `translator/`.