import type { Solution, Term } from "../engine/terms.js";
import { displayTerm } from "../engine/terms.js";

// Plain-language wording for a result. Everything is read from the solver's output:
// `solution.proved` is the query with that solution's bindings applied. Predicates
// without a template fall back to the proved goal itself, so nothing is invented.

export type SolutionLabel = {
  // Short name for a selector chip, for example "John".
  title: string;
  // The basis, for example "Surviving child".
  detail: string;
};

export type Decision = {
  heading: string;
  explanation: string;
};

function titleCase(value: string): string {
  const spaced = value.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function atomArgs(goal: Term | undefined): string[] | null {
  if (!goal || goal.kind !== "compound") return null;
  return goal.args.map(displayTerm);
}

function predicateName(goal: Term | undefined): string | null {
  if (!goal) return null;
  return goal.kind === "compound" || goal.kind === "atom" ? goal.name : null;
}

function isVariable(goal: Term | undefined, position: number): boolean {
  return goal?.kind === "compound" && goal.args[position]?.kind === "var";
}

export function solutionLabel(solution: Solution): SolutionLabel {
  const goal = solution.proved[0];
  const args = atomArgs(goal);
  const name = predicateName(goal);
  if (name === "heir" && args && args.length === 2) {
    return { title: titleCase(args[0]), detail: titleCase(args[1]) };
  }
  if (name === "eligible" && args && args.length === 2) {
    return { title: titleCase(args[0]), detail: titleCase(args[1]) };
  }
  const entries = Object.entries(solution.bindings);
  if (entries.length > 0) {
    return { title: entries[0][1], detail: entries.map(([k, v]) => `${k} = ${v}`).join(", ") };
  }
  return { title: "Holds", detail: goal ? displayTerm(goal) : "" };
}

export function successDecision(solution: Solution): Decision {
  const goal = solution.proved[0];
  const args = atomArgs(goal);
  const name = predicateName(goal);
  if (name === "heir" && args && args.length === 2) {
    const who = titleCase(args[0]);
    const basis = args[1];
    const reason =
      basis === "surviving_child"
        ? `${who} is a surviving child of Mary under the supplied will.`
        : basis === "share_of_predeceased_child"
          ? `${who} inherits the share of a child who died before Mary, under the supplied will.`
          : `${who} inherits on the ground "${basis.replace(/_/g, " ")}", under the supplied will.`;
    return { heading: `${who} inherits Mary's estate.`, explanation: reason };
  }
  if (name === "eligible" && args && args.length === 2) {
    const who = titleCase(args[0]);
    return {
      heading: `${who} is eligible for the benefit.`,
      explanation: `${who} is eligible under the ${args[1].replace(/_/g, " ")}, as defined by the supplied rule.`,
    };
  }
  const shown = solution.proved.map(displayTerm).join(", ");
  return {
    heading: "The query holds.",
    explanation: `The engine derived ${shown} from the supplied facts and rules.`,
  };
}

export function failureDecision(goals: Term[]): Decision {
  const goal = goals[0];
  const args = atomArgs(goal);
  const name = predicateName(goal);
  if (goals.length === 1 && name === "heir" && args && !isVariable(goal, 0)) {
    const who = titleCase(args[0]);
    return {
      heading: `${who} is not an heir under these rules.`,
      explanation: `The supplied rules do not establish that ${who} inherits Mary's estate.`,
    };
  }
  if (goals.length === 1 && name === "eligible" && args && !isVariable(goal, 0)) {
    const who = titleCase(args[0]);
    return {
      heading: `${who} is not eligible under these rules.`,
      explanation: `The supplied rules do not establish that ${who} is eligible for the benefit.`,
    };
  }
  const query = goals.map(displayTerm).join(", ");
  return {
    heading: "No solution found.",
    explanation: `The supplied rules do not establish ${query}.`,
  };
}

export function incompleteDecision(): Decision {
  return {
    heading: "The engine stopped before it reached a result.",
    explanation:
      "The configured execution limit was reached before the engine could establish a result. This is not a \"no\".",
  };
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

// "Proof 2 of 3 · Robert — Surviving child". Read from the solver's bindings only.
export function proofCaption(labels: SolutionLabel[], index: number): string {
  const l = labels[index];
  if (!l) return "";
  return `Proof ${index + 1} of ${labels.length} \u00b7 ${l.title}${l.detail ? ` \u2014 ${l.detail}` : ""}`;
}

// The hero headline when a query has several solutions: it names all of them, so
// the reader never mistakes the first solution for the only one.
export function aggregateDecision(solutions: Solution[], truncated = false): Decision {
  const proofs = solutions.length;
  const labels = solutions.map(solutionLabel);
  const names = [...new Set(labels.map(l => l.title))];
  const goal = solutions[0]?.proved[0];
  const name = predicateName(goal);
  const atLeast = truncated ? "At least " : "";
  const noun =
    name === "heir"
      ? names.length === 1 ? "heir" : "heirs"
      : name === "eligible"
        ? names.length === 1 ? "eligible person" : "eligible people"
        : names.length === 1 ? "solution" : "solutions";
  const heading = `${atLeast}${names.length} ${noun} established: ${joinNames(names)}.`;
  return {
    heading,
    explanation: `${proofs} separate proofs were derived from the supplied rules. Select one to inspect it.`,
  };
}