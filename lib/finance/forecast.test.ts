import { describe, expect, it } from "vitest";
import {
  buildMonthHistory,
  causasDoPeriodo,
  construirProjecao,
  detectarPeriodosNegativos,
  encontrarRecuperacao,
  eventosDeAumentoMensal,
  eventosDeReajuste,
  mesesComparativos,
  opcoesDoSimulador,
  parcelaMaximaSegura,
  resumoMensal,
  saldoNaData,
  serieComparativa,
  serieDoGrafico,
  simular,
  type ForecastAccount,
  type ForecastEvent,
  type ForecastInput,
} from "./forecast";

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

function evento(patch: Partial<ForecastEvent> & Pick<ForecastEvent, "data" | "tipo" | "valor">): ForecastEvent {
  return {
    id: crypto.randomUUID(),
    contaId: conta.id,
    kind: "transacao",
    certeza: "certo",
    descricao: "Evento",
    ...patch,
  };
}

function input(eventos: ForecastEvent[], patch: Partial<ForecastInput> = {}): ForecastInput {
  return {
    hoje: HOJE,
    fim: FIM,
    margem: 0,
    contas: [conta],
    eventos,
    incluirEstimativas: true,
    ...patch,
  };
}

describe("resumo do mês corrente com histórico", () => {
  it("inclui entradas e saídas já realizadas e mantém o saldo final", () => {
    const history = buildMonthHistory(
      [conta],
      [
        {
          tipo: "receita",
          valor: 50_000,
          data: "2026-11-05",
          pago: true,
          contaId: conta.id,
          contaDestinoId: null,
          cartaoId: null,
        },
        {
          tipo: "despesa",
          valor: 20_000,
          data: "2026-11-07",
          pago: true,
          contaId: conta.id,
          contaDestinoId: null,
          cartaoId: null,
        },
        {
          tipo: "despesa",
          valor: 30_000,
          data: "2026-10-30",
          pago: true,
          contaId: conta.id,
          contaDestinoId: null,
          cartaoId: null,
        },
      ],
      100_000,
      HOJE,
    );

    expect(history).toMatchObject({
      saldoInicial: 70_000,
      entradas: 50_000,
      saidas: 20_000,
    });

    const projection = construirProjecao(
      input([evento({ data: "2026-11-20", tipo: "saida", valor: 30_000 })]),
    );
    const months = resumoMensal(projection, 0, history);
    const nov = months.find((month) => month.mes === "2026-11")!;

    expect(nov).toMatchObject({
      saldoInicial: 70_000,
      entradas: 50_000,
      saidas: 50_000,
      saldoFinal: 70_000,
      minimo: 70_000,
      negativo: false,
    });
    expect(nov.saldoInicial + nov.entradas - nov.saidas).toBe(nov.saldoFinal);
  });
});

describe("previsão de saldo", () => {
  it("sem eventos a série é reta e o primeiro ponto é o saldo atual", () => {
    const projection = construirProjecao(input([]));
    expect(projection.pontos[0]?.saldo).toBe(100_000);
    expect(projection.pontos.at(-1)?.saldo).toBe(100_000);
    expect(projection.pontos.every((point) => point.saldo === 100_000)).toBe(true);
    expect(projection.eventos.reduce((sum, event) => sum + (event.tipo === "entrada" ? event.valor : -event.valor), 0)).toBe(0);
  });

  it("evento no próprio dia de hoje: o saldo do dia é o de depois", () => {
    // A série tem dois pontos na mesma data: abertura e depois dos eventos.
    // Quem lê o saldo do dia tem de pegar o segundo, não o primeiro.
    const projection = construirProjecao(
      input([evento({ data: HOJE, tipo: "saida", valor: 50_000 })]),
    );
    const noDia = projection.pontos.filter((point) => point.data === HOJE);
    expect(noDia).toHaveLength(2);
    expect(noDia[0]?.saldo).toBe(100_000);
    expect(noDia[1]?.saldo).toBe(50_000);

    // O acessor canônico devolve o saldo de depois dos eventos da data.
    expect(saldoNaData(projection, HOJE)).toBe(50_000);
  });

  it("soma dos eventos explica a variação total", () => {
    const eventos = [
      evento({ data: "2026-12-05", tipo: "saida", valor: 30_000 }),
      evento({ data: "2026-12-20", tipo: "entrada", valor: 80_000 }),
    ];
    const projection = construirProjecao(input(eventos));
    expect(projection.pontos.at(-1)?.saldo).toBe(150_000);
    expect(projection.pontos.at(-1)!.saldo - projection.saldoInicial).toBe(50_000);
  });

  it("salário no fim do mês recupera o negativo intra-mês", () => {
    const eventos = [
      evento({ data: "2026-12-05", tipo: "saida", valor: 180_000, descricao: "Despesas" }),
      evento({ data: "2026-12-25", tipo: "entrada", valor: 200_000, descricao: "Salário" }),
    ];
    const projection = construirProjecao(input(eventos));
    const periods = detectarPeriodosNegativos(projection);
    expect(periods).toHaveLength(1);
    expect(periods[0]?.inicio).toBe("2026-12-05");
    expect(periods[0]?.menorSaldo).toBe(-80_000);
    const recovery = encontrarRecuperacao(projection, periods[0]!);
    expect(recovery?.data).toBe("2026-12-25");
    expect(recovery?.evento.descricao).toBe("Salário");
  });

  it("parcelas 12x ficam negativas na 6ª e recuperam com 13º", () => {
    const eventos: ForecastEvent[] = Array.from({ length: 12 }, (_, index) =>
      evento({
        id: `parcela-${index + 1}`,
        data: `2026-${String(12 + index).padStart(2, "0")}-05`.replace(
          /^2026-(1[3-9]|2[0-3])-/,
          (match) => `${2027}-${String(Number(match.slice(5, 7)) - 12).padStart(2, "0")}-`,
        ),
        tipo: "saida",
        valor: 40_000,
        descricao: "TV",
        parcelaGrupoId: "tv",
        parcelaAtual: index + 1,
        parcelaTotal: 12,
      }),
    );
    eventos.push(
      evento({
        data: "2027-11-20",
        tipo: "entrada",
        valor: 600_000,
        descricao: "13º salário",
        kind: "recorrencia",
      }),
    );

    const projection = construirProjecao(input(eventos));
    const periods = detectarPeriodosNegativos(projection);
    expect(periods.length).toBeGreaterThan(0);
    expect(periods[0]?.menorSaldo).toBeLessThan(0);
    const recovery = encontrarRecuperacao(projection, periods[0]!);
    expect(recovery?.data).toBe("2027-11-20");
    expect(recovery?.evento.descricao).toBe("13º salário");
    const causas = causasDoPeriodo(projection, periods[0]!);
    expect(causas[0]?.label).toContain("Parcelas da TV");
  });

  it("reserva, liberação e transferência nunca causam recuperação", () => {
    const eventos = [
      evento({ data: "2026-12-05", tipo: "saida", valor: 200_000, descricao: "Compra" }),
      evento({
        data: "2026-12-10",
        tipo: "entrada",
        valor: 300_000,
        descricao: "Liberação",
        kind: "liberacao",
      }),
    ];
    const projection = construirProjecao(input(eventos));
    const period = detectarPeriodosNegativos(projection)[0]!;
    expect(encontrarRecuperacao(projection, period)).toBeNull();

    const withTransfer = construirProjecao(
      input([
        evento({ data: "2026-12-05", tipo: "saida", valor: 200_000, descricao: "Compra" }),
        evento({
          data: "2026-12-10",
          tipo: "transferencia",
          valor: 300_000,
          descricao: "Transferência",
          contaDestinoId: "conta-2",
        }),
      ], {
        contas: [
          conta,
          { ...conta, id: "conta-2", nome: "Outra", saldoAtual: 0 },
        ],
      }),
    );
    const transferPeriod = detectarPeriodosNegativos(withTransfer)[0]!;
    expect(encontrarRecuperacao(withTransfer, transferPeriod)).toBeNull();
  });

  it("sem recuperação no horizonte e vários períodos separados", () => {
    const eventos = [
      evento({ data: "2026-12-05", tipo: "saida", valor: 150_000 }),
      evento({ data: "2027-01-05", tipo: "entrada", valor: 200_000 }),
      evento({ data: "2027-02-05", tipo: "saida", valor: 300_000 }),
    ];
    const projection = construirProjecao(input(eventos));
    const periods = detectarPeriodosNegativos(projection);
    expect(periods).toHaveLength(2);
    expect(periods[1]?.semRecuperacao).toBe(true);
    expect(encontrarRecuperacao(projection, periods[1]!)).toBeNull();
  });

  it("margem positiva considera negativo abaixo da margem", () => {
    const projection = construirProjecao(
      input([evento({ data: "2026-12-05", tipo: "saida", valor: 60_000 })], {
        margem: 50_000,
      }),
    );
    expect(detectarPeriodosNegativos(projection)).toHaveLength(1);
    expect(projection.pontos.at(-1)?.saldo).toBe(40_000);
  });

  it("atrasados entram em hoje", () => {
    const projection = construirProjecao(
      input([evento({ data: "2026-10-01", tipo: "saida", valor: 30_000 })]),
    );
    expect(projection.eventos[0]?.data).toBe(HOJE);
    expect(projection.pontos.at(-1)?.saldo).toBe(70_000);
  });

  it("transferências se anulam no total e afetam cada conta", () => {
    const outra = { ...conta, id: "conta-2", nome: "Outra", saldoAtual: 0 };
    const projection = construirProjecao(
      input(
        [
          evento({
            data: "2026-12-10",
            tipo: "transferencia",
            valor: 40_000,
            contaDestinoId: "conta-2",
          }),
        ],
        { contas: [conta, outra] },
      ),
    );
    const point = projection.pontos.at(-1)!;
    expect(point.saldo).toBe(100_000);
    expect(point.porConta["conta-1"]).toBe(60_000);
    expect(point.porConta["conta-2"]).toBe(40_000);
  });

  it("conta fora do escopo não entra", () => {
    const projection = construirProjecao(
      input([
        evento({
          data: "2026-12-10",
          tipo: "saida",
          valor: 40_000,
          contaId: "conta-fora",
        }),
      ]),
    );
    expect(projection.pontos.at(-1)?.saldo).toBe(100_000);
  });

  it("estimativas ligadas e desligadas mudam o cenário", () => {
    const eventos = [
      evento({ data: "2026-12-10", tipo: "saida", valor: 40_000 }),
      evento({
        data: "2026-12-20",
        tipo: "entrada",
        valor: 80_000,
        certeza: "estimado",
      }),
    ];
    const com = construirProjecao(input(eventos));
    const sem = construirProjecao(input(eventos, { incluirEstimativas: false }));
    expect(com.pontos.at(-1)?.saldo).toBe(140_000);
    expect(sem.pontos.at(-1)?.saldo).toBe(60_000);
  });

  it("simulação identifica novo período e maior profundidade", () => {
    const base = construirProjecao(input([]));
    const rascunho = {
      descricao: "Compra",
      eventos: [
        evento({ data: "2026-12-05", tipo: "saida", valor: 150_000 }),
      ],
    };
    const result = simular(base, rascunho);
    expect(result.novosPeriodos).toHaveLength(1);
    expect(result.aumentouProfundidade).toBe(true);
    expect(result.depois.pontos.at(-1)?.saldo).toBe(-50_000);
  });

  it("parcela máxima segura mantém margem e R$ 0,01 a mais não mantém", () => {
    const base = construirProjecao(
      input([evento({ data: "2026-12-05", tipo: "entrada", valor: 300_000 })], {
        margem: 0,
      }),
    );
    const criar = (valorParcela: number): ForecastEvent[] =>
      Array.from({ length: 6 }, (_, index) =>
        evento({
          id: `safe-${valorParcela}-${index}`,
          data: `2027-0${index + 1}-05`,
          tipo: "saida",
          valor: valorParcela,
        }),
      );
    const result = parcelaMaximaSegura(base, 0, 6, criar);
    expect(result.valorParcela).toBeGreaterThan(0);
    const projection = construirProjecao({
      ...base.entrada,
      eventos: [...base.entrada.eventos, ...criar(result.valorParcela)],
    });
    expect(projection.pontos.every((point) => point.saldo >= 0)).toBe(true);
    const above = construirProjecao({
      ...base.entrada,
      eventos: [...base.entrada.eventos, ...criar(result.valorParcela + 1)],
    });
    expect(above.pontos.some((point) => point.saldo < 0)).toBe(true);
  });

  it("resumo mensal marca meses negativos e ignora liberação em entradas", () => {
    const projection = construirProjecao(
      input([
        evento({ data: "2026-12-05", tipo: "saida", valor: 150_000 }),
        evento({
          data: "2026-12-10",
          tipo: "entrada",
          valor: 20_000,
          kind: "liberacao",
        }),
        evento({ data: "2027-01-05", tipo: "entrada", valor: 200_000 }),
      ]),
    );
    const months = resumoMensal(projection);
    const dez = months.find((month) => month.mes === "2026-12")!;
    expect(dez.negativo).toBe(true);
    expect(dez.entradas).toBe(0);
    expect(dez.liberacoes).toBe(20_000);
    expect(months.find((month) => month.mes === "2027-01")?.negativo).toBe(true);
  });

  it("virada de ano e meses curtos funcionam", () => {
    const projection = construirProjecao({
      hoje: "2026-12-20",
      fim: "2027-03-05",
      margem: 0,
      contas: [conta],
      eventos: [evento({ data: "2027-02-28", tipo: "saida", valor: 20_000 })],
      incluirEstimativas: true,
    });
    const months = resumoMensal(projection);
    expect(months.map((month) => month.mes)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    expect(projection.pontos.at(-1)?.saldo).toBe(80_000);
  });
});

describe("série do gráfico", () => {
  it("põe o pior caso embaixo e mede a faixa até o melhor caso", () => {
    const certo = evento({ data: "2026-11-20", tipo: "saida", valor: 20_000 });
    const estimado = evento({
      data: "2026-11-25",
      tipo: "saida",
      valor: 10_000,
      certeza: "estimado",
    });
    const pior = construirProjecao(input([certo, estimado]));
    const melhor = construirProjecao(
      input([certo, estimado], { incluirEstimativas: false }),
    );

    const serie = serieDoGrafico(pior, melhor);

    expect(serie.find((point) => point.data === "2026-11-20")?.faixa).toBe(0);
    const depois = serie.find((point) => point.data === "2026-11-25");
    expect(depois?.pior).toBe(70_000);
    expect(depois?.melhor).toBe(80_000);
    expect(depois?.faixa).toBe(10_000);
  });

  it("nunca produz faixa negativa", () => {
    const certo = evento({ data: "2026-11-20", tipo: "saida", valor: 20_000 });
    const estimado = evento({
      data: "2026-11-25",
      tipo: "saida",
      valor: 10_000,
      certeza: "estimado",
    });
    const pior = construirProjecao(input([certo, estimado]));
    const melhor = construirProjecao(
      input([certo, estimado], { incluirEstimativas: false }),
    );

    const serie = serieDoGrafico(melhor, pior);

    expect(serie.every((point) => point.faixa === 0)).toBe(true);
  });

  it("calcula o saldo por conta", () => {
    const reserva: ForecastAccount = {
      ...conta,
      id: "conta-2",
      nome: "Reserva",
      saldoAtual: 0,
    };
    const projection = construirProjecao({
      ...input([
        evento({
          data: "2026-11-20",
          tipo: "transferencia",
          valor: 30_000,
          contaDestinoId: reserva.id,
        }),
      ]),
      contas: [conta, reserva],
    });

    const serie = serieDoGrafico(projection, projection, reserva.id);

    expect(serie.at(-1)?.pior).toBe(30_000);
    expect(saldoNaData(projection, "2026-11-19", reserva.id)).toBe(0);
  });
});

describe("simulador da previsão", () => {
  const salarioDezembro = evento({
    data: "2026-12-05",
    tipo: "entrada",
    valor: 500_000,
    kind: "recorrencia",
    certeza: "estimado",
    descricao: "Salário",
    recorrenciaId: "rec-salario",
  });
  const salarioJaneiro = evento({
    data: "2027-01-05",
    tipo: "entrada",
    valor: 500_000,
    kind: "recorrencia",
    certeza: "estimado",
    descricao: "Salário",
    recorrenciaId: "rec-salario",
  });
  const aluguel = evento({
    data: "2026-12-10",
    tipo: "saida",
    valor: 150_000,
    kind: "recorrencia",
    certeza: "estimado",
    descricao: "Aluguel",
    recorrenciaId: "rec-aluguel",
  });
  const reservaMercado = evento({
    data: "2026-11-30",
    tipo: "saida",
    valor: 80_000,
    kind: "reserva",
    certeza: "estimado",
    descricao: "Reserva Mercado",
    budgetId: "bud-mercado",
    budgetNome: "Mercado",
  });

  it("agrupa receitas, despesas estimadas e reservas de orçamento", () => {
    const freelanca = evento({
      data: "2026-12-20",
      tipo: "entrada",
      valor: 90_000,
      kind: "transacao",
      certeza: "certo",
      descricao: "Freela avulso",
    });
    const foraDoEscopo = evento({
      data: "2026-12-06",
      tipo: "entrada",
      valor: 700_000,
      kind: "recorrencia",
      descricao: "Salário de outra conta",
      recorrenciaId: "rec-outra",
      contaId: "conta-2",
    });
    const liberacao = evento({
      data: "2026-11-30",
      tipo: "entrada",
      valor: 40_000,
      kind: "liberacao",
      descricao: "Sobra de orçamento",
    });
    const despesaAvulsa = evento({
      data: "2026-12-15",
      tipo: "saida",
      valor: 20_000,
      kind: "transacao",
      descricao: "Presente",
    });
    const opcoes = opcoesDoSimulador(
      [
        salarioDezembro,
        salarioJaneiro,
        freelanca,
        foraDoEscopo,
        liberacao,
        aluguel,
        despesaAvulsa,
        reservaMercado,
      ],
      ["conta-1"],
    );

    expect(opcoes.receitas).toEqual([
      {
        id: "desc:Freela avulso|conta-1",
        descricao: "Freela avulso",
        valorMensal: 90_000,
        ocorrencias: 1,
        categoriaId: null,
      },
      {
        id: "rec-salario",
        descricao: "Salário",
        valorMensal: 500_000,
        ocorrencias: 2,
        categoriaId: null,
      },
    ]);
    expect(opcoes.despesas).toEqual([
      {
        id: "rec-aluguel",
        descricao: "Aluguel",
        valorMensal: 150_000,
        ocorrencias: 1,
        categoriaId: null,
      },
    ]);
    expect(opcoes.orcamentos).toEqual([
      {
        id: "bud-mercado",
        descricao: "Mercado",
        valorMensal: 80_000,
        ocorrencias: 1,
        categoriaId: null,
      },
    ]);
  });

  it("inclui despesa fixa já lançada mês a mês, mas não a compra avulsa", () => {
    const mensalidadeDezembro = evento({
      data: "2026-12-01",
      tipo: "saida",
      valor: 50_000,
      kind: "transacao",
      descricao: "Mensalidade",
    });
    const mensalidadeJaneiro = evento({
      data: "2027-01-01",
      tipo: "saida",
      valor: 50_000,
      kind: "transacao",
      descricao: "Mensalidade",
    });
    const compraAvulsa = evento({
      data: "2026-12-15",
      tipo: "saida",
      valor: 20_000,
      kind: "transacao",
      descricao: "Presente",
    });

    const opcoes = opcoesDoSimulador(
      [mensalidadeDezembro, mensalidadeJaneiro, compraAvulsa],
      ["conta-1"],
    );

    expect(opcoes.despesas).toEqual([
      {
        id: "desc:Mensalidade|conta-1",
        descricao: "Mensalidade",
        valorMensal: 50_000,
        ocorrencias: 2,
        categoriaId: null,
      },
    ]);
  });

  it("aumenta a receita em porcentagem a partir do mês escolhido", () => {
    const eventos = eventosDeAumentoMensal({
      grupo: [salarioDezembro, salarioJaneiro],
      modo: "percentual",
      valor: 50,
      inicio: "2026-12",
      fim: "2027-02-28",
    });

    expect(eventos.map((event) => event.data)).toEqual([
      "2026-12-05",
      "2027-01-05",
      "2027-02-05",
    ]);
    expect(eventos.every((event) => event.valor === 250_000)).toBe(true);
    expect(eventos.every((event) => event.tipo === "entrada")).toBe(true);
    expect(eventos[0]?.descricao).toBe("Aumento — Salário");
  });

  it("aumenta a receita em valor fixo e nunca antes da primeira ocorrência", () => {
    const eventos = eventosDeAumentoMensal({
      grupo: [salarioDezembro, salarioJaneiro],
      modo: "valor",
      valor: 100_000,
      inicio: "2026-11",
      fim: "2027-01-31",
    });

    expect(eventos.map((event) => event.data)).toEqual([
      "2026-12-05",
      "2027-01-05",
    ]);
    expect(eventos.every((event) => event.valor === 100_000)).toBe(true);
  });

  it("limita o dia ao último dia do mês curto", () => {
    const grupo = [
      evento({
        data: "2027-01-31",
        tipo: "entrada",
        valor: 100_000,
        kind: "recorrencia",
        descricao: "Freela",
        recorrenciaId: "rec-freela",
      }),
    ];

    const eventos = eventosDeAumentoMensal({
      grupo,
      modo: "valor",
      valor: 10_000,
      inicio: "2027-02",
      fim: "2027-02-28",
    });

    expect(eventos.map((event) => event.data)).toEqual(["2027-02-28"]);
  });

  it("aplica o reajuste só nos grupos escolhidos, arredondando em centavos", () => {
    const outroAluguel = evento({
      data: "2027-01-10",
      tipo: "saida",
      valor: 150_000,
      kind: "recorrencia",
      descricao: "Aluguel",
      recorrenciaId: "rec-aluguel",
    });

    const eventos = eventosDeReajuste(
      [[aluguel, outroAluguel], [reservaMercado]],
      25,
    );

    expect(eventos).toHaveLength(3);
    expect(eventos[0]).toMatchObject({
      data: "2026-12-10",
      tipo: "saida",
      valor: 37_500,
      kind: "recorrencia",
      certeza: "certo",
      descricao: "Reajuste — Aluguel",
    });
    expect(eventos[2]).toMatchObject({
      data: "2026-11-30",
      valor: 20_000,
      kind: "reserva",
    });
    expect(eventosDeReajuste([[aluguel]], 0)).toEqual([]);
  });

  it("alinha as datas e os saldos do antes e do depois", () => {
    const antes = construirProjecao(input([]));
    const depois = construirProjecao(
      input([evento({ data: "2026-11-20", tipo: "saida", valor: 30_000 })]),
    );

    const serie = serieComparativa(antes, depois);
    const vinte = serie.find((point) => point.data === "2026-11-20");
    const inicio = serie.find((point) => point.data === HOJE);

    expect(inicio).toMatchObject({ antes: 100_000, depois: 100_000 });
    expect(vinte).toMatchObject({ antes: 100_000, depois: 70_000 });
    expect(serie.at(-1)?.antes).toBe(100_000);
    expect(serie.at(-1)?.depois).toBe(70_000);
  });

  it("alinha o resumo mês a mês do antes e do depois", () => {
    const antes = construirProjecao(input([]));
    const depois = construirProjecao(
      input([evento({ data: "2026-12-10", tipo: "saida", valor: 30_000 })]),
    );

    const meses = mesesComparativos(antes, depois);
    const dezembro = meses.find((month) => month.mes === "2026-12");

    expect(meses.map((month) => month.mes)).toEqual(
      resumoMensal(antes).map((month) => month.mes),
    );
    expect(dezembro?.antes.saldoFinal).toBe(100_000);
    expect(dezembro?.depois.saldoFinal).toBe(70_000);
    expect(dezembro?.depois.saidas).toBe(30_000);
    expect(meses.at(-1)?.depois.saldoFinal).toBe(70_000);
  });
});
