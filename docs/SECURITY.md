# AUGUR security and privacy

AUGUR is a static single-page app. There is no AUGUR backend, database or login. The solver runs in the visitor's browser.

## Assets

| Asset | Where it lives |
|---|---|
| The visitor's model API key | `sessionStorage` (`augur.llm`) of one tab, plus memory |
| The visitor's question | the page, and the chosen provider if live translation is on |
| The program text (facts and rules) | bundled in the JS; also sent to the provider as prompt context |
| Integrity of the answer | the solver and the program it runs |

## Trust boundaries

1. **Browser to model provider.** Crosses only when the user has set a key (or a localhost/https custom endpoint). Carries the question, the program text and the key.
2. **Model output to solver.** The model's text is untrusted data. It is only ever a candidate query string.
3. **User to solver.** The query reaches the solver only after the user clicks run on the current text.
4. **Program to solver.** The program starts as a bundled fixture. The What-If editor can change it in the visitor's tab. An edit is lexed and parsed by the engine, capped at 20,000 characters, and applied only on an explicit click. Fixtures are never written, and a query still passes `runQuery` against the edited program.

## What a model can and cannot do

The model returns text. That text is cleaned, shown to the user, and on approval passes through `runQuery`:

1. length limit (500 characters)
2. parse with the engine's own parser, wrapped as `q :- <text>.`, so a clause, a rule, a second statement or an unsupported operator is a syntax error
3. predicate check: every goal must call a predicate with the arity that the program defines, or one of `= < > =< >=`

A query therefore cannot add facts or rules, call `assertz`/`retract`/`call`, use an undefined predicate or a wrong arity, or pass a variable or number as a goal. The solver has no database-modifying built-ins at all. These cases are covered in `tests/translatorInjection.test.ts` and `tests/pipeline.test.ts`.

A model can still produce a **valid but wrong** query (for example, the wrong person). That is why the query is shown and editable before it runs, and why the result shows the query that ran.

## Threats and mitigations

| Threat | Mitigation | Remaining risk |
|---|---|---|
| Prompt injection in the question steers the model | Output is validated and shown; the model has no tools and sees no result | A wrong but valid query is possible. The user must read it. |
| Model returns hostile Prolog | Parser, predicate allowlist, arity check, length limit, no mutating built-ins | None known beyond the grammar subset |
| Key leaks in the URL | Gemini key is sent in `x-goog-api-key`, not the URL | Header use is verified by unit tests only. Checked by hand against the live Gemini API from the dev server in Chrome: the header request passed the CORS preflight and returned 200, with the key in no URL. |
| Key leaks in error text | Error messages never include browser error text, URLs or response bodies | Provider-side logs are outside AUGUR |
| Key sent to the wrong host | Host is fixed per provider; custom endpoints must be https (http only for localhost and 127.0.0.1) and may not embed credentials; the UI shows the host | A user can type any https host as a custom endpoint, and the key goes there |
| Key persists | `sessionStorage` is cleared when the tab closes; a Clear button removes it | Browser extensions and XSS could read it |
| Key baked into the bundle | The deploy workflow sets no `VITE_*` secrets; `dist/` was searched for key patterns | `VITE_GEMINI_KEY` in a local `.env.local` would be bundled if someone builds with it. It is documented as local only. |
| Runaway search freezes the tab | `maxSteps` 10,000 and `maxSolutions` 50; the persistent substitution removed quadratic copying | The cap bounds steps, not memory or time per step. A pathological bundled program could still be slow. A 10,000-step left-recursive query takes about 0.2 s; a branching one about 1.5 s. See below. |
| Hung provider | 20 s timeout and a Cancel button | None significant |
| Stale reply applies to a different program | Requests are aborted when the user goes back or switches program | None known |
| Supply chain | `npm audit` reports 0 vulnerabilities at this time; dev dependencies only plus React | Re-check before release |
| XSS | React escapes text; no `dangerouslySetInnerHTML`; model text is only put in an input value; the certificate escapes the free-text question; the build carries a CSP | None known |

## Execution limits

`maxSteps` counts clause tries and comparisons. It does not by itself bound memory or wall-clock time. The solver is synchronous on the main thread. Measured on this machine (Node 24):

- left recursion `p(X) :- p(X).` to 10,000 steps: about 0.2 s (it was 2.5 s before the substitution was made persistent)
- the same to 100,000 steps: about 2 s, no memory failure (it exhausted the heap before)
- a branching recursive program to 10,000 steps: about 1.5 s

The bundled programs finish in a few milliseconds, so a Web Worker was not added. It is the right next step if user-supplied programs are ever allowed.

## Privacy statements, checked against the code

- There is no AUGUR server. True: no request in `src/` goes anywhere except `providers.ts` endpoints.
- With **offline translation** no external request is made.
- With **live translation** the question, the program text and the key go to the chosen provider (and to nobody else). The program text is included because the prompt contains it (`toQuery.ts`).
- The solver and the summaries run locally.
- Nothing is written to `localStorage`, cookies or logs. Only `sessionStorage` holds the settings.

AUGUR cannot promise anything about what a provider does with the data it receives.

## Remaining risks

- A convincing wrong query that the user approves.
- Trusted inputs: facts and rules are assumed correct and are not checked for truth or legal validity.
- OpenAI, Anthropic and custom-endpoint adapters are covered by mocked tests only. Gemini was checked live by hand (header auth, CORS preflight, `gemini-3.5-flash` and `gemini-3.6-flash`).
- GitHub Pages cannot set headers, so the production build carries a `<meta>` Content-Security-Policy (`default-src 'none'`, scripts and styles from self only, `connect-src` limited to https and local http). It is not applied in the dev server.
