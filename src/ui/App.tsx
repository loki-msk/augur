import { useCallback, useMemo, useState } from "react";
import estateSource from "../../fixtures/estate.pl?raw";
import { lex } from "../engine/lexer.js";
import { parse } from "../engine/parser.js";
import { solve } from "../engine/resolve.js";
import { buildTree, findClauseText } from "../engine/trace.js";
import type { TraceNode } from "../engine/trace.js";
import { displayTerm } from "../engine/terms.js";
import type { Solution, Term } from "../engine/terms.js";
import { preparedQuery, translateToQuery } from "../translator/toQuery.js";
import { checkQuery } from "./queryCheck.js";
import { parseQuery } from "./parseQuery.js";
import { REFUSAL_MESSAGE } from "../translator/toQuery.js";
import { Answer } from "./Answer.js";
import { explainStep } from "./explain.js";
import { Program } from "./Program.js";
import { Tree } from "./Tree.js";

type Phase = "idle" | "translating" | "confirming" | "results";
type Source = "gemini" | "offline";

const DEFAULT_MAX_STEPS = 10_000;
const MAX_SOLUTIONS = 50;


const DEFAULT_QUESTION =
  "Mary has died. Her will leaves the estate to her surviving children, and if a child died before her, that child's share passes to their children. Who inherits?";

const EXAMPLES = [
  "Who inherits Mary's estate?",
  "Does Noah inherit?",
  "What does Susan's line receive?",
];


// The deepest failing goal is the wall the search hit; it explains the failure
// better than any prose we could hardcode.
function deepestFailure(root: TraceNode | null): TraceNode | null {
  if (root === null) return null;
  let best: TraceNode | null = null;
  const stack: TraceNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as TraceNode;
    if (node.result === "fail" && (best === null || node.depth >= (best as TraceNode).depth)) {
      best = node;
    }
    for (const child of node.children) stack.push(child);
  }
  return best;
}

function predicateOf(goals: Term[]): string | null {
  const first = goals[0];
  if (!first) return null;
  return first.kind === "compound" ? first.name : first.kind === "atom" ? first.name : null;
}

export function App() {
  // A key from .env.local works in local dev. On the deployed site the visitor
  // supplies their own, kept in sessionStorage for this tab only.
  const [userKey, setUserKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem("augur.geminiKey") ?? "";
    } catch {
      return "";
    }
  });
  const apiKey = (import.meta.env.VITE_GEMINI_KEY as string | undefined) || userKey || undefined;
  const saveKey = (value: string) => {
    const v = value.trim();
    setUserKey(v);
    try {
      if (v) sessionStorage.setItem("augur.geminiKey", v);
      else sessionStorage.removeItem("augur.geminiKey");
    } catch {
      /* storage unavailable: the key lasts until reload */
    }
  };

  const program = useMemo(() => parse(lex(estateSource).tokens), []);
  const programClauses = program.clauses;

  const [phase, setPhase] = useState<Phase>("idle");
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [queryText, setQueryText] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [goals, setGoals] = useState<Term[]>([]);
  const [solutions, setSolutions] = useState<Solution[]>([]);
  const [failureTrace, setFailureTrace] = useState<TraceNode | null>(null);
  const [failureSteps, setFailureSteps] = useState(0);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<TraceNode | null>(null);

  const ask = async (text: string) => {
    setQuestion(text);
    setMessage(null);
    setSelected(null);
    if (text.trim() === "") {
      setMessage("Type a question first.");
      return;
    }
    setPhase("translating");
    const result = await translateToQuery(text, apiKey, estateSource);
    if (result.kind === "refusal") {
      setMessage(result.message);
      setPhase("idle");
      return;
    }
    if (result.kind === "query") {
      setQueryText(result.text);
      setSource(result.source);
    } else {
      const fallback = preparedQuery(text);
      if (fallback === null) {
        setMessage(REFUSAL_MESSAGE);
        setPhase("idle");
        return;
      }
      setQueryText(fallback);
      setSource("offline");
      setMessage(`${result.message}. Showing a prepared translation instead.`);
    }
    setPhase("confirming");
  };

  // The query is always shown before it runs, and only runs on an explicit click (req 6.3).
  const run = () => {
    const parsed = parseQuery(queryText);
    if ("error" in parsed) {
      setMessage(parsed.error);
      return; // stay in confirming (req 6.2)
    }
    const check = checkQuery(parsed.goals, programClauses);
    if (!check.ok) {
      setMessage(check.message);
      return; // stay in confirming, never reach the solver
    }
    setMessage(null);
    const result = solve(programClauses, parsed.goals, {
      maxSteps: DEFAULT_MAX_STEPS,
      maxSolutions: MAX_SOLUTIONS,
    });
    if (result.kind === "limit") {
      setMessage(`The search stopped after ${result.stepsUsed} steps without finishing.`);
      return;
    }
    setGoals(parsed.goals);
    setSolutions(result.solutions);
    setFailureTrace(
      result.solutions.length === 0 && result.failureTrace && result.failureTrace.length > 0
        ? buildTree(result.failureTrace)
        : null
    );
    setFailureSteps(result.solutions.length === 0 ? result.failureTrace?.length ?? 0 : 0);
    setIndex(0);
    setSelected(null);
    setPhase("results");
  };

  const reset = () => {
    setPhase("idle");
    setMessage(null);
    setSelected(null);
    setQueryText("");
    setSolutions([]);
    setFailureTrace(null);
    setFailureSteps(0);
  };

  const tree = useMemo(() => {
    if (phase !== "results") return null;
    const current = solutions[index];
    if (current) return buildTree(current.steps);
    return failureTrace;
  }, [phase, solutions, index, failureTrace]);

  const handleSelect = useCallback((node: TraceNode) => setSelected(node), []);
  const go = (i: number) => {
    setIndex(i);
    setSelected(null);
  };

  const clauseText = selected ? findClauseText(selected) : null;
  const solved = solutions.length > 0;
  const headPredicate = predicateOf(goals);
  const stepsShown = solved ? solutions[index]?.steps.length ?? 0 : failureSteps;
  const deepest = solved ? null : deepestFailure(failureTrace);
  const programErrors = program.errors;

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand">
          AUG<em>U</em>R
        </div>
        <p className="tagline">
          Prolog was a national bet on logic that died because only experts could write it.
          A language model just wrote the query.
          <br />
          <span style={{ color: "var(--gold)" }}>The engine still does the thinking.</span>
        </p>
      </header>

      <div className="grid">
        <div>
          {programErrors.length > 0 && (
            <p className="error">Program error: {programErrors[0].message}</p>
          )}

          {phase === "idle" && (
            <section className="panel">
              <p className="eyebrow">Step 1 - the question</p>
              <h2>Ask about Mary&apos;s estate.</h2>
              <label htmlFor="question">In plain English</label>
              <textarea
                id="question"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                rows={4}
              />
              {message && <p className="error">{message}</p>}
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn" onClick={() => ask(question)}>
                  Ask AUGUR
                </button>
                <span className="badge">{apiKey ? "live translation" : "offline translation"}</span>
              </div>
              <p className="hint">
                A model turns the question into one Prolog query. You see it before it runs. A
                solver written from scratch, with no Prolog library, derives the answer and keeps
                the proof.
              </p>
              <details className="hint">
                <summary>Use your own Gemini key (optional)</summary>
                <input
                  type="password"
                  aria-label="Gemini API key"
                  placeholder="Paste a key to enable live translation"
                  value={userKey}
                  onChange={e => saveKey(e.target.value)}
                  autoComplete="off"
                />
                <p>Kept in this tab only and sent only to Google. Without one, prepared translations are used.</p>
              </details>
              <div className="chips" aria-label="Example questions">
                {EXAMPLES.map(q => (
                  <button type="button" key={q} className="chip" onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </section>
          )}

          {phase === "translating" && (
            <section className="panel">
              <p className="eyebrow">Step 2 - translation</p>
              <h2>
                <span className="spinner" />
                Writing one query.
              </h2>
              <p className="hint">
                The model sees the program and the question. It returns a single line of Prolog, or
                nothing at all.
              </p>
            </section>
          )}

          {phase === "confirming" && (
            <section className="panel">
              <p className="eyebrow">Step 2 - the query</p>
              <h2>The model wrote one line.</h2>
              <label htmlFor="query">Query to run (editable)</label>
              <input
                id="query"
                className="querybox"
                value={queryText}
                onChange={e => setQueryText(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              {message && <p className="error">{message}</p>}
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn" onClick={run}>
                  Run the solver
                </button>
                <button type="button" className="btn btn-ghost" onClick={reset}>
                  Back
                </button>
                <span className={`badge${source === "gemini" ? " live" : ""}`}>
                  {source === "gemini" ? "gemini · temperature 0" : "prepared example"}
                </span>
              </div>
              <p className="hint">
                Nothing has run yet. If the translation is wrong, edit it. Atoms are lowercase,
                variables uppercase.
              </p>
            </section>
          )}

          {phase === "results" && (
            <>
              <section className="panel">
                <p className="eyebrow">Step 3 - the derivation</p>
                {solved ? (
                  <Answer
                    solutions={solutions}
                    index={index}
                    predicate={headPredicate}
                    onPrev={() => go(Math.max(0, index - 1))}
                    onNext={() => go(Math.min(solutions.length - 1, index + 1))}
                  />
                ) : (
                  <>
                    <div className="verdict failed">
                      <span className="dot" />
                      Not entailed
                    </div>
                    <h2 className="answer-line">No derivation exists.</h2>
                    <p className="answer-sub">
                      Every clause was tried and no branch closed. The failing branch is kept below
                      on purpose.
                    </p>
                    {deepest && (
                      <p className="answer-sub" style={{ marginTop: 10 }}>
                        The last goal it could not prove:{" "}
                        <code style={{ color: "var(--red)" }}>{displayTerm(deepest.goal)}</code>
                      </p>
                    )}
                  </>
                )}
                <div className="stats">
                  <span>
                    {stepsShown} resolution {stepsShown === 1 ? "step" : "steps"}
                  </span>
                  <span>
                    {solutions.length} {solutions.length === 1 ? "solution" : "solutions"}
                  </span>
                  <span>depth-first · source order</span>
                </div>
                <div className="row" style={{ marginTop: 18 }}>
                  <button type="button" className="btn btn-ghost" onClick={reset}>
                    Ask another question
                  </button>
                </div>
              </section>

              <section className="panel">
                <div className="program-head">
                  <p className="eyebrow" style={{ margin: 0 }}>
                    Step 4 - the proof
                  </p>
                  <span className="badge">click any node</span>
                </div>
                {tree ? (
                  <Tree node={tree} selected={selected} onSelect={handleSelect} />
                ) : (
                  <p className="hint">No trace was recorded for this query.</p>
                )}
                {selected && (
                  <div style={{ marginTop: 16 }}>
                    <p className="eyebrow" style={{ marginBottom: 6 }}>
                      What this step did
                    </p>
                    <p className="step-explain">{explainStep(selected)}</p>
                    <p className="eyebrow" style={{ marginBottom: 6 }}>
                      {selected.clause ? `Clause at line ${selected.sourceLine}` : "Source"}
                    </p>
                    <pre className="code">
                      {clauseText ??
                        "No clause: this step is the query itself or a built-in predicate."}
                    </pre>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        <aside>
          <Program source={estateSource} highlightLine={selected?.sourceLine ?? null} />
        </aside>
      </div>

      <section className="story">
        <div>
          <h3>Why it died</h3>
          <p>
            In 1982 Japan launched the Fifth Generation project: a ten-year, national bet that
            logic programming would become the foundation of computing. Prolog was its language.
            The hardware never arrived, the market moved to cheaper machines, and the project was
            wound down in 1992.
          </p>
          <p>
            The idea was not wrong. The interface was. To ask Prolog anything, you had to already
            know Prolog.
          </p>
        </div>
        <div>
          <h3>What changed</h3>
          <p>
            Translating a human question into a query is now a solved problem. That was the only
            barrier left. AUGUR keeps the part that models cannot do, a deterministic proof you can
            inspect line by line, and removes the part that kept everyone out.
          </p>
          <p>
            <span className="accent">The model proposes. The solver proves.</span> Nothing runs
            until you see the query, and every answer traces back to a clause in the will.
          </p>
        </div>
      </section>

      <footer>
        <span>AUGUR · Kiroween 2026 · Resurrection</span>
        <span>Unification · SLD resolution · no Prolog library</span>
      </footer>
    </div>
  );
}
