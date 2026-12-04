import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { TraceNode } from "../engine/trace.js";
import { displayTerm } from "../engine/terms.js";

type TreeProps = {
  node: TraceNode;
  selected: TraceNode | null;
  onSelect: (node: TraceNode) => void;
  // Ids of nodes that must be open, such as the ancestors of a node chosen from the summary.
  openIds?: ReadonlySet<number>;
};
type NodeViewProps = TreeProps & { level: number };

const DEFAULT_EXPANDED_LEVEL = 4;
const NO_IDS: ReadonlySet<number> = new Set();

// Each state has a symbol and a word, so colour is never the only signal.
function kindOf(node: TraceNode): { symbol: string; word: string; cls: string } {
  if (node.result === "fail") return { symbol: "✗", word: "failed", cls: "fail" };
  if (node.result === "builtin") return { symbol: "⊕", word: "comparison", cls: "builtin" };
  if (node.clause === null) return { symbol: "?", word: "query", cls: "match" };
  return node.clause.body.length === 0
    ? { symbol: "✓", word: "fact", cls: "match" }
    : { symbol: "✓", word: "rule", cls: "match" };
}

function label(node: TraceNode): string {
  if (node.clause === null && node.goal.kind === "compound" && node.goal.name === "query") {
    return `?- ${node.goal.args.map(displayTerm).join(", ")}`;
  }
  return displayTerm(node.goal);
}

const NodeView = memo(function NodeView({ node, selected, onSelect, level, openIds = NO_IDS }: NodeViewProps) {
  const [collapsed, setCollapsed] = useState(level > DEFAULT_EXPANDED_LEVEL && !openIds.has(node.id));
  const hasChildren = node.children.length > 0;
  const kind = kindOf(node);
  const isSelected = node === selected;
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (openIds.has(node.id)) setCollapsed(false);
  }, [openIds, node.id]);

  useEffect(() => {
    if (isSelected) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [isSelected]);

  const handleClick = useCallback(() => {
    if (hasChildren) setCollapsed(c => !c);
    onSelect(node);
  }, [hasChildren, node, onSelect]);

  return (
    <li role="treeitem" aria-expanded={hasChildren ? !collapsed : undefined} aria-selected={isSelected}>
      <button
        ref={ref}
        type="button"
        onClick={handleClick}
        className={`tree-btn${isSelected ? " selected" : ""}`}
      >
        <span className="caret" aria-hidden="true">
          {hasChildren ? (collapsed ? "▸" : "▾") : ""}
        </span>
        <span className={`mark ${kind.cls}`} aria-hidden="true">
          {kind.symbol}
        </span>
        <span className="goal">{label(node)}</span>
        <span className={`kind ${kind.cls}`}>{kind.word}</span>
        {node.sourceLine !== null && <span className="line-no">line {node.sourceLine}</span>}
      </button>
      {hasChildren && !collapsed && (
        <ul role="group">
          {node.children.map((child, i) => (
            <NodeView
              key={child.id >= 0 ? child.id : i}
              node={child}
              selected={selected}
              onSelect={onSelect}
              level={level + 1}
              openIds={openIds}
            />
          ))}
        </ul>
      )}
    </li>
  );
});

export function Tree({ node, selected, onSelect, openIds }: TreeProps) {
  return (
    <ul className="tree" role="tree" aria-label="Derivation tree">
      <NodeView node={node} selected={selected} onSelect={onSelect} level={0} openIds={openIds} />
    </ul>
  );
}
