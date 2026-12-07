import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { isInvestmentCategory } from "./investment-category";

describe("isInvestmentCategory", () => {
  it("reconhece categorias de investimento e rendimento", () => {
    expect(isInvestmentCategory("Investimentos")).toBe(true);
    expect(isInvestmentCategory("investimento")).toBe(true);
    expect(isInvestmentCategory("Rendimentos")).toBe(true);
    expect(isInvestmentCategory("Dividendos")).toBe(true);
    expect(isInvestmentCategory("Aportes")).toBe(true);
    expect(isInvestmentCategory("Resgates")).toBe(true);
  });

  it("ignora acentos e caixa", () => {
    expect(isInvestmentCategory("INVESTIMENTOS")).toBe(true);
    expect(isInvestmentCategory("Rendimentos fixos")).toBe(true);
    expect(isInvestmentCategory("Aplicação")).toBe(false);
  });

  it("não trata contas/categorias comuns como investimento", () => {
    expect(isInvestmentCategory("Mercado")).toBe(false);
    expect(isInvestmentCategory("Poupança")).toBe(false);
    expect(isInvestmentCategory("Salário")).toBe(false);
    expect(isInvestmentCategory(null)).toBe(false);
    expect(isInvestmentCategory(undefined)).toBe(false);
  });
});

describe("pastilha de categoria", () => {
  it("mantém a cor cadastrada, inclusive em investimentos", () => {
    // Guarda de regressão: o ícone/cor da pastilha vêm do cadastro da
    // categoria. Antes, investimento de despesa virava vermelho fixo aqui.
    const fonte = fs.readFileSync("lib/finance/investment-category.ts", "utf8");
    expect(fonte).not.toContain("categoryTileColor");
    expect(fonte).not.toContain("--clay");
  });

  it("as telas não substituem a cor da categoria por tipo", () => {
    // O cadastro manda: nenhuma tela deve recolorir a pastilha pelo tipo.
    for (const file of [
      "components/transactions/transaction-row.tsx",
      "components/transactions/transaction-details-panel.tsx",
      "components/cards/card-detail-view.tsx",
    ]) {
      const fonte = fs.readFileSync(file, "utf8");
      expect(fonte, file).not.toContain("categoryTileColor");
    }
  });
});
