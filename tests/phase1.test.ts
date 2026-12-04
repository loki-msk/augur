import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { lex } from "../src/engine/lexer.js";
import { parse } from "../src/engine/parser.js";
import { solve } from "../src/engine/resolve.js";
import { aggregateDecision, proofCaption, solutionLabel } from "../src/explanations/answer.js";
import {
  GEMINI_DEFAULT_MODEL,
  GEMINI_FALLBACK_MODEL,
  buildRequest,
  modelsFor,
  providerInfo,
} from "../src/translator/providers.js";
import { resetModelMemory, translateToQuery } from "../src/translator/toQuery.js";
import { scrollWithin } from "../src/ui/scroll.js";

afterEach(() => {
  vi.unstubAllGlobals();
  resetModelMemory();
});

const clauses = (s: string) => parse(lex(s).tokens).clauses;
const goals = (s: string) => parse(lex(`q :- ${s}.`).tokens).clauses[0].body;
const estate = clauses(readFileSync("fixtures/estate.pl", "utf8"));
const benefits = clauses(readFileSync("fixtures/benefits.pl", "utf8"));
const OPTS = { maxSteps: 10_000, maxSolutions: 50 };

describe("Gemini defaults and auth", () => {
  it("defaults to gemini-3.5-flash with gemini-3.6-flash as fallback", () => {
    expect(providerInfo("gemini").defaultModel).toBe("gemini-3.5-flash");
    expect(GEMINI_DEFAULT_MODEL).toBe("gemini-3.5-flash");
    expect(modelsFor({ id: "gemini", apiKey: "k" })).toEqual(["gemini-3.5-flash", GEMINI_FALLBACK_MODEL]);
    expect(modelsFor({ id: "gemini", apiKey: "k", model: "gemini-3.6-flash" })).toEqual(["gemini-3.6-flash"]);
  });

  it("sends the key only in the x-goog-api-key header, never in the URL or body", () => {
    const r = buildRequest({ id: "gemini", apiKey: "SEKRET-123" }, "gemini-3.5-flash", "SYS", "Q");
    const headers = r.init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("SEKRET-123");
    expect(r.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent");
    expect(r.url).not.toContain("SEKRET-123");
    expect(r.url).not.toContain("key=");
    expect(r.init.body as string).not.toContain("SEKRET-123");
    // Only simple, CORS-friendly headers: no Authorization header to trigger extra preflight rules.
    expect(Object.keys(headers).sort()).toEqual(["content-type", "x-goog-api-key"]);
  });

  it("does not leak the key into error messages", async () => {
    for (const status of [401, 403, 404, 429, 500]) {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status, json: async () => ({}) })));
      const r = await translateToQuery("Who inherits?", { id: "gemini", apiKey: "SEKRET-123" });
      if (r.kind === "error") expect(r.message).not.toContain("SEKRET-123");
    }
  });

  it("tries the fallback model when the default model times out", async () => {
    let current = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      current = new AbortController();
      return current.signal;
    });
    const fn = vi.fn(async (url: string) => {
      if (url.includes("gemini-3.5-flash")) {
        current.abort();
        throw new DOMException("timed out", "TimeoutError");
      }
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "heir(X, B)" }] } }] }) };
    });
    vi.stubGlobal("fetch", fn);
    const r = await translateToQuery("Who inherits Mary's estate?", { id: "gemini", apiKey: "k" });
    vi.restoreAllMocks();
    expect(r).toMatchObject({ kind: "query", source: "gemini" });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("remembers the model that answered and skips the slow one next time", async () => {
    let current = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      current = new AbortController();
      return current.signal;
    });
    const fn = vi.fn(async (url: string) => {
      if (url.includes("gemini-3.5-flash")) {
        current.abort();
        throw new DOMException("timed out", "TimeoutError");
      }
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "heir(X, B)" }] } }] }) };
    });
    vi.stubGlobal("fetch", fn);
    await translateToQuery("Who inherits?", { id: "gemini", apiKey: "k" });
    expect(fn).toHaveBeenCalledTimes(2);
    await translateToQuery("Does Noah inherit?", { id: "gemini", apiKey: "k" });
    vi.restoreAllMocks();
    expect(fn).toHaveBeenCalledTimes(3);
    expect((fn.mock.calls as unknown as Array<[string]>)[2][0]).toContain("gemini-3.6-flash");
  });

  it("gives a model with a fallback 8 seconds and the last model 20", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "heir(X, B)" }] } }] }) })));
    await translateToQuery("Who inherits?", { id: "gemini", apiKey: "k" });
    await translateToQuery("Who inherits?", { id: "gemini", apiKey: "k", model: "gemini-3.6-flash" });
    expect(spy.mock.calls.map(c => c[0])).toEqual([8000, 20000]);
    spy.mockRestore();
  });

  it("a timeout on the last model is reported as a timeout", async () => {
    let current = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      current = new AbortController();
      return current.signal;
    });
    vi.stubGlobal("fetch", vi.fn(async () => {
      current.abort();
      throw new DOMException("timed out", "TimeoutError");
    }));
    const r = await translateToQuery("Who inherits?", { id: "gemini", apiKey: "k", model: "gemini-3.6-flash" });
    vi.restoreAllMocks();
    expect(r).toMatchObject({ kind: "error" });
    expect((r as { message: string }).message).toContain("did not answer");
  });
  it("tries the fallback model when the default is unknown (404)", async () => {
    const fn = vi.fn(async (url: string) =>
      url.includes("gemini-3.5-flash")
        ? { ok: false, status: 404, json: async () => ({}) }
        : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "heir(X, B)" }] } }] }) }
    );
    vi.stubGlobal("fetch", fn);
    const r = await translateToQuery("Who inherits Mary's estate?", { id: "gemini", apiKey: "k" });
    expect(r).toMatchObject({ kind: "query", source: "gemini" });
    const urls = (fn.mock.calls as unknown as Array<[string]>).map(c => c[0]);
    expect(urls.some(u => u.includes("gemini-3.6-flash"))).toBe(true);
  });
});

describe("multi-solution headline", () => {
  const result = solve(estate, goals("heir(X, B)"), OPTS);
  if (result.kind !== "solutions") throw new Error("unexpected limit");

  it("names every heir", () => {
    expect(result.solutions.length).toBe(3);
    const d = aggregateDecision(result.solutions);
    expect(d.heading).toBe("3 heirs established: John, Robert, and Emma.");
    expect(d.explanation).toContain("3 separate proofs");
  });

  it("marks a capped search as a lower bound", () => {
    expect(aggregateDecision(result.solutions, true).heading.startsWith("At least 3 heirs")).toBe(true);
  });

  it("captions the selected proof and follows the selection", () => {
    const labels = result.solutions.map(solutionLabel);
    expect(proofCaption(labels, 0)).toBe("Proof 1 of 3 \u00b7 John \u2014 Surviving child");
    expect(proofCaption(labels, 2)).toMatch(/^Proof 3 of 3 \u00b7 Emma \u2014 /);
    expect(proofCaption(labels, 9)).toBe("");
  });

  it("lists people for eligibility and falls back to bindings otherwise", () => {
    const e = solve(benefits, goals("eligible(P, W)"), OPTS);
    if (e.kind !== "solutions" || e.solutions.length < 2) throw new Error("fixture changed");
    expect(aggregateDecision(e.solutions).heading).toMatch(/established: .+/);
    const g = solve(estate, goals("parent(mary, C)"), OPTS);
    if (g.kind === "solutions" && g.solutions.length > 1) {
      expect(aggregateDecision(g.solutions).heading).toMatch(/^\d+ solutions established: /);
    }
  });
});

describe("scrollWithin", () => {
  function box(top: number, height: number) {
    return { top, bottom: top + height, height } as DOMRect;
  }
  it("centers the highlighted line inside its container", () => {
    const scrollTo = vi.fn();
    const container = {
      getBoundingClientRect: () => box(100, 200),
      scrollTop: 0,
      clientHeight: 200,
      scrollTo,
    } as unknown as HTMLElement;
    const el = { getBoundingClientRect: () => box(500, 20) } as unknown as HTMLElement;
    scrollWithin(container, el, true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 400 - 90, behavior: "smooth" });
  });
  it("does nothing when the line is already visible and not centering", () => {
    const scrollTo = vi.fn();
    const container = {
      getBoundingClientRect: () => box(100, 200),
      scrollTop: 0,
      clientHeight: 200,
      scrollTo,
    } as unknown as HTMLElement;
    const el = { getBoundingClientRect: () => box(150, 20) } as unknown as HTMLElement;
    scrollWithin(container, el, false);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
