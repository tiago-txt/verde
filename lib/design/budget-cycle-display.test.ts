import { describe, expect, it } from "vitest";
import {
  periodoComum,
  rotuloDoPeriodo,
  shouldShowBudgetSummary,
} from "./budget-cycle-display";

describe("periodoComum", () => {
  it("sem orçamentos não há período", () => {
    expect(periodoComum([])).toBeNull();
  });

  it("períodos diferentes não viram um rótulo único", () => {
    expect(
      periodoComum([
        { inicio: "2027-01-10", fim: "2027-02-09" },
        { inicio: "2027-01-01", fim: "2027-01-31" },
      ]),
    ).toBeNull();
  });

  it("devolve o período quando todos coincidem", () => {
    const periodo = { inicio: "2027-01-10", fim: "2027-02-09" };
    expect(periodoComum([periodo, { ...periodo }])).toEqual(periodo);
  });
});

describe("rotuloDoPeriodo", () => {
  it("mostra só dia e mês, sem repetir o ano do seletor", () => {
    expect(rotuloDoPeriodo({ inicio: "2027-01-10", fim: "2027-02-09" })).toBe(
      "10/01 a 09/02",
    );
  });
});

describe("shouldShowBudgetSummary", () => {
  it("esconde a faixa de totais quando o ciclo está vazio", () => {
    expect(shouldShowBudgetSummary(0)).toBe(false);
    expect(shouldShowBudgetSummary(1)).toBe(true);
    expect(shouldShowBudgetSummary(3)).toBe(true);
  });
});
