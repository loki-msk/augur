import { useEffect, useMemo, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { TraceNode } from "../engine/trace.js";
import { displayTerm } from "../engine/terms.js";
import { scrollWithin } from "./scroll.js";

export type NodeKind = "query" | "rule" | "fact" | "builtin" | "failed";

export function kindOf(node: TraceNode): NodeKind {
  if (node.result === "fail") return "failed";
  if (node.result === "builtin") return "builtin";
  if (node.clause === null) return "query";
  return node.clause.body.length === 0 ? "fact" : "rule";
}

// Each kind has a symbol and a word, so colour is never the only signal.
export const KIND: Record<NodeKind, { symbol: string; word: string }> = {
  query: { symbol: "?", word: "Query" },
  rule: { symbol: "✓", word: "Rule" },
  fact: { symbol: "✓", word: "Fact" },
  builtin: { symbol: "⊕", word: "Built-in" },
  failed: { symbol: "✗", word: "Failed" },
};

export function label(node: TraceNode): string {
  if (node.clause === null && node.goal.kind === "compound" && node.goal.name === "query") {
    return `?- ${node.goal.args.map(displayTerm).join(", ")}`;
  }
  return displayTerm(node.goal);
}

export function lineLabel(node: TraceNode): string | null {
  if (node.sourceLine === null) return null;
  return node.sourceEndLine !== null && node.sourceEndLine > node.sourceLine
    ? `L${node.sourceLine}–${node.sourceEndLine}`
    : `L${node.sourceLine}`;
}

export function flatten(root: TraceNode): TraceNode[] {
  const out: TraceNode[] = [];
  const walk = (n: TraceNode) => {
    out.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  return out;
}

export function parentMap(root: TraceNode): Map<number, TraceNode> {
  const map = new Map<number, TraceNode>();
  const walk = (n: TraceNode) => {
    for (const c of n.children) {
      map.set(c.id, n);
      walk(c);
    }
  };
  walk(root);
  return map;
}

type TreeProps = {
  root: TraceNode;
  selectedId: number | null;
  expanded: ReadonlySet<number>;
  onSelect: (id: number) => void;
  onToggle: (id: number) => void;
};

function visible(root: TraceNode, expanded: ReadonlySet<number>): TraceNode[] {
  const out: TraceNode[] = [];
  const walk = (n: TraceNode) => {
    out.push(n);
    if (expanded.has(n.id)) n.children.forEach(walk);
  };
  walk(root);
  return out;
}

export function Tree({ root, selectedId, expanded, onSelect, onToggle }: TreeProps) {
  const ref = useRef<HTMLUListElement>(null);
  const parents = useMemo(() => parentMap(root), [root]);
  const shown = useMemo(() => visible(root, expanded), [root, expanded]);
  const selected = useMemo(() => flatten(root).find(n => n.id === selectedId) ?? null, [root, selectedId]);
  const focusable = selected && shown.includes(selected) ? selected.id : root.id;

  // Keep the selected node in view inside the tree panel, without moving the page.
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-id="${selectedId}"] > .node`);
    const scroller = ref.current?.closest<HTMLElement>(".pane-body");
    if (el && scroller) scrollWithin(scroller, el);
  }, [selectedId, expanded]);

  const move = (node: TraceNode | undefined) => {
    if (!node) return;
    onSelect(node.id);
    ref.current?.querySelector<HTMLElement>(`[data-id="${node.id}"]`)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    if (!item || e.target !== item) return;
    const id = Number(item.dataset.id);
    const at = shown.findIndex(n => n.id === id);
    const node = shown[at];
    if (!node) return;
    switch (e.key) {
      case "ArrowDown":
        move(shown[at + 1]);
        break;
      case "ArrowUp":
        move(shown[at - 1]);
        break;
      case "Home":
        move(shown[0]);
        break;
      case "End":
        move(shown[shown.length - 1]);
        break;
      case "ArrowRight":
        if (node.children.length > 0 && !expanded.has(node.id)) onToggle(node.id);
        else move(node.children[0]);
        break;
      case "ArrowLeft":
        if (node.children.length > 0 && expanded.has(node.id)) onToggle(node.id);
        else move(parents.get(node.id));
        break;
      case "Enter":
      case " ":
        onSelect(node.id);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <ul className="tree" role="tree" aria-label="Proof tree" ref={ref} onKeyDown={onKeyDown}>
      <TreeNode
        node={root}
        level={1}
        selectedId={selectedId}
        selectedLine={selected?.sourceLine ?? null}
        expanded={expanded}
        focusable={focusable}
        onSelect={onSelect}
        onToggle={onToggle}
      />
    </ul>
  );
}

type NodeProps = {
  node: TraceNode;
  level: number;
  selectedId: number | null;
  selectedLine: number | null;
  expanded: ReadonlySet<number>;
  focusable: number;
  onSelect: (id: number) => void;
  onToggle: (id: number) => void;
};

function TreeNode({ node, level, selectedId, selectedLine, expanded, focusable, onSelect, onToggle }: NodeProps) {
  const kind = kindOf(node);
  const hasChildren = node.children.length > 0;
  const open = expanded.has(node.id);
  const isSelected = node.id === selectedId;
  // Another step that used the same clause as the selected one.
  const related = !isSelected && selectedLine !== null && node.sourceLine === selectedLine;
  const where = lineLabel(node);

  return (
    <li
      role="treeitem"
      data-id={node.id}
      aria-level={level}
      aria-expanded={hasChildren ? open : undefined}
      aria-selected={isSelected}
      tabIndex={node.id === focusable ? 0 : -1}
    >
      <div
        className={`node ${kind}${isSelected ? " selected" : ""}${related ? " related" : ""}`}
        onClick={() => onSelect(node.id)}
      >
        <span
          className={`caret${hasChildren ? "" : " none"}`}
          aria-hidden="true"
          onClick={e => {
            if (!hasChildren) return;
            e.stopPropagation();
            onToggle(node.id);
          }}
        >
          {hasChildren ? (open ? "▾" : "▸") : ""}
        </span>
        <span className="node-mark" aria-hidden="true">
          {KIND[kind].symbol}
        </span>
        <span className="node-goal">{label(node)}</span>
        <span className="node-tags">
          {related && <span className="node-same" title="Uses the same clause as the selected step" />}
          <span className="node-kind">{KIND[kind].word}</span>
          {where && <span className="node-line">{where}</span>}
        </span>
      </div>
      {hasChildren && open && (
        <ul role="group">
          {node.children.map((child, i) => (
            <TreeNode
              key={child.id >= 0 ? child.id : i}
              node={child}
              level={level + 1}
              selectedId={selectedId}
              selectedLine={selectedLine}
              expanded={expanded}
              focusable={focusable}
              onSelect={onSelect}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
