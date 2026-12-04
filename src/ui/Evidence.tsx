import type { DecisionSummary, Reason, ReasonStatus } from "../explanations/summary.js";
import { displayTerm } from "../engine/terms.js";
import type { TraceNode } from "../engine/trace.js";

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

type Show = (stepId: number) => void;

function lines(r: Reason): string | null {
  if (r.line === undefined) return null;
  return r.endLine !== undefined && r.endLine > r.line ? `lines ${r.line}–${r.endLine}` : `line ${r.line}`;
}

// What the item is called: the clause head for a rule, the clause itself for a fact,
// the comparison for a built-in. All read from the trace node the reason points to.
function headline(r: Reason, node: TraceNode | undefined, kind: "rule" | "fact" | "builtin"): string {
  if (!node) return r.text;
  if (kind === "builtin") return displayTerm(node.goal);
  if (!node.clause) return displayTerm(node.goal);
  if (kind === "fact") return node.clause.source.text.replace(/\.\s*$/, "");
  return displayTerm(node.clause.head);
}

function EvidenceItem({
  r,
  node,
  kind,
  onShow,
  selectedId,
}: {
  r: Reason;
  node: TraceNode | undefined;
  kind: "rule" | "fact" | "builtin";
  onShow: Show;
  selectedId: number | null;
}) {
  const where = lines(r);
  const on = r.stepId !== undefined && r.stepId === selectedId;
  return (
    <li className={`ev-item${on ? " on" : ""}`}>
      <button
        type="button"
        className="ev-main"
        onClick={() => r.stepId !== undefined && onShow(r.stepId)}
        disabled={r.stepId === undefined}
        aria-label={`Show ${headline(r, node, kind)} in the proof`}
      >
        <span className="ev-mark" aria-hidden="true">
          ✓
        </span>
        <code className="ev-goal">{headline(r, node, kind)}</code>
        {where && <span className="ev-line">{where}</span>}
      </button>
      <button
        type="button"
        className="ev-show"
        onClick={() => r.stepId !== undefined && onShow(r.stepId)}
        disabled={r.stepId === undefined}
      >
        Show in proof tree {"\u2192"}
      </button>
      {kind === "rule" && <p className="ev-text">{r.text}</p>}
    </li>
  );
}

function Group({
  title,
  hint,
  items,
  kind,
  nodes,
  onShow,
  selectedId,
  open,
}: {
  title: string;
  hint: string;
  items: Reason[];
  kind: "rule" | "fact" | "builtin";
  nodes: ReadonlyMap<number, TraceNode>;
  onShow: Show;
  selectedId: number | null;
  open: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <details className="ev-group" open={open}>
      <summary>
        <span className="ev-title">{title}</span>
        <span className="count">{items.length}</span>
        <span className="ev-hint">{hint}</span>
      </summary>
      <ul>
        {items.map((r, i) => (
          <EvidenceItem
            key={`${r.stepId ?? "x"}-${i}`}
            r={r}
            node={r.stepId === undefined ? undefined : nodes.get(r.stepId)}
            kind={kind}
            onShow={onShow}
            selectedId={selectedId}
          />
        ))}
      </ul>
    </details>
  );
}

// Failure reasons keep their status words, so what failed, what did not match and
// what was never reached stay distinct.
function AttemptItem({ r, onShow, nodes }: { r: Reason; onShow: Show; nodes: ReadonlyMap<number, TraceNode> }) {
  return (
    <li className={`attempt ${r.status}`}>
      <span className="attempt-tag">
        <span aria-hidden="true">{SYMBOL[r.status]}</span> {LABEL[r.status]}
      </span>
      <span className="attempt-text">
        {r.text}
        {r.stepId !== undefined && nodes.has(r.stepId) && (
          <>
            {" "}
            <button type="button" className="linkbtn" onClick={() => onShow(r.stepId!)}>
              show in proof
            </button>
          </>
        )}
      </span>
      {r.details && r.details.length > 0 && (
        <ul className="attempt-sub">
          {r.details.map((d, i) => (
            <AttemptItem key={i} r={d} onShow={onShow} nodes={nodes} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Attempts({ title, items, onShow, nodes }: { title: string; items: Reason[]; onShow: Show; nodes: ReadonlyMap<number, TraceNode> }) {
  if (items.length === 0) return null;
  return (
    <div className="ev-attempts">
      <h3 className="ev-title">{title}</h3>
      <ul>
        {items.map((r, i) => (
          <AttemptItem key={i} r={r} onShow={onShow} nodes={nodes} />
        ))}
      </ul>
    </div>
  );
}

type Props = {
  summary: DecisionSummary;
  nodes: ReadonlyMap<number, TraceNode>;
  onShow: Show;
  selectedId: number | null;
};

// The decision's evidence, from the engine's own summary. Each item selects the
// matching node in the proof explorer below.
export function Evidence({ summary, nodes, onShow, selectedId }: Props) {
  const failed = summary.outcome === "not-proven";
  const incomplete = summary.outcome === "incomplete";
  return (
    <section className="card evidence" aria-labelledby="evidence-title">
      <header className="section-head">
        <p className="eyebrow">Understand</p>
        <h2 id="evidence-title">{failed ? "What the engine tried" : incomplete ? "Why it stopped" : "Why this holds"}</h2>
        <p className="hint first">{summary.meaning}</p>
      </header>

      {failed ? (
        <Attempts title="Clauses tried for the query" items={summary.rules} onShow={onShow} nodes={nodes} />
      ) : (
        <div className="ev-groups">
          <Group
            title="Rules applied"
            hint="clauses with conditions"
            items={summary.rules}
            kind="rule"
            nodes={nodes}
            onShow={onShow}
            selectedId={selectedId}
            open
          />
          <Group
            title="Facts matched"
            hint="clauses taken as given"
            items={summary.facts}
            kind="fact"
            nodes={nodes}
            onShow={onShow}
            selectedId={selectedId}
            open
          />
          <Group
            title="Comparisons that held"
            hint="built-in checks"
            items={summary.comparisons}
            kind="builtin"
            nodes={nodes}
            onShow={onShow}
            selectedId={selectedId}
            open
          />
        </div>
      )}
      <Attempts title={failed ? "Blocked directly in the query" : incomplete ? "Execution" : "Why"} items={summary.blocks} onShow={onShow} nodes={nodes} />
      {summary.notes.map(n => (
        <p key={n} className="sum-note">
          {n}
        </p>
      ))}
    </section>
  );
}
