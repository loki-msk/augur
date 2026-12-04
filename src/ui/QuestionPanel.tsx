import type { ProgramDef } from "../programs/index.js";

type Props = {
  def: ProgramDef;
  question: string;
  onQuestion: (value: string) => void;
  onAsk: (text: string) => void;
  message: string | null;
  outOfScope: string | null;
  live: boolean;
  liveLabel: string;
};

export function QuestionPanel({ def, question, onQuestion, onAsk, message, outOfScope, live, liveLabel }: Props) {
  return (
    <section className="card card-hero" aria-labelledby="ask-title">
      <h1 tabIndex={-1} id="ask-title" className="display">
        What would you like to know?
      </h1>
      <p className="lede">Ask a question about the rules in this program.</p>

      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <textarea
        id="question"
        className="question-input"
        value={question}
        onChange={e => onQuestion(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onAsk(question);
        }}
        rows={3}
        maxLength={1000}
        placeholder={def.examples[0]}
        aria-describedby="question-help"
      />

      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      {outOfScope && (
        <div className="notice" role="alert">
          <strong>Outside the scope of this program.</strong>
          <p>{outOfScope}</p>
          <p>No query was generated and nothing was executed.</p>
        </div>
      )}

      <div className="ask-row">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => onAsk(question)}>
          Ask AUGUR
        </button>
        <span className={`mode${live ? " live" : ""}`} id="question-help">
          <span className="mode-dot" aria-hidden="true" />
          {live ? `Live AI translation \u00b7 ${liveLabel}` : "Offline translation"}
        </span>
      </div>

      <div className="examples">
        <span className="examples-label">Try</span>
        <div className="chips" role="group" aria-label="Example questions">
          {def.examples.map(q => (
            <button type="button" key={q} className="chip" onClick={() => onAsk(q)}>
              {q}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
