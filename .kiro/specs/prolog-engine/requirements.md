# Requirements: Prolog engine

## 1. Terms and parsing

**1.1** The system SHALL represent every term as exactly one of: atom, variable, number, or compound.

**1.2** WHEN a variable name appears more than once inside one clause, THE SYSTEM SHALL treat every occurrence as the same variable.

**1.3** WHEN two clauses each define a variable named `X`, THE SYSTEM SHALL treat those variables as distinct.

**1.4** WHEN given program text, THE SYSTEM SHALL parse both facts of the form `head.` and rules of the form `head :- body.`

**1.5** WHEN a clause body contains multiple goals, THE SYSTEM SHALL treat them as a conjunction evaluated left to right.

**1.6** WHEN a clause contains a syntax error, THE SYSTEM SHALL report the line and column and SHALL NOT load that clause.

**1.7** The system SHALL retain the original source text and line number of every clause.

## 2. Unification

**2.1** WHEN two terms are unified, THE SYSTEM SHALL produce a substitution under which both terms are syntactically identical, or SHALL report failure.

**2.2** WHEN a variable is compared, THE SYSTEM SHALL dereference it through the current substitution before comparison.

**2.3** IF a variable would be bound to a term containing that same variable, THEN THE SYSTEM SHALL fail unification (occurs check).

**2.4** The system SHALL NOT mutate any term passed into unification.

**2.5** WHEN unification of two compound terms succeeds, THE SYSTEM SHALL require identical names and identical arity.

**2.6** WHEN unification fails, THE SYSTEM SHALL leave the incoming substitution unchanged.

## 3. Resolution

**3.1** WHEN a query is submitted, THE SYSTEM SHALL resolve it depth first, left to right, trying clauses in source order.

**3.2** WHEN a subgoal matches several clauses, THE SYSTEM SHALL attempt each in order and SHALL backtrack when a later subgoal fails.

**3.3** WHEN every subgoal succeeds, THE SYSTEM SHALL emit a solution containing the bindings of the query variables only.

**3.4** WHEN no solution exists, THE SYSTEM SHALL report failure and SHALL NOT emit partial bindings.

**3.5** WHEN a solution is emitted, THE SYSTEM SHALL restore the substitution to its state before that solution so later solutions can be found.

**3.6** The system SHALL support the built-in predicate `=/2` for explicit unification.

**3.7** The system SHALL support the built-in predicates `</2`, `>/2`, `=</2`, `>=/2` for numeric comparison.

## 4. Proof tree

**4.1** The system SHALL record, for every resolution step, the selected goal, the clause used, the depth, and whether the step matched failed or used a built-in.

**4.2** WHEN a solution is emitted, THE SYSTEM SHALL produce a derivation tree whose root is the query and whose leaves are matched facts or built-ins.

**4.3** WHEN a branch fails, THE SYSTEM SHALL retain that branch in the trace with a failure reason.

**4.4** The system SHALL associate every node in the derivation tree with the source line of the clause that produced it.

**4.5** WHEN the user selects a node, THE SYSTEM SHALL display the source text of the clause behind that node.

## 5. Determinism and limits

**5.1** WHEN the same program and query are executed twice, THE SYSTEM SHALL produce identical solutions in identical order.

**5.2** The system SHALL NOT use randomness, wall-clock time, or environment state during resolution.

**5.3** WHEN the number of resolution steps exceeds `maxSteps`, THE SYSTEM SHALL stop and report a limit rather than hang.

**5.4** WHEN the number of solutions reaches `maxSolutions`, THE SYSTEM SHALL stop searching.

## 6. Translation

**6.1** WHEN a question is submitted in natural language, THE SYSTEM SHALL display the generated query before executing it.

**6.2** IF the generated query fails to parse, THEN THE SYSTEM SHALL show the parse error and SHALL NOT execute.

**6.3** The system SHALL NOT execute any query the user has not seen.

**6.4** WHEN no translation service is configured, THE SYSTEM SHALL allow the user to type a query directly.

## 7. Presentation

**7.1** WHEN a solution is shown, THE SYSTEM SHALL display the answer in plain language above the derivation tree.

**7.2** WHEN multiple solutions exist, THE SYSTEM SHALL let the user step through them without re-running the solver.

**7.3** The system SHALL render the derivation tree without requiring a page reload.

## Correctness targets

These requirements are property-shaped and must be covered by generated tests:

- 2.1, 2.4, 2.6 (unification is total, pure, and atomic)
- 3.1, 3.5 (search order is stable and substitutions restore)
- 5.1, 5.2 (resolution is deterministic)
- 5.3 (resolution is bounded)

Property sketch, to be written as executable tests by the agent:

1. For any terms `a` and `b`, if `unify(a, b)` succeeds with `s`, then walking `a` and `b` under `s` yields identical structures.
2. For any term `a`, `unify(a, a)` succeeds with an empty substitution and leaves `a` unchanged.
3. For any program and query, two consecutive runs produce byte-identical solution lists.
4. For any program and query, either a solution or a limit is reported within `maxSteps` steps; the solver never fails to return.

## 8. Outcomes, provenance and explanations (added in the improvement pass)
**8.1** WHEN the search ends because every alternative is exhausted and no solution exists, THE SYSTEM SHALL report a logical failure together with the dead ends it reached.
**8.2** WHEN the search ends because `maxSteps` was reached, THE SYSTEM SHALL report an incomplete execution, SHALL keep any solutions already found, and SHALL NOT report it as a logical failure.
**8.3** WHEN the search ends because `maxSolutions` was reached while alternatives remained, THE SYSTEM SHALL mark the result as truncated.
**8.4** THE SYSTEM SHALL give every step an id unique within one solve and the id of the step whose clause body contained its goal, and SHALL build the proof tree from those links.
**8.5** THE SYSTEM SHALL retain the first and last source line of every clause.
**8.6** THE SYSTEM SHALL derive every decision summary from the solver result alone, SHALL NOT call a model, and SHALL label each statement as holding, failed, head mismatch, not reached, or stopped.
**8.7** WHEN a question is outside what the selected program can answer, THE SYSTEM SHALL say so and SHALL NOT generate or run a query for a different question.
**8.8** WHEN the query text changes, THE SYSTEM SHALL validate the current text again before any execution, and a rejected query SHALL NOT reach the solver.
