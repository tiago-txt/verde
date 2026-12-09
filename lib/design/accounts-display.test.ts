import { describe, expect, it } from "vitest";
import { resumoArquivadas } from "./accounts-display";

describe("resumoArquivadas", () => {
  it("sem arquivadas não há texto de apoio", () => {
    expect(resumoArquivadas(0)).toBeUndefined();
  });

  it("com uma arquivada usa o singular", () => {
    expect(resumoArquivadas(1)).toBe("1 arquivada");
  });

  it("com várias arquivadas usa o plural", () => {
    expect(resumoArquivadas(3)).toBe("3 arquivadas");
  });

  it("nunca usa a forma (s)", () => {
    for (const arquivadas of [0, 1, 2, 5]) {
      expect(resumoArquivadas(arquivadas) ?? "").not.toContain("(s)");
    }
  });
});
