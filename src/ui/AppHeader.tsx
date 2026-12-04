type Props = { onAbout: () => void };

export function AppHeader({ onAbout }: Props) {
  return (
    <header className="masthead">
      <div className="brand" aria-label="AUGUR">
        AUG<em>U</em>R
      </div>
      <div className="tagline">
        <p className="tagline-main">From natural-language questions to verifiable logical proofs.</p>
        <p className="tagline-sub">
          AI translates. Logic decides. You inspect the proof.{" "}
          <button type="button" className="linkbtn" onClick={onAbout}>
            How it works
          </button>
        </p>
        <p className="tagline-hook">
          1982: Japan bet its Fifth Generation project on Prolog. The idea was not wrong. The interface was.
        </p>
      </div>
    </header>
  );
}
