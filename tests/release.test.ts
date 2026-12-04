import { PROGRAMS } from "../src/programs/index.js";
import { validateProgram } from "../src/programs/edit.js";
import { runQuery } from "../src/ui/runQuery.js";
import { buildCertificate } from "../src/explanations/certificate.js";
import type { CertificateInput } from "../src/explanations/certificate.js";
import { validateBaseUrl } from "../src/translator/providers.js";
import { resetModelMemory, translateToQuery } from "../src/translator/toQuery.js";

afterEach(() => {
  vi.unstubAllGlobals();
  resetModelMemory();
});

const estate = PROGRAMS.find(p => p.id === "estate")!;

function certFor(question: string): string {
  const v = validateProgram(estate.source);
  if (!v.ok) throw new Error("invalid");
  const out = runQuery("heir(X, B)", v.clauses);
  if (out.stage !== "executed") throw new Error(out.message);
  const input: CertificateInput = {
    programName: estate.label,
    programFile: estate.file,
    source: estate.source,
    question,
    translation: "Offline",
    queryEdited: false,
    query: "heir(X, B)",
    goals: out.goals,
    result: out.result,
    maxSteps: 10_000,
    maxSolutions: 50,
    changes: [],
  };
  return buildCertificate(input, "0".repeat(64));
}

describe("certificate escapes the free-text question", () => {
  it("neutralises HTML and Markdown in the question", () => {
    const md = certFor("<script>alert(1)</script> [x](javascript:evil) `tick` *b*");
    const line = md.split("\n").find(l => l.startsWith("- Original question:"))!;
    expect(line).not.toContain("<script>");
    expect(line).toContain("&lt;script&gt;");
    expect(line).toContain("\\[x\\]");
    expect(line).toContain("\\`tick\\`");
  });
  it("handles an empty question", () => {
    expect(certFor("   ")).toContain("- Original question: (none)");
  });
});

describe("malformed model replies never throw", () => {
  const cfg = { id: "gemini" as const, apiKey: "k" };
  for (const body of [null, 42, { candidates: [{ content: { parts: "oops" } }] }, { candidates: null }]) {
    it(`returns a result for ${JSON.stringify(body)}`, async () => {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => body })));
      const r = await translateToQuery("Who inherits?", cfg, estate.source, estate.profile);
      expect(["error", "refusal", "query"]).toContain(r.kind);
    });
  }
});

describe("custom endpoints", () => {
  it("allows https and http only for localhost or 127.0.0.1", () => {
    expect(validateBaseUrl("https://openrouter.ai/api/v1")).toBeNull();
    expect(validateBaseUrl("http://localhost:11434/v1")).toBeNull();
    expect(validateBaseUrl("http://127.0.0.1:8080/v1")).toBeNull();
    expect(validateBaseUrl("http://example.com/v1")).not.toBeNull();
    expect(validateBaseUrl("http://localhost.evil.com/v1")).not.toBeNull();
    expect(validateBaseUrl("http://[::1]:11434/v1")).not.toBeNull();
  });
});
