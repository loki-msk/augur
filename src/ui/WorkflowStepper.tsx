import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./scroll.js";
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
      name: "Approval",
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

const MARKS: Record<Mark, string> = { todo: "", now: "", done: "\u2713", stop: "\u25a0" };
const MARK_LABEL: Record<Mark, string> = {
  todo: "not yet",
  now: "current",
  done: "done",
  stop: "stopped",
};

// A compact one-row progress indicator. On narrow screens the row scrolls sideways
// and keeps the current stage in view.
export function WorkflowStepper({ state }: { state: FlowState }) {
  const list = stages(state);
  const current = list.findIndex(s => s.mark === "now" || s.mark === "stop");
  const ref = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = ref.current?.children[Math.max(0, current)] as HTMLElement | undefined;
    const box = ref.current;
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: el.offsetLeft - 16, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [current, state.phase]);

  return (
    <nav className="stepper-wrap" aria-label="Progress">
      <ol className="stepper" ref={ref}>
        {list.map((st, i) => (
          <li
            key={st.name}
            className={`step ${st.mark}`}
            title={st.detail}
            aria-current={st.mark === "now" ? "step" : undefined}
          >
            <span className="step-dot" aria-hidden="true">
              {MARKS[st.mark] || i + 1}
            </span>
            <span className="step-name">
              {st.name}
              <span className="sr-only"> ({MARK_LABEL[st.mark]}: {st.detail})</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="stepper-status" role="status" aria-live="polite">
        {statusText(state)}
      </p>
    </nav>
  );
}