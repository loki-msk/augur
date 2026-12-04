import { Dialog } from "./Dialog.js";

type Props = { open: boolean; onClose: () => void };

export function About({ open, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title="How AUGUR works" eyebrow="About" variant="modal">
      <div className="about">
        <p className="lede first">
          AI understands the question. Logic establishes the answer. You inspect the proof.
        </p>

        <h3>Why Prolog</h3>
        <p>
          In 1982 Japan launched the Fifth Generation project, a ten-year national bet that logic
          programming would become the foundation of computing. Prolog was its language. The project
          wound down in 1992. The idea was not wrong. The interface was: to ask Prolog anything, you
          had to already know Prolog.
        </p>

        <h3>What changed</h3>
        <p>
          A language model can now turn a question into a query. AUGUR keeps the part a model cannot
          give you, a deterministic proof you can inspect line by line. The model proposes. The solver
          proves.
        </p>

        <h3>Why the model only translates</h3>
        <p>
          The model reads your question and the program text and writes one line. It never sees the
          answer and cannot run anything. You read that line, edit it if it is wrong, and approve it.
          Before it runs, the engine checks the syntax and that every predicate exists in the program.
        </p>

        <h3>Unification</h3>
        <p>
          To use a clause, the engine matches the goal against the clause head. Matching binds
          variables to values. A goal such as <code>parent(mary, X)</code> unifies with the fact{" "}
          <code>parent(mary, john)</code> by binding <code>X = john</code>. An occurs check stops a
          variable from being bound to a term that contains itself.
        </p>

        <h3>SLD resolution</h3>
        <p>
          The engine takes the first goal, tries clauses in source order, and replaces the goal with
          the clause body. It works depth first. When a branch fails it backtracks to the last choice
          and tries the next clause. Each solution is a path of successful steps from the query down
          to facts.
        </p>

        <h3>Deterministic execution</h3>
        <p>
          The same program and query always produce the same solutions in the same order, with the same
          trace. The solver stops at a step limit, and the result then says it is incomplete rather
          than reporting a failure.
        </p>

        <h3>How the proof is built</h3>
        <p>
          Every step the solver takes is recorded with its goal, the clause it tried, and the step it
          came from. The proof tree is those records, linked by parent. Clause attempts that did not
          match stay in the tree as failed leaves. Line numbers come from the program source.
        </p>
      </div>
    </Dialog>
  );
}
