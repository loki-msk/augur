type Props = { noun: string; onAbout: () => void };

// Compact: four short statements and the closing line. Detail lives in "How it works".
export function TrustBoundary({ noun, onAbout }: Props) {
  return (
    <section className="trust" aria-labelledby="trust-title">
      <div className="trust-head">
        <h2 id="trust-title" className="eyebrow">
          The trust boundary
        </h2>
        <p className="trust-close">The model proposes. The solver proves.</p>
      </div>
      <ol className="trust-list">
        <li>
          <b>Model</b>
          <span>Reads your question and the program text, then writes one query.</span>
        </li>
        <li>
          <b>You</b>
          <span>Inspect and approve the query before anything runs.</span>
        </li>
        <li>
          <b>Engine</b>
          <span>Validates and executes it locally in your browser.</span>
        </li>
        <li>
          <b>Proof</b>
          <span>The engine&rsquo;s own execution record. No model writes it.</span>
        </li>
      </ol>
      <p className="hint">
        AUGUR verifies what follows from the facts and rules in {noun}. It does not check that they are
        true or legally valid.{" "}
        <button type="button" className="linkbtn" onClick={onAbout}>
          How it works
        </button>
      </p>
    </section>
  );
}
