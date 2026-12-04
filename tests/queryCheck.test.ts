import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { makeAtom, makeCompound, makeNum, makeVar } from "../src/engine/terms.js";
import { checkQuery } from "../src/ui/queryCheck.js";

const source = readFileSync(
  fileURLToPath(new URL("../fixtures/estate.pl", import.meta.url)),
  "utf8"
);
const clauses = parse(lex(source).tokens).clauses;

describe("checkQuery", () => {
  it("accepts a valid heir query", () => {
    const goal = makeCompound("heir", [makeVar("X", 0), makeVar("Basis", 1)]);
    expect(checkQuery([goal], clauses)).toEqual({ ok: true });
  });

  it("rejects a predicate the program does not define", () => {
    const goal = makeCompound("owns", [makeVar("X", 0), makeAtom("house")]);
    expect(checkQuery([goal], clauses)).toEqual({
      ok: false,
      message:
        "The query calls owns/2. This program defines parent/2, alive/1, deceased/1, child_of/2 and heir/2.",
    });
  });

  it("rejects a wrong arity", () => {
    const goal = makeCompound("heir", [makeVar("X", 0), makeVar("B", 1), makeVar("C", 2)]);
    expect(checkQuery([goal], clauses)).toEqual({
      ok: false,
      message: "The query calls heir/3. This program defines heir/2.",
    });
  });

  it("rejects a variable goal", () => {
    expect(checkQuery([makeVar("X", 0)], clauses)).toEqual({
      ok: false,
      message: "A goal must be a predicate call, but X is a variable.",
    });
  });

  it("rejects a number goal", () => {
    expect(checkQuery([makeNum(42)], clauses)).toEqual({
      ok: false,
      message: "A goal must be a predicate call, but 42 is a number.",
    });
  });

  it("allows a built-in", () => {
    const goal = makeCompound("=", [makeVar("X", 0), makeAtom("john")]);
    expect(checkQuery([goal], clauses)).toEqual({ ok: true });
  });

  it("reports only the first offending goal", () => {
    const bad1 = makeCompound("owns", [makeVar("X", 0), makeAtom("house")]);
    const bad2 = makeCompound("heir", [makeVar("X", 0)]);
    const result = checkQuery([bad1, bad2], clauses);
    expect(result.ok === false && result.message.startsWith("The query calls owns/2")).toBe(true);
  });
});