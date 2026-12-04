import { useMemo } from "react";
import type { Clause } from "../engine/terms.js";
import { CopyButton } from "./CopyButton.js";
import { indicatorsOf } from "./queryCheck.js";
import { validateQuery } from "./runQuery.js";

// What a judge can paste to see the validation boundary refuse a meta-call.
export const HOSTILE_QUERY = "assertz(heir(mallory, hack))";

type Props = {
  phase: "translating" | "confirming";
  question: string;
  queryText: string;
  onQuery: (value: string) => void;
  source: string | null;
  sourceLabel: string;
  message: string | null;
  rejected: boolean;
  onRun: () => void;
  onBack: () => void;
  // The program the query will be checked against.
  clauses: Clause[];
};

// The approval step. Nothing runs until the user presses the primary button, and
// it always runs the text currently in the box.
export function QueryReview({
  phase,
  question,
  queryText,
  onQuery,
  source,
  sourceLabel,
  message,
  rejected,
  onRun,
  onBack,
  clauses,
}: Props) {
  // Same validation the gateway applies, shown while the reviewer reads or edits.
  const check = useMemo(() => validateQuery(queryText, clauses), [queryText, clauses]);
  if (phase === "translating") {
    return (
      <section className="card card-hero" aria-busy="true" aria-labelledby="review-title">
        <p className="eyebrow">Translating</p>
        <h1 tabIndex={-1} id="review-title" className="display">
          <span className="spinner" aria-hidden="true" />
          Writing one query.
        </h1>
        <blockquote className="asked">{question}</blockquote>
        <p className="lede">
          The model sees the program and your question. It returns one line of Prolog, or nothing. It
          never sees an answer.
        </p>
        <div className="ask-row">
          <button type="button" className="btn btn-quiet" onClick={onBack}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  const offline = source === "offline" || source === null;
  return (
    <section className="card card-hero card-approve" aria-labelledby="review-title">
      <p className="eyebrow">Awaiting your approval &middot; nothing has run</p>
      <h1 tabIndex={-1} id="review-title" className="display">
        Review the query.
      </h1>
      <blockquote className="asked">{question}</blockquote>
      <p className="lede">
        {offline ? "A prepared translation, no model used." : `${sourceLabel} translated your question into one query.`}{" "}
        Edit it if it is wrong, then approve it.
      </p>

      <div className="query-head">
        <label htmlFor="query">Query to run</label>
        <CopyButton text={queryText} />
      </div>
      <input
        id="query"
        className="querybox"
        value={queryText}
        onChange={e => onQuery(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={rejected}
        aria-describedby={message && !rejected ? "query-msg query-validation" : "query-validation query-hint"}
      />
      <p className={`vpill ${check.ok ? "ok" : "bad"}`} id="query-validation" role="status" aria-live="polite">
        {check.ok
          ? `\u2713 Valid query \u00b7 predicate ${indicatorsOf(check.goals)}`
          : `\u2715 Rejected before engine: ${check.message}`}
      </p>
      {message && !rejected && (
        <p className="error" id="query-msg" role="alert">
          {message}
        </p>
      )}
      <p className="hint" id="query-hint">
        Running checks the syntax, and that every predicate exists in this program with the right
        number of arguments. Atoms are lowercase, variables uppercase.
      </p>

      <div className="ask-row">
        <button type="button" className="btn btn-primary btn-lg" onClick={onRun}>
          Approve and run
        </button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="linkbtn hostile" onClick={() => onQuery(HOSTILE_QUERY)}>
          Test hostile query
        </button>
        <span className={`mode${offline ? "" : " live"}`}>
          <span className="mode-dot" aria-hidden="true" />
          {offline ? "No model used" : `${sourceLabel} \u00b7 temperature 0`}
        </span>
      </div>
    </section>
  );
}
