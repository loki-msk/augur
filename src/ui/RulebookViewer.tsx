import { useMemo, useState } from "react";
import type { Clause } from "../engine/terms.js";
import type { ProgramDef } from "../programs/index.js";
import { applyWhatIf, describeError, isModified, normalizeSource, validateProgram } from "../programs/edit.js";
import { Dialog } from "./Dialog.js";
import { SourceInspector } from "./SourceInspector.js";

export function ModifiedBadge() {
  return (
    <span className="badge-mod" title="This ruleset differs from the original fixture">
      Modified ruleset
    </span>
  );
}

type BarProps = { def: ProgramDef; clauseCount: number; modified: boolean; onOpen: () => void };

// One compact line on the question screen. The full source opens in a drawer.
export function RulebookBar({ def, clauseCount, modified, onOpen }: BarProps) {
  return (
    <button type="button" className="rulebook-bar" onClick={onOpen}>
      <span className="rulebook-text">
        <b>{def.label} rulebook</b>
        <span className="dim"> &middot; {clauseCount} clauses</span>
        {modified && <ModifiedBadge />}
      </span>
      <span className="rulebook-action">{"\u270E"} View &amp; edit rules</span>
    </button>
  );
}

type WhatIfProps = {
  def: ProgramDef;
  // The source currently in force.
  current: string;
  modified: boolean;
  // Apply a new source. The parent validates it again before using it.
  onApply: (source: string) => void;
  // Results view: applying runs the approved query again.
  reprove: boolean;
};

// Preset what-ifs and reset. Each preset is a small edit of the original source.
export function WhatIfPresets({ def, current, modified, onApply, reprove }: WhatIfProps) {
  return (
    <div className="whatif-presets">
      <div className="chips" role="group" aria-label="What-if presets">
        {def.whatIfs.map(w => {
          const next = applyWhatIf(def.source, w);
          const active = next !== null && !isModified(next, current);
          return (
            <button
              type="button"
              key={w.id}
              className={`chip${active ? " chip-on" : ""}`}
              disabled={next === null}
              aria-pressed={active}
              title={w.effect}
              onClick={() => next !== null && onApply(next)}
            >
              {w.label}
            </button>
          );
        })}
        {modified && (
          <button type="button" className="chip chip-reset" onClick={() => onApply(def.source)}>
            Reset to original
          </button>
        )}
      </div>
      {def.whatIfs.map(w => {
        const next = applyWhatIf(def.source, w);
        return next !== null && !isModified(next, current) ? (
          <p className="hint" key={w.id}>
            {w.effect} {reprove ? "The proof below was re-run on the modified rules." : ""}
          </p>
        ) : null;
      })}
    </div>
  );
}

type ViewerProps = {
  def: ProgramDef;
  // The source in force and its parsed clauses.
  source: string;
  clauses: Clause[];
  modified: boolean;
  open: boolean;
  onClose: () => void;
  onApply: (source: string) => void;
  reprove: boolean;
};

export function RulebookViewer({ def, source, clauses, modified, open, onClose, onApply, reprove }: ViewerProps) {
  return (
    <Dialog open={open} onClose={onClose} title={`${def.label} rulebook`} eyebrow="Rulebook" variant="drawer">
      <RulebookBody
        def={def}
        source={source}
        clauses={clauses}
        modified={modified}
        onApply={onApply}
        reprove={reprove}
      />
    </Dialog>
  );
}

function RulebookBody({
  def,
  source,
  clauses,
  modified,
  onApply,
  reprove,
}: Omit<ViewerProps, "open" | "onClose">) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(source);
  const check = useMemo(() => (editing ? validateProgram(draft) : null), [editing, draft]);
  const unchanged = normalizeSource(draft).trimEnd() === normalizeSource(source).trimEnd();
  const canApply = check?.ok === true && !unchanged;
  return (
    <>
      <p className="hint first">
        These are the facts and rules the solver works from. A query cannot add to them, and the solver
        only derives what these clauses entail. You can edit them here to ask "what if": edits stay in this
        tab and never change the fixture file.
      </p>
      <div className="whatif-head">
        {modified && <ModifiedBadge />}
        <button
          type="button"
          className="btn-edit btn-edit-lg"
          aria-pressed={editing}
          onClick={() => {
            setDraft(source);
            setEditing(e => !e);
          }}
        >
          {editing ? "Stop editing" : `\u270E Edit rules / What-if`}
        </button>
        {modified && (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => onApply(def.source)}>
            Reset to original
          </button>
        )}
      </div>
      <p className="whatif-label">Try a what-if, or edit the rules yourself:</p>
      <WhatIfPresets def={def} current={source} modified={false} onApply={onApply} reprove={reprove} />
      {editing ? (
        <div className="editor">
          <label htmlFor="rule-editor" className="sr-only">
            Program source
          </label>
          <textarea
            id="rule-editor"
            className="editor-input"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            spellCheck={false}
            wrap="off"
            rows={16}
            aria-invalid={check?.ok === false}
            aria-describedby="rule-editor-status"
          />
          <div id="rule-editor-status" aria-live="polite">
            {check?.ok === false ? (
              <ul className="editor-errors" role="alert">
                {check.errors.slice(0, 5).map((e, i) => (
                  <li key={i}>{describeError(e)}</li>
                ))}
                {check.errors.length > 5 && <li>and {check.errors.length - 5} more</li>}
              </ul>
            ) : (
              <p className="editor-ok">
                {unchanged ? "No changes yet." : `\u2713 Valid program \u00b7 ${check?.clauses.length ?? 0} clauses`}
              </p>
            )}
          </div>
          <div className="editor-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={!canApply} onClick={() => onApply(draft)}>
              {reprove ? "Apply & Re-prove" : "Apply changes"}
            </button>
            <span className="hint">Nothing runs until you apply, and the engine rejects invalid programs.</span>
          </div>
        </div>
      ) : (
        <SourceInspector
          source={source}
          clauses={clauses}
          file={modified ? `${def.file} (modified)` : def.file}
          onEdit={() => {
            setDraft(source);
            setEditing(true);
          }}
        />
      )}
      <div className="scope">
        <h3>What this program can answer</h3>
        <ul>
          {def.supports.map(s => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <h3>What it cannot answer</h3>
        <ul>
          {def.outside.map(s => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <h3>Predicates a query may use</h3>
        <ul className="preds">
          {def.predicates.map(p => (
            <li key={p.signature}>
              <code>{p.signature}</code> {p.meaning}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
