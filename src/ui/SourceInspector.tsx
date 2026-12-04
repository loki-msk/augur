import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import type { Clause } from "../engine/terms.js";
import { scrollWithin } from "./scroll.js";

type Props = {
  source: string;
  clauses: Clause[];
  // The clause behind the selected step: first and last line (inclusive).
  highlight?: { start: number; end: number } | null;
  file?: string;
  // Fills its parent and scrolls on its own, or grows to its content.
  fill?: boolean;
  // When given, the header offers an Edit button instead of the read-only tag.
  onEdit?: () => void;
};

const TOKEN = /([A-Z_][A-Za-z0-9_]*)|(:-)|([a-z][A-Za-z0-9_]*)(?=\()|(\d+)/g;

function Code({ text }: { text: string }) {
  if (text.trimStart().startsWith("%")) return <span className="tk-cm">{text}</span>;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const cls = m[1] ? "tk-var" : m[2] ? "tk-op" : m[3] ? "tk-pred" : "tk-num";
    out.push(
      <span className={cls} key={at}>
        {m[0]}
      </span>
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

// The program text, read-only. Facts and rules are marked in the gutter, and the
// clause behind the selected proof step is highlighted and scrolled into view.
export function SourceInspector({ source, clauses, highlight, file, fill = false, onEdit }: Props) {
  const lines = useMemo(() => source.replace(/\s+$/, "").split("\n"), [source]);
  const kinds = useMemo(() => {
    const map = new Map<number, "fact" | "rule">();
    for (const c of clauses) {
      const end = c.source.endLine ?? c.source.line;
      for (let n = c.source.line; n <= end; n++) map.set(n, c.body.length === 0 ? "fact" : "rule");
    }
    return map;
  }, [clauses]);
  const box = useRef<HTMLDivElement>(null);
  const start = highlight?.start ?? null;

  useEffect(() => {
    if (start === null || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-line="${start}"]`);
    if (el) scrollWithin(box.current, el, true);
  }, [start, highlight?.end]);

  return (
    <div className={`source${fill ? " fill" : ""}`}>
      <div className="source-head">
        <span className="source-file">{file ?? "program.pl"}</span>
        <span className="source-legend">
          <span className="lg lg-fact">fact</span>
          <span className="lg lg-rule">rule</span>
          {onEdit ? (
            <button type="button" className="btn-edit" onClick={onEdit}>
              {"\u270E"} Edit
            </button>
          ) : (
            <span className="source-ro">read-only</span>
          )}
        </span>
      </div>
      <div className="source-code" ref={box} tabIndex={0} role="region" aria-label="Program source, read-only">
        {lines.map((line, i) => {
          const n = i + 1;
          const on = highlight ? n >= highlight.start && n <= highlight.end : false;
          const kind = kinds.get(n);
          return (
            <div
              key={n}
              data-line={n}
              className={`sl${on ? " on" : ""}${kind ? ` ${kind}` : ""}`}
              aria-current={on ? "true" : undefined}
            >
              <span className="sl-n">{n}</span>
              <span className="sl-t">
                <Code text={line} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
