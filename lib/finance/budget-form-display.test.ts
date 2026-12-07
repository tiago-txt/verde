import { describe, expect, it } from "vitest";
import {
  alternarCartao,
  cartaoInicialAberto,
  cartoesComAjuste,
  opcaoDeSobraVisivel,
  podeRealocar,
  previaDoCiclo,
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

  it("dia 10 mostra o ciclo que contém hoje", () => {
    expect(previaDoCiclo(10, HOJE)).toEqual({
      inicio: "2026-12-10",
      fim: "2027-01-09",
    });
  });

  it("antes do dia de fechamento pertence ao ciclo anterior", () => {
    expect(previaDoCiclo(10, "2026-12-09")).toEqual({
      inicio: "2026-11-10",
      fim: "2026-12-09",
    });
  });

  it("vira o ano corretamente", () => {
    expect(previaDoCiclo(15, "2026-12-20")).toEqual({
      inicio: "2026-12-15",
      fim: "2027-01-14",
    });
  });

  it("dia 31 em fevereiro bissexto começa no dia 29", () => {
    // A prévia usa a mesma conta do motor: o fechamento é limitado ao último
    // dia de cada mês, então o dia 29 é o início do ciclo de fevereiro.
    expect(previaDoCiclo(31, "2028-02-29")).toEqual({
      inicio: "2028-02-29",
      fim: "2028-03-30",
    });
  });

  it("dia 31 em fevereiro comum começa no dia 28", () => {
    // Antes do fechamento (dia 31 limitado a 28) ainda estamos no ciclo que
    // começou em 31/01 e termina em 27/02.
    expect(previaDoCiclo(31, "2027-02-15")).toEqual({
      inicio: "2027-01-31",
      fim: "2027-02-27",
    });
    expect(previaDoCiclo(31, "2027-03-01")).toEqual({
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

describe("cartoesComAjuste", () => {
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
  };

  it("tudo no padrão não marca nenhum cartão", () => {
    expect(cartoesComAjuste(padrao)).toEqual([]);
    expect(cartaoInicialAberto(padrao)).toBeNull();
  });

  it("marca o cartão de cada ajuste, na ordem da tela", () => {
    expect(cartoesComAjuste({ ...padrao, periodicidadeMeses: 2 })).toEqual([
      "ciclo",
    ]);
    expect(cartoesComAjuste({ ...padrao, origens: "cartao" })).toEqual([
      "gastos",
    ]);
    expect(cartoesComAjuste({ ...padrao, sobraPolicy: "rolar" })).toEqual([
      "reserva",
    ]);
    expect(
      cartoesComAjuste({ ...padrao, cartaoId: "nu", sobraApenasAoFechar: true }),
    ).toEqual(["ciclo", "reserva"]);
  });

  it("abre o primeiro cartão com ajuste", () => {
    expect(
      cartaoInicialAberto({ ...padrao, origens: "contas", sobraPolicy: "rolar" }),
    ).toBe("gastos");
    expect(cartaoInicialAberto({ ...padrao, sobraPolicy: "rolar" })).toBe(
      "reserva",
    );
  });
});

describe("alternarCartao", () => {
  it("abre o escolhido e fecha o anterior", () => {
    expect(alternarCartao(null, "gastos")).toBe("gastos");
    expect(alternarCartao("ciclo", "gastos")).toBe("gastos");
  });

  it("clicar no que está aberto fecha", () => {
    expect(alternarCartao("gastos", "gastos")).toBeNull();
  });
});

describe("podeRealocar", () => {
  it("só passa para outro orçamento quando existe outro", () => {
    expect(podeRealocar(0)).toBe(false);
    expect(podeRealocar(1)).toBe(true);
  });
});
