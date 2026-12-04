import type { DecisionSummary, Reason, ReasonStatus } from "../explanations/summary.js";

const LABEL: Record<ReasonStatus, string> = {
  proved: "holds",
  failed: "failed",
  "head-mismatch": "no match",
  "not-reached": "not reached",
  stopped: "stopped",
};
const SYMBOL: Record<ReasonStatus, string> = {
  proved: "✓",
  failed: "✗",
  "head-mismatch": "≠",
  "not-reached": "–",
  stopped: "■",
};

function Item({ r, onShow }: { r: Reason; onShow: (stepId: number) => void }) {
  return (
    <li className={`reason ${r.status}`}>
      <span className="reason-tag">
        <span aria-hidden="true">{SYMBOL[r.status]}</span> {LABEL[r.status]}
      </span>
      <span className="reason-text">
        {r.text}
        {r.stepId !== undefined && (
          <>
            {" "}
            <button type="button" className="linkbtn" onClick={() => onShow(r.stepId!)}>
              show in proof
            </button>
          </>
        )}
      </span>
      {r.details && r.details.length > 0 && (
        <ul className="reason-sub">
          {r.details.map((d, i) => (
            <Item key={i} r={d} onShow={onShow} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Group({
  title,
  items,
  onShow,
}: {
  title: string;
  items: Reason[];
  onShow: (id: number) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="sum-group">
      <h3>{title}</h3>
      <ul>
        {items.map((r, i) => (
          <Item key={i} r={r} onShow={onShow} />
        ))}
      </ul>
    </div>
  );
}

// Level 1: the decision in plain terms. Everything here comes from the solver's
// result. The proof tree below is Level 2, and "show in proof" jumps to it.
export function Summary({
  summary,
  onShow,
}: {
  summary: DecisionSummary;
  onShow: (stepId: number) => void;
}) {
  const failed = summary.outcome === "not-proven";
  return (
    <div className="summary" aria-label="Decision summary">
      <p className="sum-headline">{summary.headline}</p>
      <p className="answer-sub">{summary.meaning}</p>
      {failed ? (
        <Group title="What the engine tried" items={summary.rules} onShow={onShow} />
      ) : (
        <>
          <Group title="Rules applied" items={summary.rules} onShow={onShow} />
          <Group title="Facts matched" items={summary.facts} onShow={onShow} />
          <Group title="Comparisons that held" items={summary.comparisons} onShow={onShow} />
        </>
      )}
      <Group title={failed ? "Blocked directly in the query" : "Why"} items={summary.blocks} onShow={onShow} />
      {summary.notes.map(n => (
        <p key={n} className="sum-note">
          {n}
        </p>
      ))}
    </div>
  );
}
