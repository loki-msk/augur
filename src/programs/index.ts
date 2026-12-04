import estateSource from "../../fixtures/estate.pl?raw";
import benefitsSource from "../../fixtures/benefits.pl?raw";
import { ESTATE_PROFILE } from "../translator/toQuery.js";
import type { Profile } from "../translator/toQuery.js";
import type { WhatIf } from "./edit.js";

// Act 1 shows a proof, act 2 a failure trace, act 3 a scope refusal.
export type TourStep = { question: string; label: string; refused?: boolean };
const answerable = (tour: TourStep[]): string[] => tour.filter(t => t.refused !== true).map(t => t.question);

const ESTATE_TOUR: TourStep[] = [
  { question: "Who inherits Mary's estate?", label: "Multi-proof" },
  { question: "Does Noah inherit?", label: "Failure trace" },
  { question: "How much tax does Noah need to pay?", label: "Scope refusal", refused: true },
];
const BENEFITS_TOUR: TourStep[] = [
  { question: "Is Cleo eligible?", label: "Proven" },
  { question: "Is Dev eligible?", label: "Failure trace" },
  { question: "What is the interest rate on Dev's loan?", label: "Scope refusal", refused: true },
];

export type ProgramDef = {
  id: "estate" | "benefits";
  label: string;
  // One line for the program selector.
  description: string;
  source: string;
  heading: string;
  // What the source is called in the UI: "the will", "the rule".
  noun: string;
  defaultQuestion: string;
  // The three-act guided tour shown as chips: each question with what it demonstrates.
  tour: TourStep[];
  // The tour questions the program can answer (the refusal act is not one of them).
  examples: string[];
  profile: Profile;
  // Source file shown in provenance, relative to the repository root.
  file: string;
  // What the program can answer, for the "supported by this program" panel.
  supports: string[];
  predicates: Array<{ signature: string; meaning: string }>;
  // Questions people may ask that this program cannot answer.
  outside: string[];
  // One-click edits for live demos. Each applies to the original source.
  whatIfs: WhatIf[];
};

const BENEFITS_REFUSAL =
  "This program answers questions about housing-benefit eligibility: who is eligible, whether a named household is eligible, and why. It cannot answer questions outside the rule.";

const HOUSEHOLDS = ["ana", "ben", "cleo", "dev"];
const BENEFITS_OUT_OF_SCOPE =
  /\b(tax|taxes|pay|paid|how much|amount|apply|application|deadline|when|where|address|phone|appeal|interest|rate|rates|loan|loans|mortgage|rent)\b|%|\$/i;

function benefitsPrepared(question: string): string | null {
  const q = question.toLowerCase();
  for (const name of HOUSEHOLDS) {
    if (new RegExp(`\\b${name}\\b`).test(q)) return `eligible(${name}, Why)`;
  }
  if (/\bdisab/.test(q)) return "has_disability(H)";
  if (/\bhousehold/.test(q) && /\bincome\b/.test(q)) return "household(H, Size, Income)";
  if (/\beligib|\bqualif|\bbenefit/.test(q)) return "eligible(H, Why)";
  return null;
}

export const PROGRAMS: ProgramDef[] = [
  {
    id: "estate",
    label: "Estate",
    description: "Who inherits from Mary's will.",
    source: estateSource,
    heading: "Ask about Mary's estate.",
    noun: "the will",
    defaultQuestion:
      "Mary has died. Her will leaves the estate to her surviving children, and if a child died before her, that child's share passes to their children. Who inherits?",
    tour: ESTATE_TOUR,
    examples: answerable(ESTATE_TOUR),
    profile: ESTATE_PROFILE,
    file: "fixtures/estate.pl",
    supports: [
      "Who inherits Mary's estate, and on what basis",
      "Whether a named person inherits",
      "Who is alive, who is deceased, and who is whose parent",
    ],
    predicates: [
      { signature: "heir(Person, Basis)", meaning: "Person inherits, as a surviving child or through a predeceased child" },
      { signature: "parent(Parent, Child)", meaning: "a family relationship" },
      { signature: "child_of(Child, Parent)", meaning: "the inverse of parent/2" },
      { signature: "alive(Person) / deceased(Person)", meaning: "who is alive or dead" },
    ],
    outside: ["Tax, amounts or shares", "Dates, courts or procedure", "Anyone not in the will"],
    whatIfs: [
      {
        id: "susan-alive",
        label: "What if Susan is alive?",
        effect: "Changes line 18 from deceased(susan). to alive(susan). Susan inherits directly and Emma's predeceased-child share disappears.",
        from: "deceased(susan).",
        to: "alive(susan).",
      },
    ],
  },
  {
    id: "benefits",
    label: "Benefits",
    description: "Who qualifies for housing benefit.",
    source: benefitsSource,
    heading: "Ask about housing-benefit eligibility.",
    noun: "the rule",
    defaultQuestion:
      "A household qualifies if its income is under the limit for its size, or under a higher limit if someone in it has a disability. Who is eligible?",
    tour: BENEFITS_TOUR,
    examples: answerable(BENEFITS_TOUR),
    profile: {
      hints: [
        "If the question asks who is eligible, use eligible(H, Why).",
        "If it names a household (ana, ben, cleo, dev), use eligible(name, Why).",
        "If it asks who has a disability, use has_disability(H).",
        "If the question is not about housing-benefit eligibility, reply with exactly NO_QUERY.",
      ],
      refusal: BENEFITS_REFUSAL,
      prepared: benefitsPrepared,
      outOfScope: BENEFITS_OUT_OF_SCOPE,
    },
    file: "fixtures/benefits.pl",
    supports: [
      "Who is eligible, and under which limit",
      "Whether a named household (ana, ben, cleo, dev) is eligible",
      "Why a household is not eligible",
      "Which households include a person with a disability",
    ],
    predicates: [
      { signature: "eligible(Household, Basis)", meaning: "eligible under the standard or the disability limit" },
      { signature: "household(Name, Size, Income)", meaning: "the household record" },
      { signature: "has_disability(Name)", meaning: "the household includes a person with a disability" },
      { signature: "income_limit(Size, Limit) / disability_limit(Size, Limit)", meaning: "the limits by household size" },
    ],
    outside: ["Benefit amounts or tax", "Applying, deadlines or appeals", "Households not in the record"],
    whatIfs: [
      {
        id: "dev-income-4000",
        label: "What if Dev's income is 4000?",
        effect: "Changes household(dev, 4, 5200). to household(dev, 4, 4000). Dev is then under the 4200 limit and becomes eligible.",
        from: "household(dev, 4, 5200).",
        to: "household(dev, 4, 4000).",
      },
    ],
  },
];
