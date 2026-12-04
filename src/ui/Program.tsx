type ProgramProps = {
  source: string;
  highlightLine?: number | null;
};

const VAR = /^[A-Z][A-Za-z0-9_]*$/;

function Line({ text }: { text: string }) {
  if (text.trimStart().startsWith("%")) {
    return <span className="cm">{text}</span>;
  }
  const parts = text.split(/(\b[A-Z][A-Za-z0-9_]*\b)/g);
  return (
    <>
      {parts.map((part, i) =>
        VAR.test(part) ? (
          <span className="v" key={i}>
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

export function Program({ source, highlightLine }: ProgramProps) {
  const lines = source.replace(/\s+$/, "").split("\n");
  const clauses = lines.filter(l => /\.\s*$/.test(l) && !l.trimStart().startsWith("%")).length;

  return (
    <section className="panel" aria-label="The will as a Prolog program">
      <div className="program-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          The will, as Prolog
        </p>
        <span className="badge">{clauses} clauses · read-only</span>
      </div>
      <div className="program">
        {lines.map((line, i) => (
          <div
            className={`pline${highlightLine === i + 1 ? " hl" : ""}`}
            key={i}
            id={`line-${i + 1}`}
          >
            <span className="n">{i + 1}</span>
            <span>
              <Line text={line} />
            </span>
          </div>
        ))}
      </div>
      <p className="hint">
        Facts and rules in the original syntax. The query cannot introduce new ones; the solver
        only derives what these clauses entail.
      </p>
    </section>
  );
}
