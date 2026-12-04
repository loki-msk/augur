import { describe, it, expect, vi, afterEach } from "vitest";
import { translateToQuery } from "../src/translator/toQuery.js";
import { buildRequest, extractText, validateBaseUrl, hostOf } from "../src/translator/providers.js";

afterEach(() => vi.unstubAllGlobals());

function mockFetch(body: unknown) {
  const fn = vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("provider requests", () => {
  it("openai: bearer auth, system + user messages, fixed host", () => {
    const r = buildRequest({ id: "openai", apiKey: "k" }, "gpt-4o-mini", "SYS", "Q");
    expect(r.url).toBe("https://api.openai.com/v1/chat/completions");
    expect((r.init.headers as Record<string, string>).authorization).toBe("Bearer k");
    const body = JSON.parse(r.init.body as string);
    expect(body.messages).toEqual([
      { role: "system", content: "SYS" },
      { role: "user", content: "Q" },
    ]);
    expect(body.temperature).toBe(0);
  });

  it("openai reasoning models omit temperature", () => {
    const body = JSON.parse(buildRequest({ id: "openai", apiKey: "k" }, "gpt-5-mini", "S", "Q").init.body as string);
    expect(body.temperature).toBeUndefined();
    expect(body.max_completion_tokens).toBeGreaterThan(300);
  });

  it("anthropic: key header, browser-access header, system field", () => {
    const r = buildRequest({ id: "anthropic", apiKey: "k" }, "claude-haiku-4-5", "SYS", "Q");
    const h = r.init.headers as Record<string, string>;
    expect(r.url).toBe("https://api.anthropic.com/v1/messages");
    expect(h["x-api-key"]).toBe("k");
    expect(h["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(JSON.parse(r.init.body as string).system).toBe("SYS");
  });

  it("custom: uses the given base URL and sends no auth header without a key", () => {
    const r = buildRequest({ id: "custom", apiKey: "", baseUrl: "http://localhost:11434/v1/" }, "llama3", "S", "Q");
    expect(r.url).toBe("http://localhost:11434/v1/chat/completions");
    expect((r.init.headers as Record<string, string>).authorization).toBeUndefined();
  });
});

describe("provider responses", () => {
  it("reads each reply shape", () => {
    expect(extractText("openai", { choices: [{ message: { content: "heir(X, B)" } }] })).toBe("heir(X, B)");
    expect(extractText("anthropic", { content: [{ type: "text", text: "heir(X, B)" }] })).toBe("heir(X, B)");
    expect(extractText("gemini", { candidates: [{ content: { parts: [{ text: "heir(X, B)" }] } }] })).toBe("heir(X, B)");
    expect(extractText("openai", {})).toBe("");
  });
});

describe("endpoint safety", () => {
  it("requires https except for localhost", () => {
    expect(validateBaseUrl("https://openrouter.ai/api/v1")).toBeNull();
    expect(validateBaseUrl("http://localhost:11434/v1")).toBeNull();
    expect(validateBaseUrl("http://evil.example/v1")).not.toBeNull();
    expect(validateBaseUrl("not a url")).not.toBeNull();
  });

  it("reports the real host for the trust note", () => {
    expect(hostOf({ id: "openai" })).toBe("api.openai.com");
    expect(hostOf({ id: "custom", baseUrl: "https://openrouter.ai/api/v1" })).toBe("openrouter.ai");
  });
});

describe("translateToQuery with providers", () => {
  it("works end to end for anthropic and tags the source", async () => {
    mockFetch({ content: [{ type: "text", text: "heir(noah, Basis)" }] });
    const r = await translateToQuery("Does Noah inherit?", { id: "anthropic", apiKey: "k" });
    expect(r).toEqual({ kind: "query", text: "heir(noah, Basis)", source: "anthropic" });
  });

  it("falls back offline for a custom config with an invalid URL", async () => {
    const fn = mockFetch({});
    const r = await translateToQuery("Does Noah inherit?", { id: "custom", apiKey: "", baseUrl: "http://evil.example" });
    expect(r).toMatchObject({ kind: "query", source: "offline" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("never sends the key to a host other than the provider's", async () => {
    const fn = mockFetch({ choices: [{ message: { content: "heir(X, B)" } }] });
    await translateToQuery("Who inherits?", { id: "openai", apiKey: "sekret" });
    const calls = fn.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(new URL(calls[0][0]).host).toBe("api.openai.com");
  });
});
