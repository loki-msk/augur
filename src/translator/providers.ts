// One small adapter per model provider. Each builds a request and reads the
// text out of the reply. Everything after that (cleaning, refusal, the
// allowlist check, user approval) is shared and provider-independent.

export type ProviderId = "gemini" | "openai" | "anthropic" | "custom";

export type ProviderConfig = {
  id: ProviderId;
  apiKey: string;
  // Optional override of the default model.
  model?: string;
  // Custom only: an OpenAI-compatible base URL, such as https://openrouter.ai/api/v1
  baseUrl?: string;
};

export type ProviderInfo = {
  id: ProviderId;
  label: string;
  host: string;
  defaultModel: string;
  keyUrl: string;
  keyRequired: boolean;
};

export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash";
export const GEMINI_FALLBACK_MODEL = "gemini-3.6-flash";

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    host: "generativelanguage.googleapis.com",
    defaultModel: GEMINI_DEFAULT_MODEL,
    keyUrl: "https://aistudio.google.com/apikey",
    keyRequired: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    host: "api.openai.com",
    defaultModel: "gpt-4o-mini",
    keyUrl: "https://platform.openai.com/api-keys",
    keyRequired: true,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    host: "api.anthropic.com",
    defaultModel: "claude-haiku-4-5",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyRequired: true,
  },
  {
    id: "custom",
    label: "Other (OpenAI-compatible)",
    host: "your endpoint",
    defaultModel: "",
    keyUrl: "",
    keyRequired: false,
  },
];

export function providerInfo(id: ProviderId): ProviderInfo {
  return PROVIDERS.find(p => p.id === id) ?? PROVIDERS[0];
}

// The host a request will actually go to, for the on-screen trust note.
export function hostOf(config: Pick<ProviderConfig, "id" | "baseUrl">): string {
  if (config.id !== "custom") return providerInfo(config.id).host;
  try {
    return new URL(config.baseUrl ?? "").host || "your endpoint";
  } catch {
    return "your endpoint";
  }
}

// Plain http is allowed only for a local model server. Anything else must be https.
export function validateBaseUrl(raw: string | undefined): string | null {
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    return "Enter a full URL, such as https://openrouter.ai/api/v1";
  }
  const local =
    url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.username !== "" || url.password !== "") {
    return "Do not put credentials in the URL. Use the key field.";
  }
  if (url.search !== "" || url.hash !== "") {
    return "The endpoint must not contain a query string or fragment.";
  }
  if (url.protocol === "https:" || (url.protocol === "http:" && local)) return null;
  return "The endpoint must use https (http is allowed only for localhost).";
}

export type BuiltRequest = { url: string; init: RequestInit };

const MAX_TOKENS = 300;

export function buildRequest(
  config: ProviderConfig,
  model: string,
  system: string,
  question: string
): BuiltRequest {
  const json = { "content-type": "application/json" };

  if (config.id === "gemini") {
    return {
      // The key goes in a header, not the URL, so it does not end up in browser
      // history, extensions, proxy logs or a copied address.
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      init: {
        method: "POST",
        headers: { ...json, "x-goog-api-key": config.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: question }] }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: MAX_TOKENS,
            // Translation is not a reasoning task. Without this, the model
            // spends the whole token budget thinking and returns nothing.
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      },
    };
  }

  if (config.id === "anthropic") {
    return {
      url: "https://api.anthropic.com/v1/messages",
      init: {
        method: "POST",
        headers: {
          ...json,
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          // Required by Anthropic for calls made straight from a browser.
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          max_tokens: MAX_TOKENS,
          temperature: 0,
          system,
          messages: [{ role: "user", content: question }],
        }),
      },
    };
  }

  // OpenAI and any OpenAI-compatible server.
  const base =
    config.id === "openai"
      ? "https://api.openai.com/v1"
      : (config.baseUrl ?? "").replace(/\/+$/, "");
  // Reasoning models reject temperature and max_tokens.
  const reasoning = config.id === "openai" && /^(o\d|gpt-5)/.test(model);
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: question },
    ],
  };
  if (reasoning) {
    body.max_completion_tokens = 2000;
  } else {
    body.temperature = 0;
    body.max_tokens = MAX_TOKENS;
  }
  return {
    url: `${base}/chat/completions`,
    init: {
      method: "POST",
      headers: config.apiKey ? { ...json, authorization: `Bearer ${config.apiKey}` } : json,
      body: JSON.stringify(body),
    },
  };
}

export function extractText(id: ProviderId, data: unknown): string {
  if (id === "gemini") {
    const parts = (
      data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
    ).candidates?.[0]?.content?.parts;
    return parts?.map(p => p.text ?? "").join("") ?? "";
  }
  if (id === "anthropic") {
    const content = (data as { content?: Array<{ type?: string; text?: string }> }).content;
    return content?.map(c => (c.type === "text" ? (c.text ?? "") : "")).join("") ?? "";
  }
  const message = (data as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]
    ?.message?.content;
  return typeof message === "string" ? message : "";
}

// Models to try in order. Only Gemini has a built-in fallback, kept from the
// original translator.
export function modelsFor(config: ProviderConfig, envModel?: string): string[] {
  const info = providerInfo(config.id);
  const preferred = config.model?.trim() || (config.id === "gemini" ? envModel : "") || info.defaultModel;
  if (config.id === "gemini" && preferred !== GEMINI_FALLBACK_MODEL) return [preferred, GEMINI_FALLBACK_MODEL];
  return [preferred];
}
