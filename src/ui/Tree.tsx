import { memo, useCallback, useState } from "react";
import type { TraceNode } from "../engine/trace.js";
import { displayTerm } from "../engine/terms.js";

type TreeProps = {
  node: TraceNode;
  selected: TraceNode | null;
  onSelect: (node: TraceNode) => void;
};

type NodeViewProps = TreeProps & { level: number };

const DEFAULT_EXPANDED_LEVEL = 4;

const MARKS: Record<TraceNode["result"], { symbol: string; label: string }> = {
  match: { symbol: "✓", label: "matched" },
  fail: { symbol: "✗", label: "failed" },
  builtin: { symbol: "⊕", label: "built-in" },
};

function isSelected(a: TraceNode, b: TraceNode | null): boolean {
  return a === b;
}

function label(node: TraceNode): string {
  if (node.clause === null && node.goal.kind === "compound" && node.goal.name === "query") {
    return `?- ${node.goal.args.map(displayTerm).join(", ")}`;
  }
  return displayTerm(node.goal);
}

const NodeView = memo(function NodeView({ node, selected, onSelect, level }: NodeViewProps) {
  const [collapsed, setCollapsed] = useState(level > DEFAULT_EXPANDED_LEVEL);
  const hasChildren = node.children.length > 0;
  const mark = MARKS[node.result];

  const handleClick = useCallback(() => {
    if (hasChildren) setCollapsed(c => !c);
    onSelect(node);
  }, [hasChildren, node, onSelect]);

  return (
    <li>
      <button
        type="button"
        onClick={handleClick}
        aria-expanded={hasChildren ? !collapsed : undefined}
        className={`tree-btn${isSelected(node, selected) ? " selected" : ""}`}
      >
        <span className="caret" aria-hidden="true">
          {hasChildren ? (collapsed ? "▸" : "▾") : ""}
        </span>
        <span className={`mark ${node.result}`} title={mark.label} aria-label={mark.label}>
          {mark.symbol}
        </span>
        <span className="goal">{label(node)}</span>
        {node.sourceLine !== null && <span className="line-no">line {node.sourceLine}</span>}
      </button>
      {hasChildren && !collapsed && (
        <ul role="group">
          {node.children.map((child, i) => (
            <NodeView
              key={i}
              node={child}
              selected={selected}
              onSelect={onSelect}
              level={level + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
});

export function Tree({ node, selected, onSelect }: TreeProps) {
  return (
    <ul className="tree" role="tree" aria-label="Derivation tree">
      <NodeView node={node} selected={selected} onSelect={onSelect} level={0} />
    </ul>
  );
}
