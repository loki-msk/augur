export type TranslateResult =
  | { kind: "query"; text: string; source: "gemini" | "offline" }
  | { kind: "refusal"; message: string }
  | { kind: "error"; message: string };

export const REFUSAL_MESSAGE =
  "This program answers questions about Mary's estate: who inherits, whether a named person inherits, and why. It cannot answer questions outside the will.";

// The model writes one line. It never touches the solver, and its output is
// shown to the user before anything runs.
const DEFAULT_MODEL = "gemini-3.5-flash";
const FALLBACK_MODEL = "gemini-3.6-flash";

const SYSTEM_PROMPT = [
  "You translate one question about a Prolog program into a single Prolog query.",
  "Reply with ONLY the query: goals separated by commas, no trailing period,",
  "no explanation, no markdown, no code fences, no '?- ' prefix.",
  "Use only predicates that appear in the program.",
  "Variables start with an uppercase letter; atoms start with a lowercase letter.",
  "If the question is about whether a named person inherits, use heir(name, Basis).",
  "If it asks who inherits, use heir(X, Basis).",
  "A person who is not in the program is still a valid question: use heir(name, Basis) and let the program answer.",
  "If the question is not about Mary's estate, or cannot be answered with the program's predicates,",
  "reply with exactly NO_QUERY and nothing else. Never substitute a different question.",
].join(" ");

// Keeps the demo alive with no key: the four questions on the page resolve to
// real queries. Anything else is declined (null).
export function preparedQuery(question: string): string | null {
  const q = question.toLowerCase();
  if (/\bnoah\b/.test(q)) return "heir(noah, Basis)";
  if (/\bemma\b/.test(q)) return "heir(emma, Basis)";
  if (/\bjohn\b/.test(q)) return "heir(john, Basis)";
  if (/\brobert\b/.test(q)) return "heir(robert, Basis)";
  const named = /\bdoes\s+([a-z]+)\s+(?:inherit|receive|get)\b/.exec(q);
  if (named) return `heir(${named[1]}, Basis)`;
  if (/\bsusan\b/.test(q) || /\bline\b/.test(q)) return "child_of(X, susan), alive(X)";
  if (/\bwho\b.*\binherit/.test(q) || /\binherits?\b/.test(q) || /\bestate\b/.test(q)) {
    return "heir(X, Basis)";
  }
  if (/\bpredeceas/.test(q) || /\bthrough\b/.test(q) || /\bshare\b/.test(q)) {
    return "heir(X, share_of_predeceased_child)";
  }
  if (/\bdeceased\b/.test(q) || /\bdied\b/.test(q) || /\bdead\b/.test(q)) return "deceased(X)";
  return null;
}

function clean(raw: string): string {
  return raw
    .replace(/```[a-z]*/gi, "")
    .replace(/```/g, "")
    .replace(/^\s*\?-\s*/i, "")
    .split("\n")
    .map(line => line.trim())
    .filter(line => line !== "")
    .join(" ")
    .replace(/\.$/, "")
    .trim();
}

export async function translateToQuery(
  question: string,
  apiKey: string | undefined,
  programText?: string
): Promise<TranslateResult> {
  if (!question.trim()) {
    return { kind: "error", message: "Ask a question first" };
  }
  if (!apiKey) {
    const text = preparedQuery(question);
    return text === null
      ? { kind: "refusal", message: REFUSAL_MESSAGE }
      : { kind: "query", text, source: "offline" };
  }

  const preferred = (import.meta.env.VITE_GEMINI_MODEL as string | undefined) || DEFAULT_MODEL;
  const models = preferred === FALLBACK_MODEL ? [preferred] : [preferred, FALLBACK_MODEL];

  const system = programText ? `${SYSTEM_PROMPT}\n\nProgram:\n${programText}` : SYSTEM_PROMPT;

  let lastStatus = 0;
  for (const model of models) {
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=` +
      encodeURIComponent(apiKey);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: question }] }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 300,
            // Translation is not a reasoning task. Without this, the model
            // spends the whole token budget thinking and returns nothing.
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });
    } catch (err) {
      return {
        kind: "error",
        message: `Network error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    lastStatus = response.status;
    // Only a capacity or server error is worth retrying on another model.
    if (!response.ok && response.status < 500 && response.status !== 429) {
      return { kind: "error", message: `Translation failed with status ${response.status}` };
    }
    if (!response.ok) continue;

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      return { kind: "error", message: "Translation response was not valid JSON" };
    }

    const parts = (
      data as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }
    ).candidates?.[0]?.content?.parts;
    const raw = parts?.map(p => p.text ?? "").join("") ?? "";
    const text = clean(raw);

    if (text === "") {
      return { kind: "error", message: "Translation returned an empty query" };
    }
    if (/\bno_query\b/i.test(text)) return { kind: "refusal", message: REFUSAL_MESSAGE };
    return { kind: "query", text, source: "gemini" };
  }

  return { kind: "error", message: `Translation failed with status ${lastStatus}` };
}
