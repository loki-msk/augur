import type { Decision, SolutionLabel } from "../explanations/answer.js";
import { CopyButton } from "./CopyButton.js";

export type Outcome = "proven" | "not-proven" | "incomplete";

const STATUS: Record<Outcome, { label: string; cls: string }> = {
  proven: { label: "Decision established", cls: "ok" },
  "not-proven": { label: "No solution found", cls: "fail" },
  incomplete: { label: "Execution incomplete", cls: "warn" },
};

export type Meta = {
  query: string;
  execution: string;
  solutions: string;
  steps: string;
  translation: string;
};

export function ExecutionMetadata({ meta }: { meta: Meta }) {
  return (
    <dl className="meta">
      <div className="meta-item meta-query">
        <dt>Query</dt>
        <dd>
          <code>{meta.query}</code>
          <CopyButton text={meta.query} />
        </dd>
      </div>
      <div className="meta-item">
        <dt>Execution</dt>
        <dd>{meta.execution}</dd>
      </div>
      <div className="meta-item">
        <dt>Solutions</dt>
        <dd>{meta.solutions}</dd>
      </div>
      <div className="meta-item">
        <dt>Steps</dt>
        <dd>{meta.steps}</dd>
      </div>
      <div className="meta-item">
        <dt>Engine</dt>
        <dd>Deterministic</dd>
      </div>
      <div className="meta-item">
        <dt>Translation</dt>
        <dd>{meta.translation}</dd>
      </div>
    </dl>
  );
}

type SelectorProps = {
  labels: SolutionLabel[];
  index: number;
  onSelect: (i: number) => void;
  more: boolean;
};

export function SolutionSelector({ labels, index, onSelect, more }: SelectorProps) {
  return (
    <div className="solutions">
      <p className="solutions-label" id="solutions-label">
        {labels.length} {labels.length === 1 ? "solution" : "solutions"}
        {more ? " (search capped, more may exist)" : ""}
      </p>
      <div className="solution-row" role="radiogroup" aria-labelledby="solutions-label">
        {labels.map((l, i) => (
          <button
            type="button"
            role="radio"
            aria-checked={i === index}
            key={i}
            className={`solution${i === index ? " on" : ""}`}
            onClick={() => onSelect(i)}
          >
            <span className="solution-title">{l.title}</span>
            <span className="solution-detail">{l.detail}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type Props = {
  outcome: Outcome;
  decision: Decision;
  meta: Meta;
  labels: SolutionLabel[];
  index: number;
  more: boolean;
  onSelect: (i: number) => void;
  onReset: () => void;
  onInspect: () => void;
  note?: string | null;
};

// The result is the hero. Every string here is produced from the solver's output.
export function DecisionSummary({ outcome, decision, meta, labels, index, more, onSelect, onReset, onInspect, note }: Props) {
  const status = STATUS[outcome];
  return (
    <section className={`card card-hero decision ${status.cls}`} aria-labelledby="decision-title">
      <p className="status">
        <span className="status-dot" aria-hidden="true" />
        {status.label}
      </p>
      <h1 tabIndex={-1} id="decision-title" className="display decision-heading">
        {decision.heading}
      </h1>
      <p className="lede">{decision.explanation}</p>
      {note && <p className="sum-note">{note}</p>}
      <ExecutionMetadata meta={meta} />
      {outcome === "proven" && labels.length > 1 && (
        <SolutionSelector labels={labels} index={index} onSelect={onSelect} more={more} />
      )}
      <div className="decision-actions">
        <button type="button" className="btn btn-primary" onClick={onInspect}>
          Inspect the proof
        </button>
        <button type="button" className="btn btn-quiet" onClick={onReset}>
          Ask another question
        </button>
      </div>
    </section>
  );
}
