type ProgramProps = {
  source: string;
  // The clause behind the selected step: first and last line (inclusive).
  highlight?: { start: number; end: number } | null;
  noun?: string;
  file?: string;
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

export function Program({ source, highlight, noun = "the will", file }: ProgramProps) {
  const title = `${noun.charAt(0).toUpperCase()}${noun.slice(1)}, as Prolog`;
  const lines = source.replace(/\s+$/, "").split("\n");
  const clauses = lines.filter(l => /\.\s*$/.test(l) && !l.trimStart().startsWith("%")).length;

  return (
    <section className="panel" aria-label={title}>
      <div className="program-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          {title}
        </p>
        <span className="badge">{file ? `${file} · ` : ""}{clauses} clauses · read-only</span>
      </div>
      <div className="program">
        {lines.map((line, i) => (
          <div
            className={`pline${highlight && i + 1 >= highlight.start && i + 1 <= highlight.end ? " hl" : ""}`}
            aria-current={highlight && i + 1 >= highlight.start && i + 1 <= highlight.end ? "true" : undefined}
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
