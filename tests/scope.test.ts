import { afterEach, describe, expect, it, vi } from "vitest";
import { PROGRAMS } from "../src/programs/index.js";
import { translateToQuery } from "../src/translator/toQuery.js";
import { buildRequest, validateBaseUrl } from "../src/translator/providers.js";

afterEach(() => vi.unstubAllGlobals());

const estate = PROGRAMS.find(p => p.id === "estate")!;
const benefits = PROGRAMS.find(p => p.id === "benefits")!;

describe("unsupported questions are refused, not answered as something else", () => {
  it.each([
    "How much tax does Noah need to pay?",
    "What percentage does Emma get?",
    "When does John receive the estate?",
    "How much is the estate worth?",
  ])("estate refuses offline: %s", async q => {
    const r = await translateToQuery(q, undefined, estate.source, estate.profile);
    expect(r.kind).toBe("refusal");
  });

  it.each([
    "How much tax does Dev pay?",
    "How much benefit does Cleo get?",
    "When is the deadline to apply?",
  ])("benefits refuses offline: %s", async q => {
    const r = await translateToQuery(q, undefined, benefits.source, benefits.profile);
    expect(r.kind).toBe("refusal");
  });

  it("a valid question with no solution is still translated", async () => {
    const r = await translateToQuery("Does Noah inherit?", undefined, estate.source, estate.profile);
    expect(r).toEqual({ kind: "query", text: "heir(noah, Basis)", source: "offline" });
  });

  it("every example question of every program stays supported", async () => {
    for (const def of PROGRAMS) {
      for (const q of [...def.examples, def.defaultQuestion]) {
        const r = await translateToQuery(q, undefined, def.source, def.profile);
        expect(r.kind, `${def.id}: ${q}`).toBe("query");
      }
    }
  });

  it("each program describes what it supports and what it does not", () => {
    for (const def of PROGRAMS) {
      expect(def.supports.length).toBeGreaterThan(0);
      expect(def.predicates.length).toBeGreaterThan(0);
      expect(def.outside.length).toBeGreaterThan(0);
      expect(def.file).toMatch(/^fixtures\/.*\.pl$/);
    }
  });
});

describe("provider hardening", () => {
  it("gemini sends the key in a header, never in the URL", () => {
    const r = buildRequest({ id: "gemini", apiKey: "SECRET" }, "gemini-x", "S", "Q");
    expect(r.url).not.toContain("SECRET");
    expect(r.url).not.toContain("key=");
    expect((r.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("SECRET");
  });

  it("gemini encodes the model name in the path", () => {
    const r = buildRequest({ id: "gemini", apiKey: "k" }, "a/b?c=d", "S", "Q");
    expect(r.url).toContain("models/a%2Fb%3Fc%3Dd:generateContent");
  });

  it("rejects credentials in a custom endpoint and IPv6 localhost (the CSP cannot allow it)", () => {
    expect(validateBaseUrl("https://user:pw@example.com/v1")).not.toBeNull();
    expect(validateBaseUrl("http://[::1]:11434/v1")).not.toBeNull();
  });

  it("never puts the key in an error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed https://x/?key=SECRET-KEY"); }));
    const r = await translateToQuery("Who inherits?", { id: "openai", apiKey: "SECRET-KEY" }, estate.source, estate.profile);
    expect(r.kind).toBe("error");
    expect(JSON.stringify(r)).not.toContain("SECRET-KEY");
  });

  it("gives a specific message for a rejected key and for a missing model", async () => {
    for (const [status, text] of [[401, "rejected the key"], [404, "Check the model name"], [429, "rate limiting"]] as const) {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status, json: async () => ({}) })));
      const r = await translateToQuery("Who inherits?", { id: "openai", apiKey: "k" }, estate.source, estate.profile);
      expect(r.kind).toBe("error");
      expect(r.kind === "error" && r.message).toContain(text);
    }
  });

  it("passes an abort signal and reports cancellation", async () => {
    const ctl = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      expect(init.signal).toBeDefined();
      ctl.abort();
      throw new DOMException("aborted", "AbortError");
    }));
    const r = await translateToQuery("Who inherits?", { id: "openai", apiKey: "k" }, estate.source, estate.profile, ctl.signal);
    expect(r).toEqual({ kind: "error", message: "Translation was cancelled" });
  });

  it("rejects an unexpectedly long model reply", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: "heir(X, B), ".repeat(100) + "alive(X)" } }] }),
    })));
    const r = await translateToQuery("Who inherits?", { id: "openai", apiKey: "k" }, estate.source, estate.profile);
    expect(r.kind).toBe("error");
  });
});
