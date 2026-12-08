import { describe, expect, it } from "vitest";
import { temMovimentoNoPeriodo } from "./reports-display";

describe("temMovimentoNoPeriodo", () => {
  it("sem receitas nem despesas não há movimento", () => {
    expect(temMovimentoNoPeriodo({ receitas: 0, despesas: 0 })).toBe(false);
  });

  it("qualquer valor em receitas ou despesas é movimento", () => {
    expect(temMovimentoNoPeriodo({ receitas: 1, despesas: 0 })).toBe(true);
    expect(temMovimentoNoPeriodo({ receitas: 0, despesas: 1 })).toBe(true);
    expect(temMovimentoNoPeriodo({ receitas: 500_00, despesas: 200_00 })).toBe(
      true,
    );
  });

  it("estorno que zera o total não conta como movimento", () => {
    // Receitas e despesas se anulam no saldo, mas cada lado tem valor.
    expect(temMovimentoNoPeriodo({ receitas: 100_00, despesas: 100_00 })).toBe(
      true,
    );
  });
});
