import { useEffect, useMemo, useRef, useState } from "react";
import { PROGRAMS } from "../programs/index.js";
import { lex } from "../engine/lexer.js";
import { parse } from "../engine/parser.js";
import type { SolveResult } from "../engine/resolve.js";
import { buildTree } from "../engine/trace.js";
import type { TraceNode } from "../engine/trace.js";
import type { Term } from "../engine/terms.js";
import { offlineQuery, translateToQuery } from "../translator/toQuery.js";
import { providerInfo } from "../translator/providers.js";
import type { ProviderId } from "../translator/providers.js";
import { failureDecision, incompleteDecision, solutionLabel, successDecision } from "../explanations/answer.js";
import { summarize } from "../explanations/summary.js";
import type { DecisionSummary as Summary } from "../explanations/summary.js";
import { DEFAULT_MAX_STEPS, MAX_SOLUTIONS, runQuery } from "./runQuery.js";
import { About } from "./About.js";
import { AppHeader } from "./AppHeader.js";
import { DecisionSummary } from "./DecisionSummary.js";
import type { Outcome } from "./DecisionSummary.js";
import { Evidence } from "./Evidence.js";
import { KeyBox, useLlmConfig } from "./KeyBox.js";
import { ProgramSelector } from "./ProgramSelector.js";
import { ProofExplorer } from "./ProofExplorer.js";
import { QuestionPanel } from "./QuestionPanel.js";
import { QueryReview } from "./QueryReview.js";
import { RulebookBar, RulebookViewer } from "./RulebookViewer.js";
import { TrustBoundary } from "./TrustBoundary.js";
import { WorkflowStepper } from "./WorkflowStepper.js";
import { flatten } from "./Tree.js";
import { prefersReducedMotion } from "./scroll.js";

type Phase = "idle" | "translating" | "confirming" | "results";
type Source = ProviderId | "offline";
type Ran = { query: string; goals: Term[]; result: SolveResult };

function failedStepIds(summary: Summary): number[] {
  const ids: number[] = [];
  const walk = (r: Summary["rules"][number]) => {
    if (r.status === "failed" && r.stepId !== undefined) ids.push(r.stepId);
    r.details?.forEach(walk);
  };
  summary.rules.forEach(walk);
  summary.blocks.forEach(walk);
  return ids;
}

export function App() {
  const llm = useLlmConfig();
  const [programId, setProgramId] = useState<string>(PROGRAMS[0].id);
  const def = PROGRAMS.find(p => p.id === programId) ?? PROGRAMS[0];
  const program = useMemo(() => parse(lex(def.source).tokens), [def]);
  const programClauses = program.clauses;

  const [phase, setPhase] = useState<Phase>("idle");
  const [question, setQuestion] = useState(PROGRAMS[0].examples[0]);
  const [queryText, setQueryText] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  // An error or a note shown with the current panel.
  const [message, setMessage] = useState<string | null>(null);
  // A question the program cannot answer. Nothing was translated or executed.
  const [outOfScope, setOutOfScope] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [ran, setRan] = useState<Ran | null>(null);
  const [runId, setRunId] = useState(0);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [rulebookOpen, setRulebookOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const firstRender = useRef(true);

  const cancelPending = () => {
    pending.current?.abort();
    pending.current = null;
  };

  const ask = async (text: string) => {
    cancelPending();
    setQuestion(text);
    setMessage(null);
    setOutOfScope(null);
    setPicked(null);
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
    setRunId(n => n + 1);
    setIndex(0);
    setPicked(null);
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
    setPicked(null);
    setQueryText("");
    setRan(null);
  };

  const switchProgram = (id: string) => {
    const next = PROGRAMS.find(p => p.id === id);
    if (!next || next.id === programId) return;
    reset();
    setProgramId(next.id);
    setQuestion(next.examples[0]);
  };

  const result = ran?.result ?? null;
  const solutions = result?.solutions ?? [];
  const outcome: Outcome | null =
    result === null ? null : result.kind === "limit" ? "incomplete" : result.solutions.length > 0 ? "proven" : "not-proven";

  const tree = useMemo(() => {
    if (!result) return null;
    const current = result.solutions[index];
    if (current) return buildTree(current.steps);
    if (result.kind === "solutions" && result.failureTrace && result.failureTrace.length > 0) {
      return buildTree(result.failureTrace);
    }
    return null;
  }, [result, index]);

  const nodes = useMemo(() => {
    const map = new Map<number, TraceNode>();
    if (tree) flatten(tree).forEach(n => map.set(n.id, n));
    return map;
  }, [tree]);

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

  // What the explorer shows before the user picks anything: the failed predicate for a
  // failure, the first step of the proof for a success, otherwise the query.
  const defaultId = useMemo(() => {
    if (!tree || !summary) return null;
    if (outcome === "not-proven") {
      const fromSummary = failedStepIds(summary).find(id => nodes.get(id)?.result === "fail");
      if (fromSummary !== undefined) return fromSummary;
      const lastFail = [...nodes.values()].reverse().find(n => n.result === "fail");
      return lastFail ? lastFail.id : tree.id;
    }
    if (outcome === "proven") return tree.children[0]?.id ?? tree.id;
    return tree.id;
  }, [tree, summary, outcome, nodes]);
  const selectedId = picked !== null && nodes.has(picked) ? picked : defaultId;

  const go = (i: number) => {
    setIndex(i);
    setPicked(null);
  };

  const scrollToProof = () => {
    document
      .getElementById("proof")
      ?.scrollIntoView?.({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  // From the evidence into the proof: select the node and bring the explorer into view.
  const showInProof = (stepId: number) => {
    if (!nodes.has(stepId)) return;
    setPicked(stepId);
    scrollToProof();
  };

  // Move keyboard focus to the new screen's heading, and start each screen at the top.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [phase]);

  const truncated = result?.kind === "solutions" && result.truncated === true;
  const solutionLabels = useMemo(() => solutions.map(solutionLabel), [solutions]);
  const stepsShown =
    outcome === "proven" ? (solutions[index]?.steps.length ?? 0) : tree ? flatten(tree).filter(n => n.id >= 0).length : 0;
  const sourceLabel = source && source !== "offline" ? providerInfo(source).label : "Offline";
  const liveLabel = llm.config ? providerInfo(llm.config.id).label : "";

  const decision =
    outcome === "proven" && solutions[index]
      ? successDecision(solutions[index])
      : outcome === "incomplete"
        ? incompleteDecision()
        : failureDecision(ran?.goals ?? []);

  const kindNote =
    outcome === "proven"
      ? "This is the engine's own record of the proof."
      : outcome === "not-proven"
        ? "This is the failed search. Each failed branch is a clause the engine tried and could not use."
        : "This is the partial trace.";

  return (
    <div className="shell">
      <AppHeader onAbout={() => setAboutOpen(true)} />

      <WorkflowStepper
        state={{
          phase,
          source,
          rejected,
          outcome,
          solutionCount: solutions.length,
        }}
      />

      <main>
        {program.errors.length > 0 && <p className="error">Program error: {program.errors[0].message}</p>}

        {phase === "idle" && (
          <>
            <ProgramSelector programs={PROGRAMS} value={programId} onChange={switchProgram} />
            <QuestionPanel
              def={def}
              question={question}
              onQuestion={setQuestion}
              onAsk={ask}
              message={message}
              outOfScope={outOfScope}
              live={llm.config !== undefined}
              liveLabel={liveLabel}
            />
            <KeyBox llm={llm} />
            <RulebookBar def={def} clauseCount={programClauses.length} onOpen={() => setRulebookOpen(true)} />
          </>
        )}

        {(phase === "translating" || phase === "confirming") && (
          <QueryReview
            phase={phase}
            question={question}
            queryText={queryText}
            onQuery={editQuery}
            source={source}
            sourceLabel={sourceLabel}
            message={message}
            rejected={rejected}
            onRun={run}
            onBack={reset}
          />
        )}

        {phase === "results" && ran && summary && outcome && (
          <>
            <DecisionSummary
              outcome={outcome}
              decision={decision}
              meta={{
                query: ran.query,
                execution: outcome === "incomplete" ? "Limit reached" : "Completed",
                solutions: `${solutions.length}${truncated ? "+" : ""}`,
                steps: String(stepsShown),
                translation: source === "offline" || source === null ? "Offline" : sourceLabel,
              }}
              labels={solutionLabels}
              index={index}
              more={truncated}
              onSelect={go}
              onReset={reset}
              onInspect={scrollToProof}
            />
            <Evidence summary={summary} nodes={nodes} onShow={showInProof} selectedId={selectedId} />
            <ProofExplorer
              key={`${runId}-${index}`}
              root={tree}
              selectedId={selectedId}
              onSelect={setPicked}
              answer={solutions[index]?.bindings ?? null}
              source={def.source}
              file={def.file}
              clauses={programClauses}
              proofIndex={index}
              proofCount={solutions.length}
              onProof={go}
              kindNote={kindNote}
              emptyMessage={
                outcome === "incomplete"
                  ? "The search stopped before any complete proof existed, so there is no proof to show."
                  : "No trace was recorded for this query."
              }
            />
          </>
        )}
      </main>

      <TrustBoundary noun={def.noun} onAbout={() => setAboutOpen(true)} />

      <footer>
        <span>AUGUR · Kiroween 2026 · Resurrection</span>
        <span>Unification · SLD resolution · no Prolog library</span>
      </footer>

      <RulebookViewer def={def} clauses={programClauses} open={rulebookOpen} onClose={() => setRulebookOpen(false)} />
      <About open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
