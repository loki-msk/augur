import { proofCaption } from "../explanations/answer.js";
import type { Decision, SolutionLabel } from "../explanations/answer.js";
import { CopyButton } from "./CopyButton.js";
import { ModifiedBadge } from "./RulebookViewer.js";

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
  // Determinism readout: what the proof itself used.
  ruleset: string;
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
        <dt>Translation</dt>
        <dd>{meta.translation}</dd>
      </div>
      <div className="meta-item">
        <dt>Ruleset</dt>
        <dd>{meta.ruleset}</dd>
      </div>
      <div className="meta-item meta-det">
        <dt>Engine &middot; deterministic</dt>
        <dd title="The proof run makes no network request and uses no model. Only the optional translation step can.">
          0 network calls &middot; 0 LLM tokens for proof &middot; {meta.steps} steps
        </dd>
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
      <p className="proof-caption" aria-live="polite">
        {proofCaption(labels, index)}
      </p>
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
  modified: boolean;
  cert: { digest: string; markdown: string; filename: string } | null;
  onExport: () => void;
  onWhatIf: () => void;
  onResetRules: () => void;
  hints: Array<{ label: string; apply: () => void }>;
};

// The result is the hero. Every string here is produced from the solver's output.
export function DecisionSummary({ outcome, decision, meta, labels, index, more, onSelect, onReset, onInspect, note, modified, cert, onExport, onWhatIf, onResetRules, hints }: Props) {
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
      {modified && (
        <p className="sum-note">
          <ModifiedBadge /> This result comes from an edited ruleset, not the original fixture.{" "}
          <button type="button" className="linkbtn" onClick={onResetRules}>
            Reset to original
          </button>
        </p>
      )}
      {note && <p className="sum-note">{note}</p>}
      {hints.length > 0 && (
        <p className="try-hint">
          <span>Why not? Change a fact and re-prove:</span>
          {hints.map(h => (
            <button type="button" key={h.label} className="btn-edit" onClick={h.apply}>
              {"\u270E"} {h.label}
            </button>
          ))}
        </p>
      )}
      <ExecutionMetadata meta={meta} />
      {outcome === "proven" && labels.length > 1 && (
        <SolutionSelector labels={labels} index={index} onSelect={onSelect} more={more} />
      )}
      <div className="decision-actions">
        <button type="button" className="btn btn-primary" onClick={onInspect}>
          Inspect the proof
        </button>
        <button type="button" className="btn btn-outline" onClick={onWhatIf}>
          {"\u270E"} What-if
        </button>
        <button type="button" className="btn btn-outline" onClick={onExport} disabled={cert === null}>
          Export proof certificate
        </button>
        <button type="button" className="btn btn-quiet" onClick={onReset}>
          Ask another question
        </button>
      </div>
      <div className="cert-row">
        {cert && (
          <>
            <span className="cert-digest" title={cert.digest}>
              SHA-256 {cert.digest.slice(0, 12)}&hellip;
            </span>
            <CopyButton text={cert.digest} label="Copy digest" aria="Copy certificate digest" />
            <CopyButton text={cert.markdown} label="Copy Markdown" aria="Copy certificate as Markdown" />
          </>
        )}
      </div>
    </section>
  );
}
