import { displayTerm } from "../engine/terms.js";
import type { Clause, Term } from "../engine/terms.js";

// "heir/2" or "child_of/2, alive/1": the predicates a query calls, in order, without repeats.
export function indicatorsOf(goals: Term[]): string {
  const seen: string[] = [];
  for (const g of goals) {
    if (g.kind !== "atom" && g.kind !== "compound") continue;
    const key = indicator(g.name, g.kind === "compound" ? g.args.length : 0);
    if (!seen.includes(key)) seen.push(key);
  }
  return seen.join(", ");
}

export type QueryCheck = { ok: true } | { ok: false; message: string };

const BUILTINS = new Set(["=/2", "</2", ">/2", "=</2", ">=/2"]);

function indicator(name: string, arity: number): string {
  return `${name}/${arity}`;
}

// Checks that every goal calls something the program defines, before the
// solver runs. Reports the first offending goal only.
export function checkQuery(goals: Term[], clauses: Clause[]): QueryCheck {
  const defined: Array<{ name: string; arity: number }> = [];
  const seen = new Set<string>();
  for (const c of clauses) {
    const h = c.head;
    if (h.kind !== "atom" && h.kind !== "compound") continue;
    const arity = h.kind === "compound" ? h.args.length : 0;
    const key = indicator(h.name, arity);
    if (!seen.has(key)) {
      seen.add(key);
      defined.push({ name: h.name, arity });
    }
  }
  for (const goal of goals) {
    if (goal.kind === "var") {
      return {
        ok: false,
        message: `A goal must be a predicate call, but ${displayTerm(goal)} is a variable.`,
      };
    }
    if (goal.kind === "num") {
      return {
        ok: false,
        message: `A goal must be a predicate call, but ${displayTerm(goal)} is a number.`,
      };
    }
    const arity = goal.kind === "compound" ? goal.args.length : 0;
    const key = indicator(goal.name, arity);
    if (BUILTINS.has(key) || seen.has(key)) continue;
    const other = defined.find(d => d.name === goal.name);
    if (other) {
      return {
        ok: false,
        message: `The query calls ${key}. This program defines ${indicator(other.name, other.arity)}.`,
      };
    }
    const names = defined.map(d => indicator(d.name, d.arity));
    const list =
      names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join("");
    return { ok: false, message: `The query calls ${key}. This program defines ${list}.` };
  }
  return { ok: true };
}