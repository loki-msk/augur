# AUGUR demo script

Use **offline translation** for the recording: no key, no network, and the same result every take. Every question below is covered by the prepared translations and by `tests/pipeline.test.ts`.

Setup: open the live demo (or `npm run dev`), leave the key box closed. The badge next to **Ask AUGUR** says "offline translation". Window about 1280 px wide.

The status strip under the title always shows where you are. Point at it each time it changes.

## 60 seconds

| Time | Action | What appears | Say |
|---|---|---|---|
| 0:00 | Idle screen | tagline, strip, estate question | "AUGUR turns a plain-English question into a proof you can inspect. AI translates. Logic decides." |
| 0:08 | Click **Who inherits Mary's estate?** | query `heir(X, Basis)`, status "Query awaiting your approval. Nothing has run." | "The AI wrote one line. Nothing has run. I can edit it." |
| 0:18 | Click **Approve and run** | "Proven: heir(john, surviving_child)", 3 solutions | "The engine, not the model, found three proofs." |
| 0:28 | Click **Next proof** twice, then **show in proof** next to `parent(susan, emma). (line 8)` | tree opens, node selected, line 8 of the will highlighted, "Line 8 is a fact. It matches parent(susan, C) with C = emma." | "Emma inherits because Susan died, and this exact line says Emma is Susan's child." |
| 0:42 | **Ask another question**, click **Does Noah inherit?**, **Approve and run** | "Not proven", failure summary naming `parent(susan, noah)` | "A no is also explained. These are the clauses it tried." |
| 0:55 | Point at the strip | "ENGINE: DETERMINISTIC, NO MODEL INVOLVED" | "The model never sees the answer." |

## 2 minutes

Everything in the 60-second run, then:

| Time | Action | Expected | Say |
|---|---|---|---|
| 1:00 | Type **How much tax does Noah need to pay?** and click **Ask AUGUR** | "Outside the scope of this program. No query was generated and nothing was executed." | "A chatbot would invent a number. AUGUR refuses, because the will has no tax rule." |
| 1:15 | Click the **Benefits** tab, click **Is Cleo eligible?**, **Approve and run** | "Proven: eligible(cleo, disability_limit)"; rule on lines 18-22; comparison `2900 =< 3200 holds.` | "Cleo's income is over the standard limit of 2,600 but under the disability limit of 3,200. Same engine, different rules." |
| 1:40 | **Ask another question**, **Is Dev eligible?**, **Approve and run** | "Not proven"; "The comparison 5200 =< 4200 is false."; `has_disability(dev) cannot be proved` | "Dev fails on a number, and the disability route is closed because Dev has no disability fact." |

## 3 minutes

The 2-minute run, with these additions.

| Time | Action | Expected | Say |
|---|---|---|---|
| 0:50 (during Emma) | Click the `parent(susan, C)` node | highlighted line 8 and the clause text under the tree | "Level one is the summary. Level two is the proof. Every item links to the real clause." |
| 2:00 | **Ask another question**, click **Is Dev eligible?**, and when the query appears, replace its text with `assertz(eligible(dev, x))` and click **Approve and run** | red message "The query calls assertz/1. This program defines ..." and status "Query rejected by validation. Nothing was executed." | "Even if a model wrote this, it cannot reach the solver. The program is read-only." |
| 2:20 | Edit it back to `eligible(dev, W)` and run | status returns to the approval stage, then result | "Edit the query and the check starts again." |
| 2:35 | Scroll to **The trust boundary** | four bullets | "The model translates. You approve. The engine decides. The proof is the engine's own record." |
| 2:50 | Closing | | "AI understands the question. Logic establishes the answer. Every decision comes with a proof you can inspect." |

## Numbers to expect

- Estate "Who inherits": 3 solutions with 4, 5 and 13 resolution steps. The John line is `heir(john, surviving_child)`.
- Noah: 0 solutions, 12 trace steps.
- Dev: 0 solutions, 10 trace steps.
- Benefits "Who is eligible": Ana (standard), Ben (standard), Cleo (disability).

## If live translation is on and fails

The app falls back by itself when the question is one it knows: you see "Showing a prepared translation instead" and the badge reads "prepared example". For a question it does not know, you see the out-of-scope notice.

Recovery steps:

1. Click **Cancel** if the request is still pending (it times out after 20 seconds anyway).
2. Open **Want live AI translation?** and click **Clear**, or reload the page: session storage is gone and the app is offline again.
3. Click one of the example chips. They always work offline.

## Visual moments to hold for

- The strip's dashed "model: probabilistic" box beside the solid "engine: deterministic" bar.
- The highlighted line in the will after **show in proof**.
- The red `✗ FAILED` leaves with the word "failed" beside the symbol.
- The "Outside the scope" notice, with no query box.
