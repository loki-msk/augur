export type Token = {
  kind: "atom" | "variable" | "number" | "eof";
  text: string;
  line: number;
  col: number;
};

export type LexError = {
  message: string;
  line: number;
  col: number;
};

// Operator/punctuation atoms recognised by the lexer
const OPERATORS: string[] = [
  ":-", "=<", ">=", "=", "<", ">", ",", ".", "(", ")", "[", "]", "|"
];

export function lex(source: string): { tokens: Token[]; errors: LexError[] } {
  const tokens: Token[] = [];
  const errors: LexError[] = [];

  let pos = 0;
  let line = 1;
  let col = 1;

  function advance(): string {
    const ch = source[pos++];
    if (ch === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  }

  function peek(offset = 0): string {
    return source[pos + offset] ?? "";
  }

  while (pos < source.length) {
    // Skip whitespace
    if (/\s/.test(source[pos])) {
      advance();
      continue;
    }

    // Line comment
    if (source[pos] === "%") {
      while (pos < source.length && source[pos] !== "\n") advance();
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Single-quoted atom
    if (source[pos] === "'") {
      advance(); // consume opening quote
      let text = "";
      while (pos < source.length && source[pos] !== "'") {
        if (source[pos] === "\\" && pos + 1 < source.length) {
          advance(); // skip backslash
        }
        text += source[pos];
        advance();
      }
      if (pos < source.length) advance(); // consume closing quote
      else errors.push({ message: "Unterminated quoted atom", line: startLine, col: startCol });
      // Control and bidi characters can make the displayed query differ from what runs.
      if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(text)) {
        errors.push({ message: "Quoted atom contains a control or direction character", line: startLine, col: startCol });
      }
      tokens.push({ kind: "atom", text, line: startLine, col: startCol });
      continue;
    }

    // Two-character operators (must check before single-char)
    if (pos + 1 < source.length) {
      const two = source[pos] + source[pos + 1];
      if (OPERATORS.includes(two)) {
        advance(); advance();
        tokens.push({ kind: "atom", text: two, line: startLine, col: startCol });
        continue;
      }
    }

    // Single-character operators/punctuation
    const one = source[pos];
    if (OPERATORS.includes(one)) {
      advance();
      tokens.push({ kind: "atom", text: one, line: startLine, col: startCol });
      continue;
    }

    // Number: integer or decimal
    if (/[0-9]/.test(source[pos]) || (source[pos] === "-" && /[0-9]/.test(peek(1)))) {
      let text = "";
      if (source[pos] === "-") text += advance();
      while (pos < source.length && /[0-9]/.test(source[pos])) text += advance();
      if (source[pos] === "." && /[0-9]/.test(peek(1))) {
        text += advance(); // consume dot
        while (pos < source.length && /[0-9]/.test(source[pos])) text += advance();
      }
      tokens.push({ kind: "number", text, line: startLine, col: startCol });
      continue;
    }

    // Variable: uppercase-initial or _-initial identifier
    if (/[A-Z_]/.test(source[pos])) {
      let text = "";
      while (pos < source.length && /[A-Za-z0-9_]/.test(source[pos])) text += advance();
      tokens.push({ kind: "variable", text, line: startLine, col: startCol });
      continue;
    }

    // Atom: lowercase-initial identifier
    if (/[a-z]/.test(source[pos])) {
      let text = "";
      while (pos < source.length && /[A-Za-z0-9_]/.test(source[pos])) text += advance();
      tokens.push({ kind: "atom", text, line: startLine, col: startCol });
      continue;
    }

    // Unknown character - record error and skip
    const ch = advance();
    errors.push({
      message: `Unexpected character: ${JSON.stringify(ch)}`,
      line: startLine,
      col: startCol,
    });
  }

  tokens.push({ kind: "eof", text: "", line, col });
  return { tokens, errors };
}
