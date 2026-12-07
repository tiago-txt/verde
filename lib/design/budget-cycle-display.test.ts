import { describe, expect, it } from "vitest";
import {
  periodoDoCartaoVisivel,
  periodoDominante,
  rotuloDoPeriodo,
  shouldShowBudgetSummary,
} from "./budget-cycle-display";

describe("periodoDominante", () => {
  it("sem orçamentos não há período", () => {
    expect(periodoDominante([])).toBeNull();
  });

  it("devolve o período quando todos coincidem", () => {
    const periodo = { inicio: "2027-01-10", fim: "2027-02-09" };
    expect(periodoDominante([periodo, { ...periodo }])).toEqual(periodo);
  });

  it("um orçamento fora do período não derruba o rótulo", () => {
    // Regressão: a "Ração dos Gatos" é bimestral, então nos meses pares o ciclo
    // dela ainda é o anterior. Antes o chip sumia nesses meses (mês sim, mês
    // não); agora vale o período da maioria e só o cartão fora dele repete.
    expect(
      periodoDominante([
        { inicio: "2027-02-10", fim: "2027-03-09" },
        { inicio: "2027-02-10", fim: "2027-03-09" },
        { inicio: "2027-01-10", fim: "2027-02-09" },
      ]),
    ).toEqual({ inicio: "2027-02-10", fim: "2027-03-09" });
  });

  it("um só orçamento usa o período dele", () => {
    const periodo = { inicio: "2027-03-10", fim: "2027-04-09" };
    expect(periodoDominante([periodo])).toEqual(periodo);
  });

  it("empate sem maioria não escolhe lado", () => {
    expect(
      periodoDominante([
        { inicio: "2027-02-10", fim: "2027-03-09" },
        { inicio: "2027-01-01", fim: "2027-01-31" },
      ]),
    ).toBeNull();
  });
});

describe("rotuloDoPeriodo", () => {
  it("mostra só dia e mês, sem repetir o ano do seletor", () => {
    expect(rotuloDoPeriodo({ inicio: "2027-01-10", fim: "2027-02-09" })).toBe(
      "10/01 a 09/02",
    );
  });
});

describe("periodoDoCartaoVisivel", () => {
  const cabecalho = { inicio: "2027-02-10", fim: "2027-03-09" };

  it("sem período no cabeçalho o cartão sempre mostra o dele", () => {
    expect(periodoDoCartaoVisivel(cabecalho, null)).toBe(true);
  });

  it("cartão com o mesmo período do cabeçalho omite", () => {
    expect(periodoDoCartaoVisivel({ ...cabecalho }, cabecalho)).toBe(false);
  });

  it("cartão fora do período do cabeçalho mostra o dele", () => {
    expect(
      periodoDoCartaoVisivel(
        { inicio: "2027-01-10", fim: "2027-02-09" },
        cabecalho,
      ),
    ).toBe(true);
  });
});

describe("shouldShowBudgetSummary", () => {
  it("esconde a faixa de totais quando o ciclo está vazio", () => {
    expect(shouldShowBudgetSummary(0)).toBe(false);
    expect(shouldShowBudgetSummary(1)).toBe(true);
    expect(shouldShowBudgetSummary(3)).toBe(true);
  });
});
