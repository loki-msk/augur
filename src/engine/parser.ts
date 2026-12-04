import type { Token } from "./lexer.js";
import type { Term, Clause } from "./terms.js";

export type ParseResult = {
  clauses: Clause[];
  errors: Array<{ message: string; line: number; col: number }>;
};

export function parse(tokens: Token[]): ParseResult {
  const clauses: Clause[] = [];
  const errors: Array<{ message: string; line: number; col: number }> = [];

  let pos = 0;

  function peek(): Token {
    return tokens[pos] ?? tokens[tokens.length - 1];
  }

  function advance(): Token {
    return tokens[pos++];
  }

  function consume(text: string): boolean {
    if (peek().text === text) {
      advance();
      return true;
    }
    return false;
  }

  const INFIX_OPS = ["=", "<", ">", "=<", ">="];

  // Rebuild clause text from tokens (parse() receives tokens, not the raw source).
  function tokensText(from: number, to: number): string {
    let out = "";
    for (let i = from; i < to; i++) {
      const t = tokens[i].text;
      if (out === "") out = t;
      else if (t === "," || t === "." || t === ")" || out.endsWith("(")) out += t;
      else if (t === "(" && tokens[i - 1].kind === "atom" && !INFIX_OPS.includes(tokens[i - 1].text) && tokens[i - 1].text !== ":-" && tokens[i - 1].text !== ",") out += t;
      else out += " " + t;
    }
    return out;
  }

  function parseClause(): Clause | null {
    // Each clause gets a fresh variable-id counter
    const varMap = new Map<string, number>();
    let nextVarId = 0;

    function getVarId(name: string): number {
      if (!varMap.has(name)) {
        varMap.set(name, nextVarId++);
      }
      return varMap.get(name)!;
    }

    function parseTerm(): Term | null {
      const left = parsePrimary();
      if (left === null) return null;
      const opTok = peek();
      if (opTok.kind === "atom" && INFIX_OPS.includes(opTok.text)) {
        advance();
        const right = parsePrimary();
        if (right === null) return null;
        return { kind: "compound", name: opTok.text, args: [left, right] };
      }
      return left;
    }

    function parsePrimary(): Term | null {
      const tok = peek();

      if (tok.kind === "atom") {
        const atomToken = advance();
        const name = atomToken.text;

        // Check for compound term
        if (peek().text === "(") {
          advance(); // consume "("
          const args: Term[] = [];

          if (peek().text !== ")") {
            while (true) {
              const arg = parseTerm();
              if (arg === null) return null;
              args.push(arg);

              if (consume(",")) continue;
              break;
            }
          }

          if (!consume(")")) {
            errors.push({
              message: `Expected ")" after compound arguments`,
              line: peek().line,
              col: peek().col,
            });
            return null;
          }

          return { kind: "compound", name, args };
        }

        return { kind: "atom", name };
      }

      if (tok.kind === "variable") {
        const varToken = advance();
        return { kind: "var", name: varToken.text, id: getVarId(varToken.text) };
      }

      if (tok.kind === "number") {
        const numToken = advance();
        return { kind: "num", value: parseFloat(numToken.text) };
      }

      errors.push({
        message: `Expected term, got ${tok.kind} "${tok.text}"`,
        line: tok.line,
        col: tok.col,
      });
      return null;
    }

    const startPos = pos;
    const startToken = peek();
    const head = parseTerm();
    if (head === null) return null;
    const sourceLine = startToken.line;

    // Check for rule
    if (consume(":-")) {
      const body: Term[] = [];

      while (true) {
        const goal = parseTerm();
        if (goal === null) return null;
        body.push(goal);

        if (consume(",")) continue;
        break;
      }

      if (!consume(".")) {
        errors.push({
          message: `Expected "." at end of clause`,
          line: peek().line,
          col: peek().col,
        });
        return null;
      }

      return { head, body, source: { text: tokensText(startPos, pos), line: sourceLine, endLine: tokens[pos - 1].line } };
    }

    // Fact
    if (!consume(".")) {
      errors.push({
        message: `Expected "." or ":-" after head`,
        line: peek().line,
        col: peek().col,
      });
      return null;
    }

    return { head, body: [], source: { text: tokensText(startPos, pos), line: sourceLine, endLine: tokens[pos - 1].line } };
  }

  while (peek().kind !== "eof") {
    const clause = parseClause();
    if (clause !== null) {
      clauses.push(clause);
    } else {
      // Skip to next dot to recover
      while (peek().kind !== "eof" && peek().text !== ".") {
        advance();
      }
      if (peek().text === ".") advance();
    }
  }

  return { clauses, errors };
}

