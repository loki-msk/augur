export type FlowState = {
  phase: "idle" | "translating" | "confirming" | "results";
  // Where the query text came from: a model provider, or the prepared offline list.
  source: string | null;
  // True while the shown query has been rejected by validation and not yet changed.
  rejected: boolean;
  outcome: "proven" | "not-proven" | "incomplete" | null;
  solutionCount: number;
};

type Mark = "todo" | "now" | "done" | "stop";

type Stage = { name: string; detail: string; mark: Mark; zone: "you" | "model" | "engine" };

function stages(s: FlowState): Stage[] {
  const live = s.source !== null && s.source !== "offline";
  const translated = s.phase === "confirming" || s.phase === "results";
  const ran = s.phase === "results";
  return [
    { name: "Question", detail: "plain English", zone: "you", mark: s.phase === "idle" ? "now" : "done" },
    {
      name: "Translation",
      detail: translated ? (live ? `model: ${s.source}` : "prepared, no model") : "model writes one query",
      zone: "model",
      mark: s.phase === "translating" ? "now" : translated ? "done" : "todo",
    },
    {
      name: "Your approval",
      detail: ran ? "approved" : "review, edit, run",
      zone: "you",
      mark: ran ? "done" : s.phase === "confirming" ? "now" : "todo",
    },
    {
      name: "Validation",
      detail: s.rejected ? "rejected, nothing ran" : ran ? "passed" : "parser + predicate check",
      zone: "engine",
      mark: ran ? "done" : s.rejected ? "stop" : "todo",
    },
    {
      name: "Engine",
      detail:
        s.outcome === "incomplete"
          ? "step limit reached"
          : ran
            ? "finished"
            : "deterministic solver",
      zone: "engine",
      mark: ran ? (s.outcome === "incomplete" ? "stop" : "done") : "todo",
    },
    {
      name: s.outcome === "not-proven" ? "Failure trace" : s.outcome === "incomplete" ? "Partial trace" : "Proof",
      detail: ran ? "inspect below" : "from the real run",
      zone: "engine",
      mark: ran ? "done" : "todo",
    },
  ];
}

export function statusText(s: FlowState): string {
  switch (s.phase) {
    case "idle":
      return "Waiting for a question.";
    case "translating":
      return "Translation pending.";
    case "confirming":
      return s.rejected
        ? "Query rejected by validation. Nothing was executed. Edit it and run again."
        : "Translation completed. Query awaiting your approval. Nothing has run.";
    case "results":
      if (s.outcome === "incomplete") {
        return "Execution limit reached. The search did not finish, so this is not a logical failure.";
      }
      if (s.outcome === "not-proven") return "Execution completed. No solutions found.";
      return `Execution completed. ${s.solutionCount === 1 ? "1 solution" : `${s.solutionCount} solutions`} found.`;
  }
}

const MARKS: Record<Mark, string> = { todo: "○", now: "●", done: "✓", stop: "■" };
const MARK_LABEL: Record<Mark, string> = {
  todo: "not yet",
  now: "current",
  done: "done",
  stop: "stopped",
};

export function Workflow({ state }: { state: FlowState }) {
  const list = stages(state);
  return (
    <section className="flow-wrap" aria-label="How this answer is produced">
      <ol className="flow">
        {list.map(st => (
          <li key={st.name} className={`flow-step ${st.mark} z-${st.zone}`}>
            <span className="flow-mark" aria-hidden="true">
              {MARKS[st.mark]}
            </span>
            <span className="flow-name">
              {st.name}
              <span className="sr-only"> ({MARK_LABEL[st.mark]})</span>
            </span>
            <span className="flow-detail">{st.detail}</span>
          </li>
        ))}
      </ol>
      <div className="flow-zones" aria-hidden="true">
        <span className="z-you">you</span>
        <span className="z-model">model: probabilistic</span>
        <span className="z-you">you</span>
        <span className="z-engine span3">engine: deterministic, no model involved</span>
      </div>
      <p className="flow-status" role="status" aria-live="polite">
        {statusText(state)}
      </p>
    </section>
  );
}
