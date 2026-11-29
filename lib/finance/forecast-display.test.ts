import { describe, expect, it } from "vitest";
import { addMonths } from "@/lib/dates";
import {
  contagemDeAjustes,
  contagemDeAlavancasAtivas,
  descreverItemDoSimulador,
  diferencasMensais,
  dominioComFolga,
  explicacaoDaCompra,
  fechamentoDoMes,
  fraseDoAlerta,
  fraseDoVeredito,
  janelaDeZoom,
  marcadoresDoGrafico,
  monthTicks,
  resumoDaCompra,
  resumoDoAumento,
  resumoDoReajuste,
  resumoDoTopo,
  rotuloDoEixo,
  rotuloDoHorizonte,
  totalDeFluxo,
} from "./forecast-display";
import { type ForecastProjection } from "./forecast";

/** O Intl usa espaço não separável entre "R$" e o número. */
function texto(value: string): string {
  return value.replace(/\u00a0/g, " ");
}

/** Distância em meses entre duas chaves YYYY-MM. */
function mesesDoIntervalo(inicio: string, fim: string): number {
  const [anoInicio, mesInicio] = inicio.split("-").map(Number);
  const [anoFim, mesFim] = fim.split("-").map(Number);
  return (anoFim! - anoInicio!) * 12 + (mesFim! - mesInicio!);
}

function projecao(
  pontos: { data: string; saldo: number }[],
  patch: Partial<ForecastProjection> = {},
): ForecastProjection {
  const hoje = pontos[0]?.data ?? "2026-11-27";
  return {
    entrada: {
      hoje,
      fim: pontos.at(-1)?.data ?? hoje,
      margem: 0,
      contas: [],
      eventos: [],
      incluirEstimativas: true,
    },
    saldoInicial: pontos[0]?.saldo ?? 0,
    fim: pontos.at(-1)?.data ?? hoje,
    margem: 0,
    eventos: [],
    pontos: pontos.map((point) => ({ ...point, porConta: {} })),
    ...patch,
  };
}

describe("monthTicks", () => {
  it("um rótulo por mês, em passo regular, sem repetir e sem cortar o último", () => {
    const ticks = monthTicks("2026-11-27", "2027-11-30", 8);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect([...ticks].sort()).toEqual(ticks);
    expect(ticks.length).toBeLessThanOrEqual(8);
    expect(ticks[0]?.slice(0, 7)).toBe("2026-11");
    expect(ticks.at(-1)).toBe("2027-11-30");

    const meses = ticks.map((tick) => tick.slice(0, 7));
    const passo = mesesDoIntervalo(meses[0]!, meses[1]!);
    for (let index = 0; index < meses.length; index += 1) {
      expect(meses[index]).toBe(addMonths(meses[0]!, passo * index));
    }
  });

  it("no mobile reduz a quantidade sem repetir mês", () => {
    const ticks = monthTicks("2026-11-01", "2027-11-30", 4);
    expect(ticks.length).toBeLessThanOrEqual(4);
    expect(new Set(ticks.map((tick) => tick.slice(0, 7))).size).toBe(
      ticks.length,
    );
    expect(ticks.at(-1)).toBe("2027-11-30");
  });

  it("cobre o horizonte curto sem sobra", () => {
    const ticks = monthTicks("2026-11-01", "2027-04-30", 8);
    expect(ticks).toEqual([
      "2026-11-30",
      "2026-12-31",
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
  });

  it("quando o horizonte termina antes do fim do mês usa o próprio fim", () => {
    expect(monthTicks("2026-11-15", "2026-11-20", 8)).toEqual(["2026-11-20"]);
  });
});

describe("rotuloDoHorizonte", () => {
  it("mostra o mês final, não a contagem de meses", () => {
    expect(rotuloDoHorizonte("2027-11-30")).toBe("até nov/2027");
    expect(rotuloDoHorizonte("2027-05-31")).toBe("até mai/2027");
  });

  it("não inventa rótulo com data inválida", () => {
    expect(rotuloDoHorizonte("")).toBe("até ");
    expect(rotuloDoHorizonte("2027-13-01")).toBe("até 2027-13-01");
  });
});

describe("contagemDeAjustes", () => {
  it("não conta nada no padrão", () => {
    expect(
      contagemDeAjustes({
        margem: 0,
        contasSelecionadas: 3,
        totalDeContas: 3,
      }),
    ).toBe(0);
  });

  it("conta margem e restrição de contas", () => {
    expect(
      contagemDeAjustes({
        margem: 50_000,
        contasSelecionadas: 3,
        totalDeContas: 3,
      }),
    ).toBe(1);
    expect(
      contagemDeAjustes({
        margem: 50_000,
        contasSelecionadas: 2,
        totalDeContas: 3,
      }),
    ).toBe(2);
  });

  it("com uma só conta, não trata seleção como ajuste", () => {
    expect(
      contagemDeAjustes({
        margem: 0,
        contasSelecionadas: 1,
        totalDeContas: 1,
      }),
    ).toBe(0);
  });
});

describe("contagemDeAlavancasAtivas", () => {
  it("conta zero, uma, duas e três", () => {
    expect(
      contagemDeAlavancasAtivas({
        compra: false,
        receita: false,
        reajuste: false,
      }),
    ).toBe(0);
    expect(
      contagemDeAlavancasAtivas({
        compra: true,
        receita: false,
        reajuste: false,
      }),
    ).toBe(1);
    expect(
      contagemDeAlavancasAtivas({
        compra: true,
        receita: true,
        reajuste: false,
      }),
    ).toBe(2);
    expect(
      contagemDeAlavancasAtivas({
        compra: true,
        receita: true,
        reajuste: true,
      }),
    ).toBe(3);
  });
});

describe("janelaDeZoom", () => {
  const pontos = [
    { data: "2026-11-01" },
    { data: "2026-12-01" },
    { data: "2027-02-01" },
    { data: "2027-06-01" },
  ];

  it("tudo mantém a série inteira", () => {
    expect(janelaDeZoom(pontos, "2026-11-01", null)).toBe(pontos);
  });

  it("90 dias corta o que está depois da janela", () => {
    const recorte = janelaDeZoom(pontos, "2026-11-01", 90);
    // Nov, dez e o início de fevereiro estão dentro de 90 dias de 01/11.
    expect(recorte.map((p) => p.data)).toEqual([
      "2026-11-01",
      "2026-12-01",
    ]);
  });

  it("quando o corte deixa menos de dois pontos, devolve tudo", () => {
    // Só jun/01 sobra em 180 dias: um ponto não desenha linha.
    expect(janelaDeZoom(pontos, "2027-05-01", 180)).toBe(pontos);
  });

  it("quando o corte não sobra ponto, devolve tudo", () => {
    expect(janelaDeZoom(pontos, "2030-01-01", 90)).toBe(pontos);
  });
});

describe("marcadoresDoGrafico", () => {
  const serie = [
    { data: "2026-11-01", pior: 500_000 },
    { data: "2026-12-10", pior: 120_000 },
    { data: "2027-01-05", pior: -30_000 },
    { data: "2027-02-10", pior: 400_000 },
  ];

  it("marca o menor saldo e a primeira data abaixo da margem", () => {
    const marcadores = marcadoresDoGrafico(
      serie,
      [
        { data: "2027-01-20", tipo: "entrada", valor: 900_000, descricao: "13º" },
        { data: "2027-02-10", tipo: "entrada", valor: 200_000, descricao: "Salário" },
      ],
      "2026-11-01",
      0,
    );
    // 05/01 é o menor saldo E a primeira data abaixo da margem: fica um só.
    expect(marcadores.map((m) => m.rotulo)).toEqual(["Menor saldo"]);
    expect(marcadores[0]?.data).toBe("2027-01-05");
  });

  it("não marca entradas: o gráfico não rotula salário", () => {
    const marcadores = marcadoresDoGrafico(
      serie,
      [{ data: "2027-01-20", tipo: "entrada", valor: 900_000, descricao: "13º" }],
      "2026-11-01",
      0,
    );
    expect(marcadores.some((m) => m.rotulo.includes("13º"))).toBe(false);
  });

  it("não repete rótulo na mesma data", () => {
    const marcadores = marcadoresDoGrafico(serie, [], "2026-11-01", 0);
    expect(new Set(marcadores.map((m) => m.data)).size).toBe(marcadores.length);
  });

  it("sem pontos futuros, não há marcador", () => {
    expect(marcadoresDoGrafico(serie, [], "2028-01-01", 0)).toEqual([]);
  });
});

describe("totalDeFluxo", () => {
  it("soma entradas, saídas e o líquido do período", () => {
    expect(
      totalDeFluxo([
        { entradas: 300_000, saidas: 250_000 },
        { entradas: 100_000, saidas: 200_000 },
      ]),
    ).toEqual({ entradas: 400_000, saidas: 450_000, liquido: -50_000 });
  });
});

describe("explicacaoDaCompra", () => {
  const visivel = (texto: string) => texto.replace(/\u00a0/g, " ");

  const caso = (patch: Partial<Parameters<typeof explicacaoDaCompra>[0]> = {}) =>
    explicacaoDaCompra({
      dataCompra: "2026-11-28",
      valorParcela: 35_000,
      parcelas: 10,
      menorSaldoSem: 19_835,
      menorDataSem: "2027-05-23",
      margem: 0,
      menorSaldoCom: -267_759,
      menorDataCom: "2027-08-28",
      primeiraFalta: { data: "2027-01-28", saldo: -355 },
      ...patch,
    });

  it("mostra a folga disponível, o rompimento e o ponto mais fundo", () => {
    const r = caso();
    expect(visivel(r.folga)).toContain("R$ 198,35");
    expect(visivel(r.folga)).toContain("23/05/2027");
    expect(visivel(r.folga)).toContain("folga disponível");

    // Não repete valor total nem contagem de parcelas que o usuário já digitou.
    expect(visivel(r.folga)).not.toContain("R$ 3.500,00");

    expect(visivel(r.rompimento ?? "")).toContain("10 parcelas de R$ 350,00");
    expect(visivel(r.rompimento ?? "")).toContain("28/01/2027");
    expect(visivel(r.rompimento ?? "")).toContain("R$ 0,00");

    expect(visivel(r.pior)).toContain("-R$ 2.677,59");
    expect(visivel(r.pior)).toContain("28/08/2027");
  });

  it("diz 'à vista' quando é uma parcela só", () => {
    const r = caso({ parcelas: 1, valorParcela: 350_000 });
    expect(visivel(r.rompimento ?? "")).toContain("à vista");
  });

  it("avisa quando o saldo já começa abaixo da margem", () => {
    const r = caso({ menorSaldoSem: -10_000 });
    expect(visivel(r.folga)).toContain("abaixo da margem");
  });

  it("omite o rompimento quando nada fura a margem", () => {
    const r = caso({
      menorSaldoSem: 500_000,
      menorSaldoCom: 300_000,
      primeiraFalta: null,
    });
    expect(r.rompimento).toBeNull();
  });

  it("usa a margem configurada no texto", () => {
    const r = caso({ margem: 50_000 });
    expect(visivel(r.rompimento ?? "")).toContain("R$ 500,00");
  });
});

describe("resumoDoTopo", () => {
  it("deriva saldo de hoje, menor saldo, fim e situação", () => {
    const resumo = resumoDoTopo(
      projecao([
        { data: "2026-11-27", saldo: 382_00 },
        { data: "2026-11-30", saldo: 50_00 },
        { data: "2026-12-31", saldo: 466_26 },
      ]),
    );
    expect(resumo.saldoHoje).toBe(382_00);
    expect(resumo.menor).toEqual({ saldo: 50_00, data: "2026-11-30" });
    expect(resumo.final).toEqual({ saldo: 466_26, mes: "2026-12" });
    expect(resumo.situacao).toBe("positivo");
  });

  it("marca atenção quando encosta na margem e negativo quando passa de zero", () => {
    const atencao = resumoDoTopo({
      ...projecao([
        { data: "2026-11-27", saldo: 100_00 },
        { data: "2026-12-31", saldo: 40_00 },
      ]),
      margem: 50_00,
    });
    expect(atencao.situacao).toBe("atencao");

    const negativo = resumoDoTopo(
      projecao([
        { data: "2026-11-27", saldo: 100_00 },
        { data: "2026-12-31", saldo: -40_00 },
      ]),
    );
    expect(negativo.situacao).toBe("negativo");
    expect(negativo.menor.saldo).toBe(-40_00);
  });
});

describe("rotuloDoEixo", () => {
  /** Troca NBSP por espaço só para comparar o texto visível. */
  const visivel = (valor: number) => rotuloDoEixo(valor).replace(/\u00a0/g, " ");

  it("cola o sinal no número, sem o vão do espaço não separável", () => {
    expect(visivel(-720_000)).toBe("-7,2 mil");
    // Versões de ICU discordam entre "72" e "72,0"; o eixo normaliza para "72".
    expect(visivel(-7_200)).toBe("-72");
    expect(visivel(1_265_37)).toBe("1,3 mil");
    expect(visivel(0)).toBe("0");
  });

  it("remove a casa decimal zerada, seja qual for o ICU", () => {
    // Versões de ICU discordam no rótulo por extenso ("1 mi" × "1 milhão"),
    // então o teste cobra só a normalização que é nossa: sem ",0" no fim.
    for (const valor of [-7_200, 456_789, 100_000_000, 1_000_000]) {
      expect(rotuloDoEixo(valor)).not.toMatch(/,0(\u00a0|$)/);
    }
  });

  it("conserva o vão antes de mil/milhão", () => {
    expect(visivel(-780_000)).toBe("-7,8 mil");
    expect(visivel(1_400_00)).toBe("1,4 mil");
  });

  it("não deixa espaço depois do sinal em nenhum caso", () => {
    for (const valor of [-720_000, -126_537, -1_000, 0, 80_000, 456_789]) {
      expect(rotuloDoEixo(valor)).not.toMatch(/^[-\u2212+][\s\u00a0]/);
    }
  });

  it("não deixa nenhum espaço removível no começo do rótulo", () => {
    // O Recharts apara espaços comuns no início do rótulo do eixo; NBSP fica.
    for (const valor of [-780_000, -340_000, 1_400_000]) {
      expect(rotuloDoEixo(valor)).not.toMatch(/^[\s]/);
    }
  });
});

describe("dominioComFolga", () => {
  it("dá respiro para a margem não ficar colada na borda", () => {
    const [baixo, alto] = dominioComFolga(0, 800_000, 0);
    expect(baixo).toBeLessThan(0);
    expect(alto).toBeGreaterThan(800_000);
  });

  it("inclui a margem quando ela fica acima de toda a série", () => {
    const [baixo, alto] = dominioComFolga(100_000, 200_000, 500_000);
    expect(baixo).toBeLessThanOrEqual(100_000);
    expect(alto).toBeGreaterThan(500_000);
  });

  it("inclui a margem quando ela fica abaixo de toda a série negativa", () => {
    const [baixo, alto] = dominioComFolga(-300_000, -100_000, 0);
    expect(baixo).toBeLessThan(-300_000);
    expect(alto).toBeGreaterThanOrEqual(0);
  });

  it("dá piso de folga para séries quase planas", () => {
    const [baixo, alto] = dominioComFolga(100, 100, 100);
    // Piso de amplitude de 1.000 centavos, 8% de folga de cada lado.
    expect(alto - baixo).toBeGreaterThanOrEqual(160);
    expect(baixo).toBeLessThan(100);
    expect(alto).toBeGreaterThan(100);
  });
});

describe("fraseDoAlerta", () => {
  it("diz que chega à margem sem ficar negativo, com 'hoje' quando é hoje", () => {
    const frase = texto(
      fraseDoAlerta({
        menor: { saldo: 0, data: "2026-11-27" },
        margem: 0,
        hoje: "2026-11-27",
      }),
    );
    expect(frase.startsWith("A partir de hoje, ")).toBe(true);
    expect(frase).toContain("chega a R$ 0,00");
    expect(frase).toContain("(hoje)");
    expect(frase).toContain("sem ficar negativo");
  });

  it("reaproveita período, menor saldo e recuperação", () => {
    const frase = texto(
      fraseDoAlerta({
        menor: { saldo: -6_800, data: "2026-11-27" },
        margem: 0,
        hoje: "2026-11-27",
        periodo: {
          inicio: "2026-11-27",
          fim: "2026-11-30",
          menorSaldo: -6_800,
          menorData: "2026-11-27",
        },
        recuperacao: { data: "2026-12-05", evento: { descricao: "Salário" } },
      }),
    );
    expect(frase.startsWith("A partir de hoje, ")).toBe(true);
    expect(frase).toContain("fica negativo");
    expect(frase).toContain("-R$ 68,00");
    expect(frase).toContain("Volta ao positivo em 05/12/2026 com Salário.");
  });

  it("quando nunca fica negativo, informa o menor saldo", () => {
    const frase = texto(
      fraseDoAlerta({
        menor: { saldo: 40_00, data: "2026-12-20" },
        margem: 0,
        hoje: "2026-11-27",
      }),
    );
    expect(frase).toContain("não fica negativo");
    expect(frase).toContain("R$ 40,00");
  });
});

describe("identidade da tabela mensal", () => {
  it("fecha com e sem liberação de orçamento", () => {
    const comLiberacao = fechamentoDoMes({
      saldoInicial: 100_000,
      entradas: 50_000,
      liberacoes: 20_000,
      saidas: 30_000,
      saldoFinal: 140_000,
    });
    expect(comLiberacao.fecha).toBe(true);
    expect(comLiberacao.diferenca).toBe(0);

    const semLiberacao = fechamentoDoMes({
      saldoInicial: 100_000,
      entradas: 50_000,
      liberacoes: 0,
      saidas: 30_000,
      saldoFinal: 120_000,
    });
    expect(semLiberacao.fecha).toBe(true);
  });

  it("aponta a diferença quando a linha não fecha", () => {
    const resultado = fechamentoDoMes({
      saldoInicial: 100_000,
      entradas: 0,
      liberacoes: 0,
      saidas: 0,
      saldoFinal: 90_000,
    });
    expect(resultado.fecha).toBe(false);
    expect(resultado.diferenca).toBe(-10_000);
  });
});

describe("diferenças mensais", () => {
  it("separa a diferença do mês da acumulada", () => {
    const diferencas = diferencasMensais([
      { mes: "2026-11", antes: { saldoFinal: 100_000 }, depois: { saldoFinal: 90_000 } },
      { mes: "2026-12", antes: { saldoFinal: 200_000 }, depois: { saldoFinal: 150_000 } },
      { mes: "2027-01", antes: { saldoFinal: 250_000 }, depois: { saldoFinal: 250_000 } },
    ]);
    expect(diferencas.map((item) => item.acumulada)).toEqual([
      -10_000, -50_000, 0,
    ]);
    expect(diferencas.map((item) => item.noMes)).toEqual([-10_000, -40_000, 50_000]);
  });
});

describe("fraseDoVeredito", () => {
  it("descreve uma melhora sem período negativo", () => {
    const frase = texto(
      fraseDoVeredito({
        serie: [
          { data: "2026-11-27", depois: 400_00 },
          { data: "2026-12-31", depois: 1_800_00 },
        ],
        menorDepois: { saldo: 400_00, data: "2026-11-27" },
        saldoFinalAntes: 40_000,
        saldoFinalDepois: 180_640,
      }),
    );
    expect(frase).toContain("termina R$ 1.406,40 acima do cenário atual");
    expect(frase).toContain("não fica negativo em nenhum mês");
  });

  it("descreve uma piora que cria período negativo", () => {
    const frase = texto(
      fraseDoVeredito({
        serie: [
          { data: "2026-11-27", depois: 400_00 },
          { data: "2027-04-10", depois: -32_000 },
        ],
        menorDepois: { saldo: -32_000, data: "2027-04-10" },
        saldoFinalAntes: 100_000,
        saldoFinalDepois: 60_000,
      }),
    );
    expect(frase).toContain("abaixo do cenário atual");
    expect(frase).toContain("fica negativo a partir de abr/27");
    expect(frase).toContain("menor saldo de -R$ 320,00");
  });

  it("reconhece resultado igual", () => {
    const frase = texto(
      fraseDoVeredito({
        serie: [{ data: "2026-11-27", depois: 100_00 }],
        menorDepois: { saldo: 100_00, data: "2026-11-27" },
        saldoFinalAntes: 100_00,
        saldoFinalDepois: 100_00,
      }),
    );
    expect(frase).toContain("termina igual ao cenário atual");
  });
});

describe("resumos das alavancas", () => {
  it("resume compra, aumento e reajuste", () => {
    expect(
      texto(resumoDaCompra({ valor: 350_000, parcelas: 21, destino: "Banco Inter" })),
    ).toBe("R$ 3.500,00 em 21x · Banco Inter");
    expect(
      texto(resumoDoAumento({ modo: "percentual", valor: 25, descricao: "salário" })),
    ).toBe("+25% em salário");
    expect(
      texto(
        resumoDoAumento({ modo: "valor", valor: 100_000, descricao: "Aluguel" }),
      ),
    ).toBe("+R$ 1.000,00 em Aluguel");
    expect(resumoDoReajuste({ percentual: 25, itens: 6 })).toBe("+25% em 6 itens");
    expect(resumoDoReajuste({ percentual: 10, itens: 1 })).toBe("+10% em 1 item");
  });

  it("desabilita item sem valor e rotula ocorrência única", () => {
    expect(descreverItemDoSimulador({ valorMensal: 0, ocorrencias: 3 })).toEqual({
      desabilitado: true,
      valor: "sem valor estimado",
    });
    const unico = descreverItemDoSimulador({
      valorMensal: 25_000,
      ocorrencias: 1,
    });
    expect(unico.desabilitado).toBe(false);
    expect(texto(unico.valor)).toBe("R$ 250,00 (1 ocorrência)");
    const mensal = descreverItemDoSimulador({
      valorMensal: 25_000,
      ocorrencias: 4,
    });
    expect(mensal.desabilitado).toBe(false);
    expect(texto(mensal.valor)).toBe("R$ 250,00/mês");
  });
});
