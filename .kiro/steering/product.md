# Product

## One line

AUGUR revives Prolog for the AI era. Ask a question in plain English, watch a
deterministic logic engine derive the answer, and inspect the proof.

## The problem

Prolog was the language of Japan's Fifth Generation Computer project, a national
bet on logic programming that collapsed in the early 1990s. It did not fail
because the idea was wrong. It failed because only experts could write it.

That constraint is gone. A language model can turn a human question into a
Prolog query in one step. What was missing for forty years was a translator, not
an engine.

## Who it is for

Anyone who needs an answer they can defend rather than an answer they must
trust:

- A paralegal checking how an inheritance rule applies to one family
- An analyst checking whether a benefit rule fires for one household
- An engineer checking which configuration branch actually matched

## The demo sentence

"Grandmother died. The will leaves the estate to her surviving children, and if a
child predeceased her, that child's share passes to their children. AUGUR shows
who inherits, and why."

## What it is not

- Not a chatbot. The answer comes from a solver, not a model.
- Not a Prolog IDE. One question, one derivation, one answer.
- Not a theorem prover.
- Not legal advice.

## Principles

1. The model never decides. It translates a question into a query and stops.
2. The user sees the query before it runs.
3. Every answer is inspectable down to the clause that produced it.
4. The tree is the product. If the tree is unclear, the product has failed.

## Why it exists now

Language models made the one hard part of Prolog, writing the query, cheap.
Nobody has rebuilt the experience around that change.
