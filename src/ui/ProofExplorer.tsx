import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Clause } from "../engine/terms.js";
import type { TraceNode } from "../engine/trace.js";
import { explainStep, nodeBindings } from "../explanations/step.js";
import { SourceInspector } from "./SourceInspector.js";
import { KIND, Tree, flatten, kindOf, label, parentMap } from "./Tree.js";
import { prefersReducedMotion } from "./scroll.js";

const DEFAULT_EXPANDED_LEVEL = 4;

function initialExpanded(root: TraceNode): Set<number> {
  const open = new Set<number>();
  const walk = (n: TraceNode, level: number) => {
    if (level < DEFAULT_EXPANDED_LEVEL && n.children.length > 0) open.add(n.id);
    n.children.forEach(c => walk(c, level + 1));
  };
  walk(root, 0);
  return open;
}

type Props = {
  root: TraceNode | null;
  selectedId: number | null;
  onSelect: (id: number) => void;
  // The answer bindings of the proof being shown, for the query node.
  answer: Record<string, string> | null;
  source: string;
  file: string;
  clauses: Clause[];
  // Which proof of the result is shown.
  proofIndex: number;
  proofCount: number;
  onProof: (i: number) => void;
  emptyMessage: string;
  kindNote: string;
};

export function ProofExplorer({
  root,
  selectedId,
  onSelect,
  answer,
  source,
  file,
  clauses,
  proofIndex,
  proofCount,
  onProof,
  emptyMessage,
  kindNote,
}: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => (root ? initialExpanded(root) : new Set()));
  const inspector = useRef<HTMLDivElement>(null);
  const all = useMemo(() => (root ? flatten(root) : []), [root]);
  const parents = useMemo(() => (root ? parentMap(root) : new Map<number, TraceNode>()), [root]);

  // Whenever the selection changes, whether by click, key, step buttons or the
  // summary above, open its ancestors so it is visible in the tree.
  useEffect(() => {
    if (selectedId === null) return;
    setExpanded(prev => {
      let next: Set<number> | null = null;
      for (let n = parents.get(selectedId); n; n = parents.get(n.id)) {
        if (!prev.has(n.id)) (next ??= new Set(prev)).add(n.id);
      }
      return next ?? prev;
    });
  }, [selectedId, parents]);

  const toggle = useCallback((id: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  if (!root) {
    return (
      <section className="card explorer" id="proof" aria-labelledby="proof-title">
        <header className="section-head">
          <p className="eyebrow">Verify</p>
          <h2 id="proof-title">Proof explorer</h2>
        </header>
        <p className="hint first">{emptyMessage}</p>
      </section>
    );
  }

  const selected = all.find(n => n.id === selectedId) ?? root;
  const at = all.indexOf(selected);
  const step = (delta: number) => {
    const next = all[at + delta];
    if (next) onSelect(next.id);
  };
  const expandAll = () => setExpanded(new Set(all.filter(n => n.children.length > 0).map(n => n.id)));
  const collapseAll = () => setExpanded(new Set([root.id]));

  const kind = kindOf(selected);
  const bindings = nodeBindings(selected);
  const answerPairs = selected === root && answer ? Object.entries(answer) : [];
  const highlight =
    selected.sourceLine !== null
      ? { start: selected.sourceLine, end: selected.sourceEndLine ?? selected.sourceLine }
      : null;
  const where = highlight
    ? highlight.end > highlight.start
      ? `Lines ${highlight.start}–${highlight.end}`
      : `Line ${highlight.start}`
    : null;
  const failed = selected.result === "fail";
  const status = failed ? "Failed attempt" : selected.result === "builtin" ? "Holds (built-in)" : "Holds";

  return (
    <section className="card explorer" id="proof" aria-labelledby="proof-title">
      <header className="section-head explorer-head">
        <div>
          <p className="eyebrow">Verify</p>
          <h2 id="proof-title">Proof explorer</h2>
          <p className="hint first">
            {kindNote} Select any step to see the clause it used, the variables it bound and what happened.
          </p>
        </div>
        <div className="tools">
          {proofCount > 1 && (
            <div className="tool-group" aria-label="Proof">
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => onProof(Math.max(0, proofIndex - 1))}
                disabled={proofIndex <= 0}
                aria-label="Previous proof"
              >
                ←
              </button>
              <span className="tool-count">
                Proof {proofIndex + 1} of {proofCount}
              </span>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => onProof(Math.min(proofCount - 1, proofIndex + 1))}
                disabled={proofIndex >= proofCount - 1}
                aria-label="Next proof"
              >
                →
              </button>
            </div>
          )}
          <div className="tool-group" aria-label="Step">
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => step(-1)}
              disabled={at <= 0}
              aria-label="Previous step"
            >
              ←
            </button>
            <span className="tool-count">
              Step {at + 1} of {all.length}
            </span>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => step(1)}
              disabled={at >= all.length - 1}
              aria-label="Next step"
            >
              →
            </button>
          </div>
        </div>
      </header>

      <div className="explorer-grid">
        <div className="pane tree-pane">
          <div className="pane-head">
            <h3>Proof tree</h3>
            <span className="tree-tools">
              <button type="button" className="linkbtn" onClick={expandAll}>
                Expand all
              </button>
              <button type="button" className="linkbtn" onClick={collapseAll}>
                Collapse all
              </button>
            </span>
          </div>
          <div className="pane-body">
            <Tree root={root} selectedId={selected.id} expanded={expanded} onSelect={onSelect} onToggle={toggle} />
          </div>
          <div className="tree-key" aria-hidden="true">
            <span className="k-ok">✓ holds</span>
            <span className="k-fail">✗ failed</span>
            <span className="k-bi">⊕ built-in</span>
            <span>L5 = source line</span>
          </div>
          <button
            type="button"
            className="selected-strip"
            onClick={() =>
              inspector.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" })
            }
          >
            <span className="strip-goal">{label(selected)}</span>
            <span className="strip-go">View source ↓</span>
          </button>
        </div>

        <div className="pane inspector-pane" ref={inspector}>
          <div className="pane-head">
            <h3>Source inspector</h3>
            <span className={`status-chip ${failed ? "fail" : "ok"}`}>{status}</span>
          </div>
          <div className="detail" aria-live="polite">
            <div className="detail-top">
              <span className={`node-kind kind-${kind}`}>{KIND[kind].word}</span>
              <code className="detail-goal">{label(selected)}</code>
            </div>
            <dl className="detail-grid">
              <div>
                <dt>Source</dt>
                <dd>{where ?? "No clause"}</dd>
              </div>
              <div>
                <dt>{answerPairs.length > 0 ? "Answer" : "Bindings"}</dt>
                <dd>
                  {answerPairs.length > 0 || bindings.length > 0 ? (
                    <ul className="bind">
                      {(answerPairs.length > 0
                        ? answerPairs.map(([name, value]) => ({ name, value }))
                        : bindings
                      ).map(b => (
                        <li key={b.name}>
                          <code>
                            <span className="tk-var">{b.name}</span> = {b.value}
                          </code>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="dim">{failed ? "None, the clause did not match" : "None"}</span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="explain">{explainStep(selected)}</p>
            {selected.clause === null && (
              <p className="hint">No clause: this step is the query itself or a built-in predicate.</p>
            )}
          </div>
          <SourceInspector source={source} clauses={clauses} highlight={highlight} file={file} fill />
        </div>
      </div>
    </section>
  );
}
