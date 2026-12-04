import { buildRequest, extractText, hostOf, modelsFor, validateBaseUrl } from "./providers.js";
import type { ProviderConfig, ProviderId } from "./providers.js";

export type TranslateResult =
  | { kind: "query"; text: string; source: ProviderId | "offline" }
  | { kind: "refusal"; message: string }
  | { kind: "error"; message: string };

export const REFUSAL_MESSAGE =
  "This program answers questions about Mary's estate: who inherits, whether a named person inherits, and why. It cannot answer questions outside the will.";

// The model writes one line. It never touches the solver, and its output is
// shown to the user before anything runs.

const BASE_PROMPT = [
  "You translate one question about a Prolog program into a single Prolog query.",
  "Reply with ONLY the query: goals separated by commas, no trailing period,",
  "no explanation, no markdown, no code fences, no '?- ' prefix.",
  "Use only predicates that appear in the program.",
  "Variables start with an uppercase letter; atoms start with a lowercase letter.",
].join(" ");

const NO_QUERY_RULE =
  "If the question cannot be answered with the program's predicates, reply with exactly NO_QUERY and nothing else. Never substitute a different question.";

// What differs between programs: extra guidance for the model, the refusal
// text, and the offline translations used when there is no key.
export type Profile = {
  hints: string[];
  refusal: string;
  prepared: (question: string) => string | null;
  // Topics the program cannot answer. A question that matches is refused offline
  // even if it names a person in the program, because answering a different
  // question than the one asked would be worse than saying no.
  outOfScope?: RegExp;
};

// The offline translation: a refusal for out-of-scope topics, otherwise the
// prepared query, otherwise null.
export function offlineQuery(profile: Profile, question: string): string | null {
  if (profile.outOfScope?.test(question)) return null;
  return profile.prepared(question);
}

const ESTATE_HINTS = [
  "If the question is about whether a named person inherits, use heir(name, Basis).",
  "If it asks who inherits, use heir(X, Basis).",
  "A person who is not in the program is still a valid question: use heir(name, Basis) and let the program answer.",
  "If the question is not about Mary's estate, reply with exactly NO_QUERY.",
];

// Keeps the demo alive with no key: the four questions on the page resolve to
// real queries. Anything else is declined (null).
export function preparedQuery(question: string): string | null {
  const q = question.toLowerCase();
  // Negation or a comparison between people cannot be expressed by these patterns.
  // Answering with the first name found would run a different question than the one asked.
  if (/\b(not|never|nobody|no one|instead|except|besides|without|neither|nor|rather)\b|n't/.test(q)) return null;
  const people = ["noah", "emma", "john", "robert"].filter(n => new RegExp(`\\b${n}\\b`).test(q));
  if (people.length > 1) return null;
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

export const ESTATE_OUT_OF_SCOPE =
  /\b(tax|taxes|taxed|pay|paid|owe|owes|how much|amount|worth|value|percent|percentage|cost|fee|fees|lawyer|probate|when|where|why did)\b|%|\$/i;

export const ESTATE_PROFILE: Profile = {
  outOfScope: ESTATE_OUT_OF_SCOPE,
  hints: ESTATE_HINTS,
  refusal: REFUSAL_MESSAGE,
  prepared: preparedQuery,
};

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

const REQUEST_TIMEOUT_MS = 20_000;
// A model that has a fallback behind it gets less time, so a model that does not
// answer costs a few seconds, not twenty.
const FALLBACK_TIMEOUT_MS = 8_000;
// The model that last answered, per provider and preferred model, for this page session.
// Later questions go straight to it instead of waiting on a model that did not respond.
const workingModel = new Map<string, string>();
export function resetModelMemory(): void {
  workingModel.clear();
}
const MAX_QUERY_CHARS = 500;
export const MAX_QUESTION_CHARS = 1000;

function statusMessage(status: number, host: string): string {
  if (status === 401 || status === 403) return `${host} rejected the key (status ${status})`;
  if (status === 404) return `${host} does not know that model or endpoint (status 404). Check the model name.`;
  if (status === 429) return `${host} is rate limiting this key (status 429)`;
  if (status >= 500) return `${host} is unavailable right now (status ${status})`;
  return `Translation failed with status ${status}`;
}

export async function translateToQuery(
  question: string,
  // A bare string is a Gemini key, kept for existing callers.
  auth: string | ProviderConfig | undefined,
  programText?: string,
  profile: Profile = ESTATE_PROFILE,
  // Lets the caller cancel a request that is no longer wanted.
  signal?: AbortSignal
): Promise<TranslateResult> {
  if (!question.trim()) {
    return { kind: "error", message: "Ask a question first" };
  }
  if (question.length > MAX_QUESTION_CHARS) {
    return { kind: "error", message: `A question is limited to ${MAX_QUESTION_CHARS} characters` };
  }
  const config: ProviderConfig | undefined =
    typeof auth === "string" ? { id: "gemini", apiKey: auth } : auth;
  const usable =
    config !== undefined &&
    (config.id === "custom"
      ? validateBaseUrl(config.baseUrl) === null
      : config.apiKey.trim() !== "");
  if (!config || !usable) {
    const text = offlineQuery(profile, question);
    return text === null
      ? { kind: "refusal", message: profile.refusal }
      : { kind: "query", text, source: "offline" };
  }

  const ordered = modelsFor(config, import.meta.env.VITE_GEMINI_MODEL as string | undefined);
  const memoryKey = `${config.id}|${ordered[0]}|${config.baseUrl ?? ""}`;
  const remembered = workingModel.get(memoryKey);
  const models = remembered && ordered.includes(remembered) ? [remembered, ...ordered.filter(m => m !== remembered)] : ordered;
  const prompt = [BASE_PROMPT, ...profile.hints, NO_QUERY_RULE].join(" ");
  const system = programText ? `${prompt}\n\nProgram:\n${programText}` : prompt;

  let lastStatus = 0;
  for (const model of models) {
    const { url, init } = buildRequest(config, model, system, question);

    let response: Response;
    const hasFallback = model !== models[models.length - 1];
    const timeoutMs = hasFallback ? FALLBACK_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      response = await fetch(url, {
        ...init,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      // The browser error text is not shown: it can be unhelpful, and nothing in it is needed.
      if (signal?.aborted) return { kind: "error", message: "Translation was cancelled" };
      // A model that does not answer in time is worth one retry on the fallback model.
      if (timeout.aborted && model !== models[models.length - 1]) {
        lastStatus = 504;
        continue;
      }
      return {
        kind: "error",
        message: timeout.aborted
          ? `${hostOf(config)} did not answer within ${timeoutMs / 1000} seconds`
          : `Network error: could not reach ${hostOf(config)}`,
      };
    }

    lastStatus = response.status;
    // A capacity or server error is worth retrying on another model. So is a 404
    // while a fallback model remains, because it means this model name is unknown.
    const retryable =
      response.status >= 500 || response.status === 429 || (response.status === 404 && model !== models[models.length - 1]);
    if (!response.ok && !retryable) {
      return { kind: "error", message: statusMessage(response.status, hostOf(config)) };
    }
    if (!response.ok) continue;

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      return { kind: "error", message: "Translation response was not valid JSON" };
    }

    let raw: string;
    try {
      raw = extractText(config.id, data);
    } catch {
      return { kind: "error", message: "Translation response had an unexpected shape" };
    }
    const text = clean(raw);
    if (text === "") {
      return { kind: "error", message: "Translation returned an empty query" };
    }
    if (text.length > MAX_QUERY_CHARS) {
      return { kind: "error", message: "Translation returned an unexpectedly long query" };
    }
    if (/\bno_query\b/i.test(text)) return { kind: "refusal", message: profile.refusal };
    workingModel.set(memoryKey, model);
    return { kind: "query", text, source: config.id };
  }

  return { kind: "error", message: statusMessage(lastStatus, hostOf(config)) };
}