import type { Clause } from "../engine/terms.js";
import type { ProgramDef } from "../programs/index.js";
import { Dialog } from "./Dialog.js";
import { SourceInspector } from "./SourceInspector.js";

type BarProps = { def: ProgramDef; clauseCount: number; onOpen: () => void };

// One compact line on the question screen. The full source opens in a drawer.
export function RulebookBar({ def, clauseCount, onOpen }: BarProps) {
  return (
    <button type="button" className="rulebook-bar" onClick={onOpen}>
      <span className="rulebook-text">
        <b>{def.label} rulebook</b>
        <span className="dim"> &middot; {clauseCount} clauses</span>
      </span>
      <span className="rulebook-action">View source</span>
    </button>
  );
}

type ViewerProps = {
  def: ProgramDef;
  clauses: Clause[];
  open: boolean;
  onClose: () => void;
};

export function RulebookViewer({ def, clauses, open, onClose }: ViewerProps) {
  return (
    <Dialog open={open} onClose={onClose} title={`${def.label} rulebook`} eyebrow="Read-only source" variant="drawer">
      <p className="hint first">
        These are the facts and rules the solver works from. A query cannot add to them, and the
        solver only derives what these clauses entail.
      </p>
      <SourceInspector source={def.source} clauses={clauses} file={def.file} />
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
    </Dialog>
  );
}
