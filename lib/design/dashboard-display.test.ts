import { describe, expect, it } from "vitest";
import { shouldShowVariation } from "./dashboard-display";

describe("shouldShowVariation", () => {
  it("esconde quando não há base de comparação", () => {
    expect(shouldShowVariation(null)).toBe(false);
    expect(shouldShowVariation(0)).toBe(false);
  });

  it("mostra quando houve variação", () => {
    expect(shouldShowVariation(6.7)).toBe(true);
    expect(shouldShowVariation(-8.1)).toBe(true);
  });
});
