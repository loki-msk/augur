import { describe, it, expect } from "vitest";
import { preparedQuery, translateToQuery } from "../src/translator/toQuery.js";

describe("preparedQuery", () => {
  it("maps known questions to the same queries", () => {
    expect(preparedQuery("Who inherits Mary's estate?")).toBe("heir(X, Basis)");
    expect(preparedQuery("Does Noah inherit?")).toBe("heir(noah, Basis)");
    expect(preparedQuery("What does Susan's line receive?")).toBe("child_of(X, susan), alive(X)");
  });

  it("keeps closed-world questions about unknown people in scope", () => {
    expect(preparedQuery("Does Priya inherit?")).toBe("heir(priya, Basis)");
  });

  it("returns null for an unknown question", () => {
    expect(preparedQuery("Who owns the house?")).toBeNull();
  });
});

describe("translateToQuery without a key", () => {
  it("refuses an unknown question", async () => {
    const result = await translateToQuery("Who owns the house?", undefined);
    expect(result.kind).toBe("refusal");
  });

  it("still returns a query for a known question", async () => {
    const result = await translateToQuery("Does Noah inherit?", undefined);
    expect(result).toEqual({ kind: "query", text: "heir(noah, Basis)", source: "offline" });
  });
});