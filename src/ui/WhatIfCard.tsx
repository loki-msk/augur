import type { ProgramDef } from "../programs/index.js";
import { ModifiedBadge, WhatIfPresets } from "./RulebookViewer.js";

type Props = {
  def: ProgramDef;
  source: string;
  modified: boolean;
  onApply: (source: string) => void;
  onEdit: () => void;
};

// Shown with the result so a judge can change a fact and watch the proof flip.
export function WhatIfCard({ def, source, modified, onApply, onEdit }: Props) {
  return (
    <section className="card whatif-card" aria-labelledby="whatif-title">
      <div className="whatif-card-head">
        <h2 id="whatif-title" className="whatif-title">
          What-if
          {modified && <ModifiedBadge />}
        </h2>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onEdit}>
          Edit rules / What-if
        </button>
      </div>
      <p className="hint first">
        Change a fact or rule, then re-prove the same approved query. The solver runs again on your edited
        ruleset. The original file is never touched.
      </p>
      <WhatIfPresets def={def} current={source} modified={modified} onApply={onApply} reprove />
    </section>
  );
}
