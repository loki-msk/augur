import type { Solution } from "../engine/terms.js";

type AnswerProps = {
  solutions: Solution[];
  index: number;
  predicate: string | null;
  onPrev: () => void;
  onNext: () => void;
  // The solution cap ended the search, so more proofs may exist.
  more?: boolean;
};

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function describe(solution: Solution, predicate: string | null): string {
  const b = solution.bindings;
  if (predicate === "heir" && b.X !== undefined && b.Basis !== undefined) {
    if (b.Basis === "surviving_child") {
      return `${titleCase(b.X)} inherits as a surviving child.`;
    }
    if (b.Basis === "share_of_predeceased_child") {
      return `${titleCase(b.X)} inherits the share of a child who died before Mary.`;
    }
    return `${titleCase(b.X)} inherits on the ground ${b.Basis.replace(/_/g, " ")}.`;
  }
  if (predicate === "eligible" && b.Why !== undefined) {
    const who = b.H !== undefined ? titleCase(b.H) : "The household";
    return `${who} is eligible under the ${b.Why.replace(/_/g, " ")}.`;
  }
  const entries = Object.entries(b);
  if (entries.length === 0) return "The query holds.";
  return entries.map(([key, value]) => `${key} = ${value}`).join(", ");
}

// Presentational only: stepping changes `index` in the parent and never re-runs the solver.
export function Answer({ solutions, index, predicate, onPrev, onNext, more }: AnswerProps) {
  const current = solutions[index];
  if (current === undefined) {
    return <p className="answer-sub">No answer found.</p>;
  }

  return (
    <>
      <div className="verdict proven">
        <span className="dot" />
        Proven
      </div>
      <h2 className="answer-line">{describe(current, predicate)}</h2>
      <p className="answer-sub">
        Derived by the solver. {more ? `${solutions.length} proofs found; the cap stopped the search, so more may exist.` : solutions.length === 1 ? "One proof exists." : `${solutions.length} proofs exist.`}
      </p>
      {solutions.length > 1 && (
        <div className="stepper">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onPrev}
            disabled={index <= 0}
            aria-label="Previous proof"
          >
            ←
          </button>
          <span>
            proof {index + 1} of {solutions.length}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onNext}
            disabled={index >= solutions.length - 1}
            aria-label="Next proof"
          >
            →
          </button>
        </div>
      )}
    </>
  );
}
