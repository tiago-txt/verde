import { describe, expect, it } from "vitest";
import {
  contaDaReserva,
  dataDoPrimeiroCiclo,
  dividirDataEmCiclo,
  fraseDoPeriodo,
  opcaoDeSobraVisivel,
  ordenarComSelecionadasPrimeiro,
  podeRealocar,
  previaDoCiclo,
  primeiroCicloDeHoje,
  resumoDaReserva,
  resumoDoBlocoCiclo,
  resumoDosGastos,
  rotuloDosGastos,
  temValorNaoPadrao,
} from "./budget-form-display";

// Data fixa: nenhum teste depende do relógio.
const HOJE = "2026-12-10";

describe("previaDoCiclo", () => {
  it("dia 1 é o mês de calendário", () => {
    expect(previaDoCiclo(1, HOJE)).toEqual({
      inicio: "2026-12-01",
      fim: "2026-12-31",
    });
  });

  it("dia 10 usa o ciclo do mês de hoje", () => {
    // O ciclo é o do mês informado, não o que contém a data: quem escolhe
    // dezembro quer o ciclo que começa em dezembro.
    expect(previaDoCiclo(10, HOJE)).toEqual({
      inicio: "2026-12-10",
      fim: "2027-01-09",
    });
  });

  it("vira o ano corretamente", () => {
    expect(previaDoCiclo(15, "2026-12-20")).toEqual({
      inicio: "2026-12-15",
      fim: "2027-01-14",
    });
  });

  it("dia 31 em fevereiro bissexto começa no dia 29", () => {
    // Mesma conta do motor: o dia é limitado ao último dia do mês.
    expect(previaDoCiclo(31, "2028-02-29")).toEqual({
      inicio: "2028-02-29",
      fim: "2028-03-30",
    });
  });

  it("dia 31 em fevereiro comum começa no dia 28", () => {
    expect(previaDoCiclo(31, "2027-02-15")).toEqual({
      inicio: "2027-02-28",
      fim: "2027-03-30",
    });
  });

  it("dia inválido cai no dia 1", () => {
    expect(previaDoCiclo(Number.NaN, HOJE)).toEqual(previaDoCiclo(1, HOJE));
    expect(previaDoCiclo(0, HOJE)).toEqual(previaDoCiclo(1, HOJE));
    expect(previaDoCiclo(40, HOJE)).toEqual(previaDoCiclo(31, HOJE));
  });

  it("é determinística para a mesma entrada", () => {
    expect(previaDoCiclo(10, HOJE)).toEqual(previaDoCiclo(10, HOJE));
  });
});

describe("dividirDataEmCiclo", () => {
  it("separa dia e mês sem criar formato novo", () => {
    expect(dividirDataEmCiclo("2026-12-10")).toEqual({
      diaFechamento: 10,
      dataInicio: "2026-12",
    });
  });

  it("funciona na virada do ano e no último dia do mês", () => {
    expect(dividirDataEmCiclo("2027-01-01")).toEqual({
      diaFechamento: 1,
      dataInicio: "2027-01",
    });
    expect(dividirDataEmCiclo("2026-12-31")).toEqual({
      diaFechamento: 31,
      dataInicio: "2026-12",
    });
  });
});

describe("dataDoPrimeiroCiclo", () => {
  it("dia 1 devolve o primeiro dia do mês", () => {
    expect(dataDoPrimeiroCiclo(1, "2026-12")).toBe("2026-12-01");
  });

  it("dia 10 devolve o dia 10 do mês", () => {
    expect(dataDoPrimeiroCiclo(10, "2026-12")).toBe("2026-12-10");
  });

  it("dia 31 em mês curto cai no último dia", () => {
    expect(dataDoPrimeiroCiclo(31, "2027-02")).toBe("2027-02-28");
    expect(dataDoPrimeiroCiclo(31, "2028-02")).toBe("2028-02-29");
  });

  it("dia 29 de fevereiro só existe em ano bissexto", () => {
    expect(dataDoPrimeiroCiclo(29, "2028-02")).toBe("2028-02-29");
    expect(dataDoPrimeiroCiclo(29, "2027-02")).toBe("2027-02-28");
  });

  it("aceita virada de ano", () => {
    expect(dataDoPrimeiroCiclo(31, "2026-12")).toBe("2026-12-31");
  });
});

describe("primeiroCicloDeHoje", () => {
  it("cria no ciclo do mês de hoje, dia 1", () => {
    expect(primeiroCicloDeHoje("2026-12-07")).toEqual({
      diaFechamento: 1,
      dataInicio: "2026-12",
    });
  });
});

describe("fraseDoPeriodo", () => {
  it("mensal, sem data final, mostra o ciclo do mês", () => {
    expect(
      fraseDoPeriodo({
        diaFechamento: 10,
        dataInicio: "2026-12",
        periodicidadeMeses: 1,
        dataFim: null,
      }),
    ).toBe("10/12/2026 a 09/01/2027 · repete todo dia 10");
  });

  it("dia 1 mostra o mês de calendário", () => {
    expect(
      fraseDoPeriodo({
        diaFechamento: 1,
        dataInicio: "2026-12",
        periodicidadeMeses: 1,
        dataFim: null,
      }),
    ).toBe("01/12/2026 a 31/12/2026 · repete todo dia 1");
  });

  it("periodicidade 3 descreve a repetição", () => {
    expect(
      fraseDoPeriodo({
        diaFechamento: 10,
        dataInicio: "2026-12",
        periodicidadeMeses: 3,
        dataFim: null,
      }),
    ).toBe("10/12/2026 a 09/01/2027 · a cada 3 meses, todo dia 10");
  });

  it("periodicidade 12 continua sendo um ciclo", () => {
    expect(
      fraseDoPeriodo({
        diaFechamento: 10,
        dataInicio: "2027-01",
        periodicidadeMeses: 12,
        dataFim: null,
      }),
    ).toBe("10/01/2027 a 09/02/2027 · a cada 12 meses, todo dia 10");
  });

  it("com data final, o fim é o último dia do último ciclo", () => {
    expect(
      fraseDoPeriodo({
        diaFechamento: 10,
        dataInicio: "2026-12",
        periodicidadeMeses: 1,
        dataFim: "2027-03",
      }),
    ).toBe("10/12/2026 a 09/04/2027 · repete todo dia 10");
  });

  it("maio de 2027 mostra maio, nunca dezembro", () => {
    // Regressão do "Maio 2027 + Ciclo atual: 01/12 a 31/12".
    const frase = fraseDoPeriodo({
      diaFechamento: 1,
      dataInicio: "2027-05",
      periodicidadeMeses: 1,
      dataFim: null,
    });
    expect(frase).toContain("01/05/2027");
    expect(frase).not.toContain("12/2026");
  });
});

describe("rotuloDosGastos", () => {
  it("traduz as origens para a linguagem do formulário", () => {
    expect(rotuloDosGastos("todas")).toBe("Conta e cartão");
    expect(rotuloDosGastos("cartao")).toBe("Só cartão");
    expect(rotuloDosGastos("contas")).toBe("Só contas");
  });
});

describe("resumoDoBlocoCiclo", () => {
  it("sem cartão mostra só a repetição", () => {
    expect(resumoDoBlocoCiclo({ repete: "Mensal", cartaoNome: null })).toBe(
      "Mensal",
    );
  });

  it("com cartão diz de quem é o fechamento", () => {
    expect(resumoDoBlocoCiclo({ repete: "Mensal", cartaoNome: "Nu" })).toBe(
      "Mensal · fechamento do Nu",
    );
  });
});

describe("resumoDosGastos", () => {
  it("repete a opção escolhida", () => {
    expect(resumoDosGastos("todas")).toBe("Conta e cartão");
    expect(resumoDosGastos("cartao")).toBe("Só cartão");
  });
});

describe("resumoDaReserva", () => {
  const base = {
    contaNome: "Conta Salário",
    antecedenciaCiclos: 0,
    sobraPolicy: "liberar" as const,
    sobraDestinoNome: null,
    sobraApenasAoFechar: false,
  };

  it("descreve sobra liberada e reserva na conta", () => {
    expect(resumoDaReserva(base)).toBe("Sobra liberada · reserva em Conta Salário");
  });

  it("sem conta escolhida usa 'conta principal'", () => {
    expect(resumoDaReserva({ ...base, contaNome: null })).toContain(
      "reserva em conta principal",
    );
  });

  it("com antecedência diz o que muda", () => {
    expect(resumoDaReserva({ ...base, antecedenciaCiclos: 1 })).toContain(
      "reserva com 1 ciclo de antecedência",
    );
  });

  it("nomeia o destino quando rola ou realoca", () => {
    expect(resumoDaReserva({ ...base, sobraPolicy: "rolar" })).toContain(
      "Sobra para o próximo ciclo",
    );
    expect(
      resumoDaReserva({
        ...base,
        sobraPolicy: "realocar",
        sobraDestinoNome: "Lazer",
      }),
    ).toContain("Sobra para Lazer");
  });

  it("avisa quando espera o fechamento", () => {
    expect(resumoDaReserva({ ...base, sobraApenasAoFechar: true })).toContain(
      "espera fechamento",
    );
  });
});

describe("opcaoDeSobraVisivel", () => {
  it("destino só aparece ao passar para outro orçamento", () => {
    expect(opcaoDeSobraVisivel("realocar").destino).toBe(true);
    expect(opcaoDeSobraVisivel("liberar").destino).toBe(false);
    expect(opcaoDeSobraVisivel("rolar").destino).toBe(false);
    expect(opcaoDeSobraVisivel(undefined).destino).toBe(false);
  });

  it("esperar fechamento fica disponível em qualquer modo", () => {
    // Esconder o switch fora de "liberar" impediria desligar um ajuste que já
    // vem ligado (todos os três orçamentos do dono têm sobraApenasAoFechar).
    expect(opcaoDeSobraVisivel("liberar").esperarFechamento).toBe(true);
    expect(opcaoDeSobraVisivel(undefined).esperarFechamento).toBe(true);
    expect(opcaoDeSobraVisivel("rolar").esperarFechamento).toBe(true);
    expect(opcaoDeSobraVisivel("realocar").esperarFechamento).toBe(true);
  });
});

describe("temValorNaoPadrao", () => {
  const padrao = {
    periodicidadeMeses: 1,
    cartaoId: null,
    origens: "todas" as const,
    contaId: "conta-1",
    contaPadraoId: "conta-1",
    antecedenciaCiclos: 0,
    sobraPolicy: "liberar" as const,
    sobraDestinoBudgetId: null,
    sobraApenasAoFechar: false,
    dataInicio: "2026-12",
    ciclo: "2026-12",
    dataFim: null,
  };

  it("tudo no padrão não abre Mais opções", () => {
    expect(temValorNaoPadrao(padrao)).toBe(false);
  });

  it("cada desvio abre Mais opções", () => {
    expect(temValorNaoPadrao({ ...padrao, periodicidadeMeses: 2 })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, cartaoId: "cartao-1" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, origens: "cartao" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, contaId: "outra" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, antecedenciaCiclos: 1 })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, sobraPolicy: "rolar" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, sobraDestinoBudgetId: "x" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, sobraApenasAoFechar: true })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, dataInicio: "2027-01" })).toBe(true);
    expect(temValorNaoPadrao({ ...padrao, dataFim: "2027-06" })).toBe(true);
  });
});

describe("contaDaReserva", () => {
  const contas = [
    { id: "a", nome: "Antiga", cor: "x", icone: "Wallet", arquivada: true },
    { id: "b", nome: "Conta Salário", cor: "y", icone: "Wallet", arquivada: false },
  ];

  it("usa a conta escolhida", () => {
    expect(contaDaReserva("a", "b", contas)?.id).toBe("a");
  });

  it("sem escolha cai na conta padrão, que é a que a action usa", () => {
    // A action grava `contaId ?? conta padrão`; o campo precisa mostrar o
    // mesmo nome, senão a reserva parece órfã.
    expect(contaDaReserva(null, "b", contas)?.nome).toBe("Conta Salário");
  });

  it("sem padrão usa a primeira ativa, nunca a arquivada", () => {
    expect(contaDaReserva(null, null, contas)?.id).toBe("b");
  });

  it("sem contas devolve null", () => {
    expect(contaDaReserva(null, null, [])).toBeNull();
  });

  it("id desconhecido (conta apagada) não quebra: segue para o padrão", () => {
    expect(contaDaReserva("sumiu", "b", contas)?.id).toBe("b");
  });
});

describe("podeRealocar", () => {
  it("só passa para outro orçamento quando existe outro", () => {
    expect(podeRealocar(0)).toBe(false);
    expect(podeRealocar(1)).toBe(true);
  });
});

describe("ordenarComSelecionadasPrimeiro", () => {
  const item = (id: string) => ({ categoria: { id } });

  it("sem seleção mantém a ordem original", () => {
    const itens = [item("a"), item("b"), item("c")];
    expect(ordenarComSelecionadasPrimeiro(itens, [])).toEqual(itens);
  });

  it("sobe as selecionadas mantendo a ordem entre elas", () => {
    const itens = [item("a"), item("b"), item("c"), item("d")];
    const r = ordenarComSelecionadasPrimeiro(itens, ["c", "a"]);
    expect(r.map((x) => x.categoria.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("não duplica nem perde itens", () => {
    const itens = [item("a"), item("b")];
    const r = ordenarComSelecionadasPrimeiro(itens, ["b"]);
    expect(r).toHaveLength(2);
    expect(new Set(r.map((x) => x.categoria.id)).size).toBe(2);
  });
});
