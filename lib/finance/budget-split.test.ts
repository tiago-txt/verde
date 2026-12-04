import { describe, expect, it } from "vitest";
import {
  MAX_RATEIO_ITEMS,
  consumoPeloOrcamento,
  redistribuirRateio,
  restanteDoRateio,
  temRateio,
  totalDoRateio,
  validarRateio,
  valorDoRateioPara,
} from "./budget-split";

const categorias = new Set(["cat-mercado", "cat-lazer"]);

function orcamento(id: string) {
  return { id, categoriaIds: categorias };
}

const ORCAMENTO_VAZIO = { id: "lazer", categoriaIds: new Set<string>() };

describe("rateio de orçamento", () => {
  it("soma as partes e calcula o que fica fora", () => {
    const rateio = [
      { budgetId: "mercado", valor: 5_000 },
      { budgetId: "lazer", valor: 3_000 },
    ];
    expect(totalDoRateio(rateio)).toBe(8_000);
    expect(restanteDoRateio(15_000, rateio)).toBe(7_000);
    expect(restanteDoRateio(5_000, rateio)).toBe(0);
  });

  it("encontra a parte de cada orçamento e ignora os demais", () => {
    const rateio = [{ budgetId: "mercado", valor: 5_000 }];
    expect(valorDoRateioPara(rateio, "mercado")).toBe(5_000);
    expect(valorDoRateioPara(rateio, "lazer")).toBe(0);
    expect(valorDoRateioPara([], "mercado")).toBeNull();
    expect(temRateio([])).toBe(false);
  });

  it("valida duplicados, zero, negativo e estouro do total", () => {
    expect(validarRateio([{ budgetId: "a", valor: 1 }], 1)).toBeNull();
    expect(
      validarRateio(
        [
          { budgetId: "a", valor: 1 },
          { budgetId: "a", valor: 1 },
        ],
        10,
      ),
    ).toBe("O mesmo orçamento aparece mais de uma vez.");
    expect(validarRateio([{ budgetId: "a", valor: 0 }], 10)).toBe(
      "Cada parte precisa ter valor maior que zero.",
    );
    expect(validarRateio([{ budgetId: "a", valor: 11 }], 10)).toBe(
      "O rateio não pode passar do valor do lançamento.",
    );
    expect(
      validarRateio(
        Array.from({ length: MAX_RATEIO_ITEMS + 1 }, (_, index) => ({
          budgetId: `b${index}`,
          valor: 1,
        })),
        1_000,
      ),
    ).toBe(`Máximo de ${MAX_RATEIO_ITEMS} orçamentos por lançamento.`);
  });

  it("preserva a proporção ao redistribuir sem perder centavos", () => {
    const rateio = [
      { budgetId: "mercado", valor: 5_000 },
      { budgetId: "lazer", valor: 3_000 },
    ];
    // De um lançamento de 100,00 para uma parcela de 100,00: não muda.
    expect(redistribuirRateio(rateio, 10_000, 10_000)).toEqual(rateio);

    // De 80,00 num lançamento de 100,00 para um total de 50,00: metade.
    const metade = redistribuirRateio(rateio, 10_000, 5_000);
    expect(totalDoRateio(metade)).toBe(4_000);
    expect(metade).toEqual([
      { budgetId: "mercado", valor: 2_500 },
      { budgetId: "lazer", valor: 1_500 },
    ]);

    // O que fica fora de orçamento continua fora.
    const parcial = redistribuirRateio(
      [{ budgetId: "mercado", valor: 5_000 }],
      10_000,
      2_000,
    );
    expect(totalDoRateio(parcial)).toBe(1_000);

    // Nunca passa do novo total e descarta partes que zeraram.
    const reduzido = redistribuirRateio(rateio, 80_000, 3_333);
    expect(totalDoRateio(reduzido)).toBeLessThanOrEqual(3_333);
    expect(reduzido.every((parte) => parte.valor > 0)).toBe(true);

    expect(redistribuirRateio([], 1_000, 1_000)).toEqual([]);
    expect(redistribuirRateio(rateio, 10_000, 0)).toEqual([]);
  });
});

describe("consumo pelo orçamento", () => {
  const base = {
    valor: 15_000,
    categoriaId: "cat-mercado",
    orcamentoId: null,
    orcamentoIgnorado: false,
    orcamentoRateio: [] as { budgetId: string; valor: number }[],
  };

  it("sem rateio mantém a regra por categoria", () => {
    expect(consumoPeloOrcamento(base, orcamento("mercado"))).toBe(15_000);
    const semCategoria = { ...base, categoriaId: null };
    expect(consumoPeloOrcamento(semCategoria, orcamento("mercado"))).toBeNull();
  });

  it("orcamento manual vence a categoria", () => {
    const transaction = {
      ...base,
      categoriaId: "cat-mercado",
      orcamentoId: "manual",
    };
    expect(consumoPeloOrcamento(transaction, orcamento("manual"))).toBe(15_000);
    expect(consumoPeloOrcamento(transaction, orcamento("cat"))).toBeNull();
  });

  it("rateio limita o consumo a cada parte", () => {
    const transaction = {
      ...base,
      orcamentoRateio: [
        { budgetId: "alimentacao", valor: 5_000 },
        { budgetId: "mercado", valor: 4_000 },
      ],
    };
    expect(consumoPeloOrcamento(transaction, orcamento("alimentacao"))).toBe(
      5_000,
    );
    expect(consumoPeloOrcamento(transaction, orcamento("mercado"))).toBe(4_000);
    // Nem a categoria, nem o restante entram em outro orçamento.
    expect(consumoPeloOrcamento(transaction, ORCAMENTO_VAZIO)).toBeNull();
  });

  it("rateio vence o orçamento manual e o ignorado vence tudo", () => {
    const comManual = {
      ...base,
      orcamentoId: "manual",
      orcamentoRateio: [{ budgetId: "alimentacao", valor: 5_000 }],
    };
    expect(consumoPeloOrcamento(comManual, orcamento("manual"))).toBeNull();
    expect(consumoPeloOrcamento(comManual, orcamento("alimentacao"))).toBe(
      5_000,
    );

    const ignorado = { ...base, orcamentoIgnorado: true };
    expect(consumoPeloOrcamento(ignorado, orcamento("qualquer"))).toBeNull();
  });
});
