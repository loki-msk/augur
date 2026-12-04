import { lex } from "../engine/lexer.js";
import { parse } from "../engine/parser.js";
import type { Clause } from "../engine/terms.js";

// Editing a program never bypasses the engine: every edit is lexed and parsed by
// the same code that reads the fixtures, and nothing runs until it is valid.
export const MAX_PROGRAM_CHARS = 20_000;

export type ProgramError = { line: number; col: number; message: string };
export type ProgramCheck = { ok: true; clauses: Clause[] } | { ok: false; errors: ProgramError[] };

export function validateProgram(source: string): ProgramCheck {
  if (source.length > MAX_PROGRAM_CHARS) {
    return {
      ok: false,
      errors: [{ line: 1, col: 1, message: `A program is limited to ${MAX_PROGRAM_CHARS} characters.` }],
    };
  }
  const lexed = lex(source);
  const parsed = parse(lexed.tokens);
  const errors: ProgramError[] = [...lexed.errors, ...parsed.errors]
    .map(e => ({ line: e.line, col: e.col, message: e.message }))
    .sort((a, b) => a.line - b.line || a.col - b.col);
  if (errors.length > 0) return { ok: false, errors };
  if (parsed.clauses.length === 0) {
    return { ok: false, errors: [{ line: 1, col: 1, message: "The program has no clauses." }] };
  }
  return { ok: true, clauses: parsed.clauses };
}

export function describeError(e: ProgramError): string {
  return `Line ${e.line}, column ${e.col}: ${e.message}`;
}

// Normalise line endings so a browser textarea (which may use CRLF) compares equal to a fixture.
export function normalizeSource(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

export function isModified(original: string, current: string): boolean {
  return normalizeSource(original).trimEnd() !== normalizeSource(current).trimEnd();
}

export type LineChange = { line: number; before: string | null; after: string | null };

// Lines that differ, compared position by position. What-if edits are small and
// usually keep line numbers, which is what the proof's line references rely on.
export function lineDiff(original: string, current: string): LineChange[] {
  const a = normalizeSource(original).trimEnd().split("\n");
  const b = normalizeSource(current).trimEnd().split("\n");
  const out: LineChange[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push({ line: i + 1, before: a[i] ?? null, after: b[i] ?? null });
  }
  return out;
}

// Whether a what-if is about something the query mentions, by shared names only
// (for example "dev" in both). This never runs the solver.
export function mentions(w: { from: string }, query: string): boolean {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z][a-z0-9_]*/g) ?? []);
  const q = words(query);
  const head = /^[a-z][a-z0-9_]*/.exec(w.from.toLowerCase())?.[0];
  for (const word of words(w.from)) if (word !== head && q.has(word)) return true;
  return false;
}

// A one-click edit of the original program. `from` must appear in the original.
export type WhatIf = {
  id: string;
  label: string;
  // What the edit does, in one line.
  effect: string;
  from: string;
  to: string;
};

export function applyWhatIf(original: string, w: WhatIf): string | null {
  const src = normalizeSource(original);
  return src.includes(w.from) ? src.replace(w.from, w.to) : null;
}
