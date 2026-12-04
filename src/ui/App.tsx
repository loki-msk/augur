import { useCallback, useMemo, useRef, useState } from "react";
import { PROGRAMS } from "../programs/index.js";
import { lex } from "../engine/lexer.js";
import { parse } from "../engine/parser.js";
import type { SolveResult } from "../engine/resolve.js";
import { buildTree, findClauseText } from "../engine/trace.js";
import type { TraceNode } from "../engine/trace.js";
import type { Term } from "../engine/terms.js";
import { offlineQuery, translateToQuery } from "../translator/toQuery.js";
import { Answer } from "./Answer.js";
import { explainStep } from "../explanations/step.js";
import { summarize } from "../explanations/summary.js";
import { DEFAULT_MAX_STEPS, MAX_SOLUTIONS, runQuery } from "./runQuery.js";
import { Program } from "./Program.js";
import { Summary } from "./Summary.js";
import { Tree } from "./Tree.js";
import { Workflow } from "./Workflow.js";
import { KeyBox, useLlmConfig } from "./KeyBox.js";
import type { ProviderId } from "../translator/providers.js";

type Phase = "idle" | "translating" | "confirming" | "results";
type Source = ProviderId | "offline";
type Ran = { query: string; goals: Term[]; result: SolveResult };

// Path of nodes from the root down to the node with this id, or null.
function pathTo(root: TraceNode, id: number): TraceNode[] | null {
  if (root.id === id) return [root];
  for (const child of root.children) {
    const rest = pathTo(child, id);
    if (rest) return [root, ...rest];
  }
  return null;
}

export function App() {
  const llm = useLlmConfig();
  const [programId, setProgramId] = useState<string>(PROGRAMS[0].id);
  const def = PROGRAMS.find(p => p.id === programId) ?? PROGRAMS[0];
  const program = useMemo(() => parse(lex(def.source).tokens), [def]);
  const programClauses = program.clauses;

  const [phase, setPhase] = useState<Phase>("idle");
  const [question, setQuestion] = useState(PROGRAMS[0].defaultQuestion);
  const [queryText, setQueryText] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  // An error or a note shown with the current panel.
  const [message, setMessage] = useState<string | null>(null);
  // A question the program cannot answer. Nothing was translated or executed.
  const [outOfScope, setOutOfScope] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [ran, setRan] = useState<Ran | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<TraceNode | null>(null);
  const [openIds, setOpenIds] = useState<ReadonlySet<number>>(new Set());
  const pending = useRef<AbortController | null>(null);

  const cancelPending = () => {
    pending.current?.abort();
    pending.current = null;
  };

  const ask = async (text: string) => {
    cancelPending();
    setQuestion(text);
    setMessage(null);
    setOutOfScope(null);
    setSelected(null);
    if (text.trim() === "") {
      setMessage("Type a question first.");
      return;
    }
    const ctl = new AbortController();
    pending.current = ctl;
    setPhase("translating");
    const result = await translateToQuery(text, llm.config, def.source, def.profile, ctl.signal);
    // The user left (switched program, went back) while the model was answering.
    if (ctl.signal.aborted) return;
    pending.current = null;
    if (result.kind === "refusal") {
      setOutOfScope(result.message);
      setPhase("idle");
      return;
    }
    if (result.kind === "query") {
      setQueryText(result.text);
      setSource(result.source);
    } else {
      const fallback = offlineQuery(def.profile, text);
      if (fallback === null) {
        setOutOfScope(def.profile.refusal);
        setMessage(`${result.message}.`);
        setPhase("idle");
        return;
      }
      setQueryText(fallback);
      setSource("offline");
      setMessage(`${result.message}. Showing a prepared translation instead.`);
    }
    setRejected(false);
    setPhase("confirming");
  };

  // Running is the approval. It happens only on an explicit click, always on the
  // text currently in the box, and a rejected query never reaches the solver.
  const run = () => {
    const out = runQuery(queryText, programClauses);
    if (out.stage === "rejected") {
      setMessage(out.message);
      setRejected(true);
      return;
    }
    setMessage(null);
    setRejected(false);
    setRan({ query: queryText.trim(), goals: out.goals, result: out.result });
    setIndex(0);
    setSelected(null);
    setOpenIds(new Set());
    setPhase("results");
  };

  const editQuery = (value: string) => {
    setQueryText(value);
    // Any edit means the earlier validation outcome no longer applies.
    setRejected(false);
    setMessage(null);
  };

  const reset = () => {
    cancelPending();
    setPhase("idle");
    setMessage(null);
    setOutOfScope(null);
    setRejected(false);
    setSelected(null);
    setQueryText("");
    setRan(null);
  };

  const switchProgram = (id: string) => {
    const next = PROGRAMS.find(p => p.id === id);
    if (!next || next.id === programId) return;
    reset();
    setProgramId(next.id);
    setQuestion(next.defaultQuestion);
  };

  const result = ran?.result ?? null;
  const solutions = result?.solutions ?? [];
  const outcome =
    result === null
      ? null
      : result.kind === "limit"
        ? ("incomplete" as const)
        : result.solutions.length > 0
          ? ("proven" as const)
          : ("not-proven" as const);

  const tree = useMemo(() => {
    if (!result) return null;
    const current = result.solutions[index];
    if (current) return buildTree(current.steps);
    if (result.kind === "solutions" && result.failureTrace && result.failureTrace.length > 0) {
      return buildTree(result.failureTrace);
    }
    return null;
  }, [result, index]);

  const summary = useMemo(
    () =>
      ran
        ? summarize({
            goals: ran.goals,
            result: ran.result,
            solutionIndex: index,
            maxSteps: DEFAULT_MAX_STEPS,
            maxSolutions: MAX_SOLUTIONS,
          })
        : null,
    [ran, index]
  );

  const handleSelect = useCallback((node: TraceNode) => setSelected(node), []);
  const go = (i: number) => {
    setIndex(i);
    setSelected(null);
    setOpenIds(new Set());
  };

  // From the summary into the proof: select the node and open its ancestors.
  const showInProof = (stepId: number) => {
    if (!tree) return;
    const path = pathTo(tree, stepId);
    if (!path) return;
    setOpenIds(new Set(path.map(n => n.id)));
    setSelected(path[path.length - 1]);
    document.getElementById("proof")?.scrollIntoView?.({ block: "start" });
  };

  const clauseText = selected ? findClauseText(selected) : null;
  const highlight =
    selected && selected.sourceLine !== null
      ? { start: selected.sourceLine, end: selected.sourceEndLine ?? selected.sourceLine }
      : null;
  const stepsShown = proven(outcome) ? (solutions[index]?.steps.length ?? 0) : (tree ? countSteps(tree) : 0);
  const truncated = result?.kind === "solutions" && result.truncated === true;
  const headPredicate = predicateOf(ran?.goals ?? []);

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand">
          AUG<em>U</em>R
        </div>
        <div className="tagline">
          <strong>From natural-language questions to verifiable logical proofs.</strong>
          <br />
          AI translates. Logic decides. You inspect the proof.
        </div>
      </header>

      <Workflow
        state={{
          phase,
          source,
          rejected,
          outcome,
          solutionCount: solutions.length,
        }}
      />

      <div className="grid">
        <div>
          {program.errors.length > 0 && (
            <p className="error">Program error: {program.errors[0].message}</p>
          )}
          <div className="picker" role="tablist" aria-label="Program">
            <span className="picker-label">Program</span>
            {PROGRAMS.map(p => (
              <button
                type="button"
                role="tab"
                aria-selected={p.id === programId}
                key={p.id}
                className={`chip${p.id === programId ? " on" : ""}`}
                onClick={() => switchProgram(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {phase === "idle" && (
            <section className="panel">
              <p className="eyebrow">Step 1 - the question</p>
              <h2>{def.heading}</h2>
              <label htmlFor="question">In plain English</label>
              <textarea
                id="question"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                rows={4}
              />
              {message && (
                <p className="error" role="alert">
                  {message}
                </p>
              )}
              {outOfScope && (
                <div className="notice" role="alert">
                  <strong>Outside the scope of this program.</strong>
                  <p>{outOfScope}</p>
                  <p>No query was generated and nothing was executed.</p>
                </div>
              )}
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn" onClick={() => ask(question)}>
                  Ask AUGUR
                </button>
                <span className="badge">{llm.config ? "live translation" : "offline translation"}</span>
              </div>
              <p className="hint">
                {llm.config
                  ? "A model turns the question into one query. You review it before anything runs. A solver written from scratch, with no Prolog library, derives the answer and keeps the proof."
                  : "No model is called. Prepared translations cover the example questions. You review the query before anything runs. A solver written from scratch derives the answer and keeps the proof."}
              </p>
              <KeyBox llm={llm} />
              <div className="chips" aria-label="Example questions">
                {def.examples.map(q => (
                  <button type="button" key={q} className="chip" onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
              <details className="scope">
                <summary>Supported by this program</summary>
                <div className="scope-grid">
                  <div>
                    <h3>It can answer</h3>
                    <ul>
                      {def.supports.map(s => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3>It cannot answer</h3>
                    <ul>
                      {def.outside.map(s => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <h3>Predicates a query may use</h3>
                <ul className="preds">
                  {def.predicates.map(p => (
                    <li key={p.signature}>
                      <code>{p.signature}</code> {p.meaning}
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {phase === "translating" && (
            <section className="panel" aria-busy="true">
              <p className="eyebrow">Step 2 - translation</p>
              <h2>
                <span className="spinner" />
                Writing one query.
              </h2>
              <p className="hint">
                The model sees the program and the question. It returns a single line of Prolog, or
                nothing at all. It does not see any answer.
              </p>
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn btn-ghost" onClick={reset}>
                  Cancel
                </button>
              </div>
            </section>
          )}

          {phase === "confirming" && (
            <section className="panel">
              <p className="eyebrow">Step 2 - review the query</p>
              <h2>{source === "offline" ? "A prepared translation." : "The model wrote one line."}</h2>
              <label htmlFor="query">Query to run (editable)</label>
              <input
                id="query"
                className="querybox"
                value={queryText}
                onChange={e => editQuery(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={rejected}
                aria-describedby={message ? "query-msg" : undefined}
              />
              {message && (
                <p className="error" id="query-msg" role="alert">
                  {message}
                </p>
              )}
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn" onClick={run}>
                  Approve and run
                </button>
                <button type="button" className="btn btn-ghost" onClick={reset}>
                  Back
                </button>
                <span className={`badge${source !== "offline" ? " live" : ""}`}>
                  {source !== "offline" && source !== null ? `${source} · temperature 0` : "no model used"}
                </span>
              </div>
              <p className="hint">
                Nothing has run yet. Running checks the syntax and that every predicate exists in
                this program with the right number of arguments. If the translation is wrong, edit
                it. Atoms are lowercase, variables uppercase.
              </p>
            </section>
          )}

          {phase === "results" && ran && summary && outcome && (
            <>
              <section className="panel">
                <p className="eyebrow">Step 3 - the result</p>
                {outcome === "proven" && (
                  <Answer
                    solutions={solutions}
                    index={index}
                    predicate={headPredicate}
                    more={truncated}
                    onPrev={() => go(Math.max(0, index - 1))}
                    onNext={() => go(Math.min(solutions.length - 1, index + 1))}
                  />
                )}
                {outcome === "not-proven" && (
                  <>
                    <div className="verdict failed">
                      <span className="dot" />
                      Not proven
                    </div>
                    <h2 className="answer-line">No derivation exists.</h2>
                    <p className="answer-sub">
                      The search finished. It found no proof, so the answer is no. The attempt stays
                      on screen as the explanation.
                    </p>
                  </>
                )}
                {outcome === "incomplete" && (
                  <>
                    <div className="verdict stopped">
                      <span className="dot" />
                      Undecided
                    </div>
                    <h2 className="answer-line">The search hit its step limit.</h2>
                    <p className="answer-sub">
                      This is not a "no". The engine did not finish, so it has shown neither a proof
                      nor that none exists.
                    </p>
                  </>
                )}
                <p className="ran-query">
                  Query that ran: <code>{ran.query}</code>
                </p>
                <Summary summary={summary} onShow={showInProof} />
                <div className="stats">
                  <span>
                    {stepsShown} {outcome === "not-proven" ? "trace" : "resolution"}{" "}
                    {stepsShown === 1 ? "step" : "steps"}
                  </span>
                  <span>
                    {solutions.length}
                    {truncated ? "+" : ""} {solutions.length === 1 ? "solution" : "solutions"}
                  </span>
                  <span>depth-first · source order</span>
                </div>
                <div className="row" style={{ marginTop: 18 }}>
                  <button type="button" className="btn btn-ghost" onClick={reset}>
                    Ask another question
                  </button>
                </div>
              </section>

              <section className="panel" id="proof" aria-label="Proof inspector">
                <div className="program-head">
                  <p className="eyebrow" style={{ margin: 0 }}>
                    Step 4 - the proof inspector
                  </p>
                  <span className="badge">click any node</span>
                </div>
                {tree ? (
                  <Tree node={tree} selected={selected} onSelect={handleSelect} openIds={openIds} />
                ) : (
                  <p className="hint">
                    {outcome === "incomplete"
                      ? "The search stopped before any complete proof existed, so there is no proof to show."
                      : "No trace was recorded for this query."}
                  </p>
                )}
                {selected && (
                  <div style={{ marginTop: 16 }}>
                    <p className="eyebrow" style={{ marginBottom: 6 }}>
                      What this step did
                    </p>
                    <p className="step-explain">{explainStep(selected)}</p>
                    <p className="eyebrow" style={{ marginBottom: 6 }}>
                      {selected.clause
                        ? `Clause in ${def.file}, ${
                            highlight && highlight.end > highlight.start
                              ? `lines ${highlight.start}-${highlight.end}`
                              : `line ${selected.sourceLine}`
                          }`
                        : "Source"}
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
          <Program source={def.source} noun={def.noun} highlight={highlight} file={def.file} />
        </aside>
      </div>

      <section className="trust" aria-label="What the model does and does not do">
        <h3>The trust boundary</h3>
        <ul>
          <li>
            <b>The model</b> reads your question and the program text, and writes one query. It
            never sees the solver&rsquo;s answer and cannot run anything.
          </li>
          <li>
            <b>You</b> read the query, edit it if it is wrong, and approve it.
          </li>
          <li>
            <b>The engine</b> checks the query against the program, runs it locally in your
            browser, and returns every solution or a failure trace.
          </li>
          <li>
            <b>The proof</b> is the engine&rsquo;s own record of that run. No model writes it.
          </li>
        </ul>
        <p className="hint">
          AUGUR does not check that the facts and rules in {def.noun} are true or legally valid. It
          shows what follows from them.
        </p>
      </section>

      <section className="story">
        <div>
          <h3>Why Prolog</h3>
          <p>
            In 1982 Japan launched the Fifth Generation project, a ten-year national bet that logic
            programming would become the foundation of computing. Prolog was its language. The
            project wound down in 1992.
          </p>
          <p>
            The idea was not wrong. The interface was. To ask Prolog anything, you had to already
            know Prolog.
          </p>
        </div>
        <div>
          <h3>What changed</h3>
          <p>
            A language model can now turn a question into a query. AUGUR keeps the part a model
            cannot give you, a deterministic proof you can inspect line by line.
          </p>
          <p>
            <span className="accent">The model proposes. The solver proves.</span> Nothing runs
            until you see the query, and every answer traces back to a clause in {def.noun}.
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

function proven(o: string | null): boolean {
  return o === "proven";
}

function countSteps(root: TraceNode): number {
  let n = 0;
  const walk = (node: TraceNode) => {
    if (node.id >= 0) n++;
    node.children.forEach(walk);
  };
  walk(root);
  return n;
}

function predicateOf(goals: Term[]): string | null {
  const first = goals[0];
  if (!first) return null;
  return first.kind === "compound" ? first.name : first.kind === "atom" ? first.name : null;
}
