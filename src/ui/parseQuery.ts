import { lex } from "../engine/lexer.js";
import { parse } from "../engine/parser.js";
import type { Term } from "../engine/terms.js";

const QUERY_PREFIX = "q :- ";

// Parses query text by wrapping it as the body of a rule, so the engine parser is reused.
export function parseQuery(text: string): { goals: Term[] } | { error: string } {
  const body = text.trim().replace(/\.$/, "").trim();
  if (body === "") return { error: "Enter a query first." };

  const { tokens, errors: lexErrors } = lex(QUERY_PREFIX + body + ".");
  const { clauses, errors: parseErrors } = parse(tokens);
  const errors = [...lexErrors, ...parseErrors];
  if (errors.length > 0 || clauses.length !== 1) {
    const e = errors[0];
    // Columns are shifted by the wrapper prefix on line 1.
    return {
      error: e
        ? `${e.message} (column ${Math.max(1, e.col - QUERY_PREFIX.length)})`
        : "Could not parse the query.",
    };
  }
  return { goals: clauses[0].body };
}

