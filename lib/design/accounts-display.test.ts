import { describe, expect, it } from "vitest";
import { resumoContas } from "./accounts-display";

describe("resumoContas", () => {
  it("sem arquivadas mostra apenas as ativas", () => {
    expect(resumoContas(3, 0)).toBe("3 ativas");
  });

  it("com uma arquivada usa o singular", () => {
    expect(resumoContas(3, 1)).toBe("3 ativas · 1 arquivada");
  });

  it("com várias arquivadas usa o plural", () => {
    expect(resumoContas(2, 3)).toBe("2 ativas · 3 arquivadas");
  });

  it("uma única conta ativa fica no singular", () => {
    expect(resumoContas(1, 0)).toBe("1 ativa");
  });

  it("nunca usa a forma (s)", () => {
    const casos: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1],
      [0, 5],
      [3, 1],
    ];
    for (const [ativas, arquivadas] of casos) {
      expect(resumoContas(ativas, arquivadas)).not.toContain("(s)");
    }
  });
});
