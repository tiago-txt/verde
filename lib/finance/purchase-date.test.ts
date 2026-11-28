import { describe, expect, it } from "vitest";
import {
  construirProjecao,
  type ForecastAccount,
  type ForecastEvent,
} from "./forecast";
import { mesesCandidatos, recomendarDataDaCompra } from "./purchase-date";

const HOJE = "2026-11-12";
const FIM = "2027-11-30";

const conta: ForecastAccount = {
  id: "conta-1",
  nome: "Conta",
  tipo: "corrente",
  cor: "#34d399",
  icone: "Wallet",
  saldoAtual: 100_000,
};

function evento(
  patch: Partial<ForecastEvent> & Pick<ForecastEvent, "data" | "tipo" | "valor">,
): ForecastEvent {
  return {
    id: crypto.randomUUID(),
    contaId: conta.id,
    kind: "transacao",
    certeza: "certo",
    descricao: "Evento",
    ...patch,
  };
}

function base(eventos: ForecastEvent[]) {
  return construirProjecao({
    hoje: HOJE,
    fim: FIM,
    margem: 0,
    contas: [conta],
    eventos,
    incluirEstimativas: true,
  });
}

describe("recomendarDataDaCompra", () => {
  it("responde 'a partir de' o mês mais cedo em que a compra não pesa", () => {
    // Entrada grande em janeiro: comprar antes disso deixa o saldo negativo.
    const recomendacao = recomendarDataDaCompra({
      base: base([
        evento({
          data: "2027-01-05",
          tipo: "entrada",
          valor: 900_000,
          descricao: "Entrada",
        }),
      ]),
      margem: 0,
      meses: mesesCandidatos(HOJE, FIM, 6),
      diaDoMes: 10,
      criarEventos: (dia) => [
        evento({ data: dia, tipo: "saida", valor: 300_000, descricao: "Compra" }),
      ],
    });

    expect(recomendacao.melhor?.criaNegativo).toBe(false);
    // Nov/26 e dez/26 ficam negativos; jan/27 é o primeiro mês seguro.
    expect(recomendacao.melhor?.mes).toBe("2027-01");
    expect(
      recomendacao.candidatos
        .filter((c) => c.mes === "2026-11" || c.mes === "2026-12")
        .every((c) => c.criaNegativo),
    ).toBe(true);
  });

  it("respeita a margem de segurança", () => {
    // Saldo de 100 mil e margem de 90 mil: uma compra de 20 mil fura a margem.
    const recomendacao = recomendarDataDaCompra({
      base: base([]),
      margem: 90_000,
      meses: ["2026-11"],
      diaDoMes: 10,
      criarEventos: (dia) => [
        evento({ data: dia, tipo: "saida", valor: 20_000, descricao: "Compra" }),
      ],
    });

    expect(recomendacao.melhor?.criaNegativo).toBe(true);
    expect(recomendacao.melhor?.menorSaldo).toBe(80_000);
  });

  it("estende o horizonte até a última parcela", () => {
    // 24x num horizonte de 12 meses: a janela vai até a última parcela.
    const recomendacao = recomendarDataDaCompra({
      base: base([]),
      margem: 0,
      meses: ["2026-11"],
      diaDoMes: 5,
      criarEventos: (dia) =>
        Array.from({ length: 24 }, (_, indice) => {
          const data = new Date(`${dia}T12:00:00Z`);
          data.setUTCMonth(data.getUTCMonth() + indice);
          return evento({
            data: data.toISOString().slice(0, 10),
            tipo: "saida",
            valor: 10_000,
            descricao: "Compra",
          });
        }),
    });

    expect(recomendacao.melhor!.fimDaJanela > "2028-10").toBe(true);
    // 24 parcelas de 10 mil = 240 mil de queda no menor saldo.
    expect(recomendacao.melhor?.criaNegativo).toBe(true);
  });

  it("quando nenhum mês escapa, escolhe o de maior menor saldo", () => {
    const recomendacao = recomendarDataDaCompra({
      base: base([]),
      margem: 0,
      meses: ["2026-11", "2026-12"],
      diaDoMes: 10,
      criarEventos: (dia) => [
        evento({ data: dia, tipo: "saida", valor: 500_000, descricao: "Compra" }),
      ],
    });

    expect(recomendacao.melhor?.criaNegativo).toBe(true);
    expect(recomendacao.melhor?.mes).toBe("2026-11");
  });

  it("devolve candidatos em ordem cronológica", () => {
    const recomendacao = recomendarDataDaCompra({
      base: base([]),
      margem: 0,
      meses: mesesCandidatos(HOJE, FIM, 4),
      diaDoMes: 5,
      criarEventos: (dia) => [
        evento({ data: dia, tipo: "saida", valor: 10_000, descricao: "Compra" }),
      ],
    });

    const datas = recomendacao.candidatos.map((c) => c.data);
    expect([...datas].sort()).toEqual(datas);
  });

  it("devolve null quando não há mês candidato", () => {
    const recomendacao = recomendarDataDaCompra({
      base: base([]),
      margem: 0,
      meses: [],
      diaDoMes: 1,
      criarEventos: () => [],
    });
    expect(recomendacao.melhor).toBeNull();
    expect(recomendacao.melhorAte).toBeNull();
    expect(recomendacao.candidatos).toEqual([]);
  });
});

describe("mesesCandidatos", () => {
  it("começa no mês de hoje e respeita o limite", () => {
    expect(mesesCandidatos("2026-11-27", "2027-11-30", 3)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });

  it("para no fim do horizonte", () => {
    expect(mesesCandidatos("2026-11-27", "2027-01-31", 24)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });
});
