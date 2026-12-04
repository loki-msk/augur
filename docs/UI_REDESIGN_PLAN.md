# AUGUR UI redesign plan

Scope: presentation only. The lexer, parser, unifier, resolver, query validation, providers,
translators, fixtures, trace generation and source-line mapping are not touched.

## 1. What exists today

- React 19 + Vite + TypeScript, one global `src/ui/styles.css`, no router, no state library.
- `App.tsx` owns all state (phase, query, result, selected node) and renders every section.
- Pure modules supply all displayed facts: `runQuery`, `buildTree`, `summarize`, `explainStep`.
- Tests cover the engine, translators, summary and explanations. None import UI code.

## 2. Problems (confirmed in the code)

| Problem | Where |
| --- | --- |
| Six large workflow cards plus a zone legend and status line | `Workflow.tsx` |
| Question screen shows the full program, API panel, scope list and trust text at once | `App.tsx` grid, `KeyBox`, `Program` |
| Proof tree is a small block below the result, source sits in a different column | `App.tsx`, `Tree.tsx` |
| Verdict is a small mono label; the answer is one 30px line | `Answer.tsx` |
| Rules/facts are long sentences ("... (lines 11-13) applied to ... Its conditions: ...") | `Summary.tsx` |
| Selecting a node does not scroll the source; no bindings panel | `Program.tsx`, `App.tsx` |
| 10-11px text in many places | `styles.css` |
| Trust boundary and "Why Prolog" occupy the main flow | `App.tsx` |

## 3. Information architecture

One continuous page, three experiences driven by the existing `phase` state.

1. **ASK** (`idle`, `translating`, `confirming`): question card, then query review and approval.
2. **UNDERSTAND** (`results`): decision card, solution selector, evidence (rules, facts).
3. **VERIFY** (`results`, below): proof explorer with tree and source inspector.

Secondary content moves out of the main flow:

- Rulebook source and "what this program can answer": drawer opened from one line.
- Live-translation settings: collapsed bar with a status indicator.
- Trust boundary: compact band at the bottom.
- Why Prolog, unification, SLD resolution, deterministic execution: "How it works" dialog.

## 4. Components (flat in `src/ui`, following existing convention)

| Component | Replaces | Notes |
| --- | --- | --- |
| `AppHeader` | masthead | logo, tagline, supporting line |
| `WorkflowStepper` | `Workflow` | one-row stepper, same stage/state logic, `statusText` kept |
| `ProgramSelector` | picker chips | radio cards from `ProgramDef` (label, description) |
| `QuestionPanel` | idle panel | large textarea, examples from `def.examples` |
| `QueryReview` | translating + confirming panels | editable query, copy, approve |
| `KeyBox` (restyled) | API panel | collapsible "Live AI translation · Optional" |
| `RulebookViewer` + `Dialog` | `Program` aside | drawer around `SourceInspector` |
| `SourceInspector` | `Program` | line numbers, fact/rule gutter, selected-clause highlight, scrolls to line |
| `DecisionSummary` | `Answer` | status, serif decision, metadata row, solution selector |
| `Evidence` | `Summary` | rules/facts as expandable, clickable lists |
| `ProofExplorer` + `Tree` | proof panel + `Tree` | two panels, keyboard tree, step navigation, node detail |
| `TrustBoundary`, `About` | trust + story | compact band, dialog |

Logic added outside React:

- `explanations/step.ts`: `nodeBindings(node)` returns the same bindings `explainStep` already
  prints, as structured pairs. `explainStep` output is unchanged.
- `explanations/answer.ts`: pure functions that turn a solver result into the decision sentence
  and the per-solution label (moved out of `Answer.tsx`, built from `solution.proved`).
- `ProgramDef.description`: one line per program for the selector.

## 5. Layouts

- **Desktop (>= 1000px)**: 1120px column. Proof explorer is two columns, tree 48% / inspector 52%,
  each panel `max-height: min(72vh, 720px)` with its own scroll.
- **Tablet (700-999px)**: single column, explorer panels stacked with reduced padding; evidence in one column.
- **Mobile (< 700px)**: question card first, stepper scrolls horizontally, selectors scroll
  horizontally, tree above source, a "selected step" strip under the tree jumps to the source.

## 6. Design tokens

Defined once in `:root` in `styles.css`: backgrounds (`--bg`, `--bg-2`, `--card`, `--card-hi`),
gold (`--gold`, `--gold-muted`), status (`--ok`, `--fail`, `--warn`), text (`--text`, `--text-2`,
`--text-3`), borders, radii (`--r-sm/md/lg`), shadows, spacing scale, type scale, and one focus ring.
Muted text is `#8A8376` rather than `#777166` so small labels stay at or above 4.5:1 on `#0B0A08`.
Gold is used for the primary action, active step, selected node and selected source clause.

## 7. Interaction

- Tree: arrow keys (up/down/left/right/home/end), roving tabindex, caret toggles, expand/collapse all,
  previous/next step, "same clause" markers on nodes that share the selected clause.
- Evidence items and failure reasons select a proof node, open its ancestors and scroll to the proof.
- Source inspector scrolls inside its own container, smooth unless reduced motion is requested.
- Failure results auto-select the failed predicate from the recorded trace.
- Copy query with confirmation. Spinner on Ask. Dialog closes on Esc and backdrop click.

## 8. Result states

| State | Label | Source of truth |
| --- | --- | --- |
| Solutions found | DECISION ESTABLISHED | `result.solutions.length > 0` |
| No solution | NO SOLUTION FOUND | `kind: "solutions"` with zero solutions, failure trace |
| Limit reached | EXECUTION INCOMPLETE | `result.kind === "limit"` |
| Rejected query | shown in the review step, never executed | `runQuery` |

## 9. Risks

- **Selection state moves from node object to node id.** Trees are rebuilt per solution, so ids are safer.
  Mitigation: derive the node from the current tree and fall back to a default.
- **Native `<dialog>`** for drawer and About. Mitigation: it is supported by all current browsers; verified in Chromium.
- **Old Playwright scripts** in `.shots/` and `scripts/` reference removed class names. They are dev artifacts and are not part of `npm test`.
- **Copy** uses `navigator.clipboard`, wrapped in try/catch; unavailable clipboards show no false confirmation.

## 10. Validation

`npm test`, `npm run typecheck`, `npm run build`, then a Playwright pass at 1440, 1024, 768 and 390px
covering the flows in the brief, with a horizontal-overflow check.
