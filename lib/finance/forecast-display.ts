import { addDaysISO, addMonths, monthRange } from "@/lib/dates";
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatMonthShort,
  MONTHS_SHORT,
} from "@/lib/format";
import type { ForecastMonth, ForecastProjection } from "./forecast";

/**
 * Derivações de APRESENTAÇÃO da Previsão de saldo.
 *
 * Nada aqui calcula saldo, fatura ou orçamento: todas as funções recebem a
 * série e os resumos já calculados por `lib/finance/forecast.ts` e apenas
 * transformam esses números em rótulos, marcas de eixo e frases. Funções puras,
 * sem relógio global e sem React.
 */

/** Quantas alavancas do simulador estão ativas. */
export function contagemDeAlavancasAtivas(ativas: {
  compra: boolean;
  receita: boolean;
  reajuste: boolean;
}): number {
  return Number(ativas.compra) + Number(ativas.receita) + Number(ativas.reajuste);
}

export type ExplicacaoDaCompra = {
  /** Data da compra escolhida. */
  dataCompra: string;
  /** Valor de cada parcela. */
  valorParcela: number;
  parcelas: number;
  /** Menor saldo sem a compra e a data dele. */
  menorSaldoSem: number;
  menorDataSem: string;
  /** Margem configurada. */
  margem: number;
  /** Menor saldo com a compra e a data dele. */
  menorSaldoCom: number;
  menorDataCom: string;
  /** Primeira data em que o saldo fica abaixo da margem, com a compra. */
  primeiraFalta: { data: string; saldo: number } | null;
};

/**
 * Explica o efeito de uma compra parcelada em três parágrafos:
 *
 *  1. onde fica o menor saldo SEM a compra (a folga que existe hoje);
 *  2. a partir de quando a compra passa a furar a margem;
 *  3. onde fica o ponto mais fundo e quanto falta, com a data de início.
 *
 * Nada é recalculado aqui: só formata números já calculados pela projeção.
 */
export function explicacaoDaCompra(entrada: ExplicacaoDaCompra): {
  folga: string;
  rompimento: string | null;
  pior: string;
} {
  const limite =
    entrada.margem === 0
      ? "R$ 0,00"
      : formatCurrency(entrada.margem);

  const folga =
    entrada.menorSaldoSem < entrada.margem
      ? `Sem a compra, o saldo já chega a ${formatCurrency(entrada.menorSaldoSem)} em ${formatDate(entrada.menorDataSem)}, abaixo da margem de ${limite}.`
      : `Sem a compra, o seu menor saldo é ${formatCurrency(entrada.menorSaldoSem)} em ${formatDate(entrada.menorDataSem)} — essa é a folga disponível.`;

  const rompimento = entrada.primeiraFalta
    ? `Com ${entrada.parcelas > 1 ? `${entrada.parcelas} parcelas de ${formatCurrency(entrada.valorParcela)}` : "o valor à vista"}, o saldo passa a ficar abaixo da margem de ${limite} em ${formatDate(entrada.primeiraFalta.data)}, com ${formatCurrency(entrada.primeiraFalta.saldo)}.`
    : null;

  const pior = `O ponto mais fundo é ${formatCurrency(entrada.menorSaldoCom)} em ${formatDate(entrada.menorDataCom)}.`;

  return { folga, rompimento, pior };
}

/** Prefixo único de tudo que olha para a frente a partir de hoje. */
export const PREFIXO_DA_FRENTE = "A partir de hoje, ";

/**
 * Rótulo do horizonte pelo mês final, não pela contagem de meses:
 * `até nov/2027`. Deixa claro até onde a previsão vai.
 */
export function rotuloDoHorizonte(fimISO: string): string {
  const [ano, mes] = fimISO.slice(0, 7).split("-").map(Number);
  if (!ano || !mes || mes < 1 || mes > 12) return `até ${fimISO}`;
  return `até ${MONTHS_SHORT[mes - 1]}/${ano}`;
}

/**
 * Quantos ajustes estão fora do padrão, para o contador do botão "Ajustes".
 * Margem acima de zero conta 1; restringir as contas conta 1. Uma só conta
 * não é um ajuste.
 */
export function contagemDeAjustes(entrada: {
  margem: number;
  contasSelecionadas: number;
  totalDeContas: number;
}): number {
  let total = 0;
  if (entrada.margem > 0) total += 1;
  if (
    entrada.totalDeContas > 1 &&
    entrada.contasSelecionadas < entrada.totalDeContas
  ) {
    total += 1;
  }
  return total;
}

/**
 * Rótulo do eixo Y em "R$ X mil", com o sinal colado no número.
 *
 * O `Intl` usa espaço não separável (U+00A0) entre o sinal e o valor, e no
 * `compact` sobra um vão depois do "-" (`"- 7,2 mil"`). Aqui o sinal é
 * recolado: `"-7,2 mil"`.
 */
export function rotuloDoEixo(valorCentavos: number): string {
  // O Intl usa espaço não separável entre o sinal e o número, e o Recharts
  // colapsa espaços normais no início do rótulo ("-7,8mil"). Por isso:
  // 1) troca todo espaço por NBSP (preserva o vão antes de "mil");
  // 2) cola o sinal no número usando o próprio NBSP já existente;
  // 3) remove a casa decimal zerada (versões de ICU discordam: umas mostram
  //    "72", outras "72,0" — o eixo prefere "72" nos dois casos).
  return formatCurrencyCompact(valorCentavos)
    .replace("R$", "")
    .replace(/[\s\u00a0]+/g, "\u00a0")
    .trim()
    .replace(/^([-\u2212+])\u00a0+/, "$1")
    .replace(/,0(?=\u00a0|$)/, "");
}

/**
 * Domínio do eixo Y com folga, para a margem de segurança e os extremos não
 * ficarem colados na borda. A folga é proporcional à amplitude da série, com
 * um piso para séries quase planas.
 *
 * Não arredonda nem ancora no zero: quem manda é a série real. Só garante que
 * a margem caiba dentro do desenho com respiro acima e abaixo.
 */
export function dominioComFolga(
  min: number,
  max: number,
  margem: number,
): [number, number] {
  const base = Math.min(min, max, margem);
  const topo = Math.max(min, max, margem);
  const amplitude = Math.max(topo - base, Math.abs(topo) * 0.02, 1_000);
  const folga = amplitude * 0.08;
  return [Math.floor(base - folga), Math.ceil(topo + folga)];
}

/**
 * Datas do eixo X: o último dia de cada mês escolhido, em passo regular de
 * meses. Os pontos caem em datas que já existem na série (fim de mês ou o
 * próprio fim do horizonte), então nenhum rótulo fica sem dado embaixo.
 */
export function monthTicks(
  inicioISO: string,
  fimISO: string,
  maxTicks: number,
): string[] {
  const limite = Math.max(1, Math.trunc(maxTicks));
  const ultimoMes = fimISO.slice(0, 7);
  const meses: string[] = [];
  for (
    let mes = inicioISO.slice(0, 7);
    mes <= ultimoMes;
    mes = addMonths(mes, 1)
  ) {
    meses.push(mes);
  }
  if (meses.length === 0) return [];

  const pontos = meses.map((mes) => {
    const fimDoMes = monthRange(mes).end;
    return fimDoMes <= fimISO ? fimDoMes : fimISO;
  });
  if (meses.length === 1) return pontos;

  // Passo que divide o intervalo por igual: o primeiro e o último mês sempre
  // entram e nenhum rótulo repete.
  const intervalos = meses.length - 1;
  let passo = intervalos;
  for (let candidato = 1; candidato < intervalos; candidato += 1) {
    if (
      intervalos % candidato === 0 &&
      intervalos / candidato + 1 <= limite
    ) {
      passo = candidato;
      break;
    }
  }

  const ticks: string[] = [];
  for (let indice = 0; indice < pontos.length; indice += passo) {
    ticks.push(pontos[indice] as string);
  }
  const ultimo = pontos.at(-1);
  if (ultimo && ticks.at(-1) !== ultimo) ticks.push(ultimo);
  return ticks;
}

export type ResumoDoTopo = {
  saldoHoje: number;
  menor: { saldo: number; data: string };
  final: { saldo: number; mes: string };
  situacao: "positivo" | "atencao" | "negativo";
};

/**
 * Os quatro cartões de resposta, a partir da série já projetada. O menor saldo
 * considera só de hoje para frente (a série já começa em hoje).
 */
export function resumoDoTopo(projection: ForecastProjection): ResumoDoTopo {
  const hoje = projection.entrada.hoje;
  const pontos = projection.pontos.filter((point) => point.data >= hoje);
  const serie = pontos.length > 0 ? pontos : projection.pontos;

  const menor = serie.reduce(
    (minimo, point) => (point.saldo < minimo.saldo ? point : minimo),
    serie[0] ?? { data: hoje, saldo: projection.saldoInicial, porConta: {} },
  );
  const ultimo = serie.at(-1) ?? menor;
  const negativo = serie.some((point) => point.saldo < 0);
  const abaixoDaMargem = serie.some((point) => point.saldo < projection.margem);

  return {
    saldoHoje: projection.saldoInicial,
    menor: { saldo: menor.saldo, data: menor.data },
    final: { saldo: ultimo.saldo, mes: ultimo.data.slice(0, 7) },
    situacao: negativo ? "negativo" : abaixoDaMargem ? "atencao" : "positivo",
  };
}

function dataPorExtenso(data: string, hoje: string): string {
  return data === hoje ? `${formatDate(data)} (hoje)` : formatDate(data);
}

function valorDaMargem(margem: number): string {
  return margem === 0 ? "R$ 0,00" : formatCurrency(margem);
}

export type EntradaDaFraseDoAlerta = {
  menor: { saldo: number; data: string };
  margem: number;
  hoje: string;
  periodo?: { inicio: string; fim: string; menorSaldo: number; menorData: string } | null;
  recuperacao?: { data: string; evento: { descricao: string } } | null;
};

/**
 * Uma frase para o alerta, sempre olhando de hoje para frente.
 *
 * - saldo toca a margem: "chega a R$ 0,00 em 26/11 (hoje), sem ficar negativo";
 * - fica abaixo da margem: período, menor saldo e recuperação já calculados;
 * - nunca chega perto: diz que não fica negativo e informa o menor saldo.
 */
export function fraseDoAlerta(entrada: EntradaDaFraseDoAlerta): string {
  const { menor, margem, hoje, periodo, recuperacao } = entrada;
  const limite = valorDaMargem(margem);

  if (menor.saldo > margem) {
    const quando = dataPorExtenso(menor.data, hoje);
    return margem === 0
      ? `${PREFIXO_DA_FRENTE}seu saldo não fica negativo; o menor saldo é ${formatCurrency(menor.saldo)} em ${quando}.`
      : `${PREFIXO_DA_FRENTE}seu saldo não fica abaixo da margem de ${limite}; o menor saldo é ${formatCurrency(menor.saldo)} em ${quando}.`;
  }

  if (menor.saldo === margem) {
    return `${PREFIXO_DA_FRENTE}seu saldo chega a ${formatCurrency(menor.saldo)} em ${dataPorExtenso(menor.data, hoje)}, sem ficar negativo.`;
  }

  const inicio = periodo?.inicio ?? menor.data;
  const fim = periodo?.fim ?? menor.data;
  const menorSaldo = periodo?.menorSaldo ?? menor.saldo;
  const menorData = periodo?.menorData ?? menor.data;
  const intervalo =
    inicio === fim
      ? `em ${dataPorExtenso(inicio, hoje)}`
      : `entre ${dataPorExtenso(inicio, hoje)} e ${formatDate(fim)}`;
  const cabeca =
    margem === 0
      ? `${PREFIXO_DA_FRENTE}seu saldo fica negativo ${intervalo}`
      : `${PREFIXO_DA_FRENTE}seu saldo fica abaixo da margem de ${limite} ${intervalo}`;
  const cauda = `, com o menor saldo de ${formatCurrency(menorSaldo)} em ${dataPorExtenso(menorData, hoje)}`;

  if (recuperacao) {
    return `${cabeca}${cauda}. Volta ao positivo em ${formatDate(recuperacao.data)} com ${recuperacao.evento.descricao}.`;
  }
  return `${cabeca}${cauda} e sem previsão de recuperação no horizonte.`;
}

/**
 * Janela de zoom do gráfico: mantém os pontos entre `dias` a partir de hoje.
 * `null` significa "tudo" (sem corte).
 */
export function janelaDeZoom<T extends { data: string }>(
  pontos: T[],
  hoje: string,
  dias: 90 | 180 | null,
): T[] {
  if (dias === null) return pontos;
  const limite = addDaysISO(hoje, dias);
  const recortado = pontos.filter(
    (point) => point.data >= hoje && point.data <= limite,
  );
  // Um ponto só não desenha linha: nesse caso, mantém a série inteira para o
  // usuário não ficar com um gráfico vazio.
  return recortado.length > 1 ? recortado : pontos;
}

export type MarcadorDoGrafico = {
  data: string;
  saldo: number;
  rotulo: string;
};

/**
 * Marcadores rotulados a partir da série já calculada:
 *  - menor saldo a partir de hoje;
 *  - primeira data abaixo da margem.
 *
 * Não marca entradas: rotular "Salário + Plantões" no meio da curva polui sem
 * responder nada que o eixo já não diga.
 */
export function marcadoresDoGrafico(
  pontos: { data: string; pior: number }[],
  _eventos: { data: string; tipo: string; valor: number; descricao: string }[],
  hoje: string,
  margem: number,
): MarcadorDoGrafico[] {
  const futuros = pontos.filter((point) => point.data >= hoje);
  if (futuros.length === 0) return [];
  const marcadores: MarcadorDoGrafico[] = [];

  const menor = futuros.reduce((minimo, point) =>
    point.pior < minimo.pior ? point : minimo,
  );
  marcadores.push({
    data: menor.data,
    saldo: menor.pior,
    rotulo: "Menor saldo",
  });

  const primeiraAbaixo = futuros.find((point) => point.pior < margem);
  if (primeiraAbaixo) {
    marcadores.push({
      data: primeiraAbaixo.data,
      saldo: primeiraAbaixo.pior,
      rotulo: "Abaixo da margem",
    });
  }

  // Sem dois rótulos na mesma data.
  const vistos = new Set<string>();
  return marcadores.filter((marcador) => {
    if (vistos.has(marcador.data)) return false;
    vistos.add(marcador.data);
    return true;
  });
}

export type TotalDeFluxo = {
  entradas: number;
  saidas: number;
  /** Entradas − saídas no período somado. */
  liquido: number;
};

/** Soma entradas e saídas de um conjunto de resumos mensais. */
export function totalDeFluxo(
  meses: { entradas: number; saidas: number }[],
): TotalDeFluxo {
  const entradas = meses.reduce((total, mes) => total + mes.entradas, 0);
  const saidas = meses.reduce((total, mes) => total + mes.saidas, 0);
  return { entradas, saidas, liquido: entradas - saidas };
}

/**
 * Identidade da linha da tabela mensal:
 * Inicial + Entradas + Liberações − Saídas = Final.
 */
export function fechamentoDoMes(
  mes: Pick<
    ForecastMonth,
    "saldoInicial" | "entradas" | "liberacoes" | "saidas" | "saldoFinal"
  >,
): { calculado: number; fecha: boolean; diferenca: number } {
  const calculado =
    mes.saldoInicial + mes.entradas + (mes.liberacoes ?? 0) - mes.saidas;
  return {
    calculado,
    fecha: calculado === mes.saldoFinal,
    diferenca: mes.saldoFinal - calculado,
  };
}

export type DiferencaMensal = {
  mes: string;
  /** Diferença acumulada até este mês (depois − antes). */
  acumulada: number;
  /** Diferença criada neste mês (acumulada do mês − a do mês anterior). */
  noMes: number;
};

/** Separa a diferença acumulada da diferença que nasceu em cada mês. */
export function diferencasMensais(
  meses: {
    mes: string;
    antes: { saldoFinal: number };
    depois: { saldoFinal: number };
  }[],
): DiferencaMensal[] {
  return meses.map((mes, indice) => {
    const acumulada = mes.depois.saldoFinal - mes.antes.saldoFinal;
    const anterior =
      indice > 0
        ? meses[indice - 1]!.depois.saldoFinal -
          meses[indice - 1]!.antes.saldoFinal
        : 0;
    return { mes: mes.mes, acumulada, noMes: acumulada - anterior };
  });
}

export type EntradaDoVeredito = {
  serie: { data: string; depois: number }[];
  menorDepois: { saldo: number; data: string };
  saldoFinalAntes: number;
  saldoFinalDepois: number;
};

/** Frase-veredito do resultado da simulação. */
export function fraseDoVeredito(
  resultado: EntradaDoVeredito,
  margem = 0,
): string {
  const diferenca = resultado.saldoFinalDepois - resultado.saldoFinalAntes;
  const comparacao =
    diferenca > 0
      ? `termina ${formatCurrency(diferenca)} acima do cenário atual`
      : diferenca < 0
        ? `termina ${formatCurrency(Math.abs(diferenca))} abaixo do cenário atual`
        : "termina igual ao cenário atual";

  const primeiroNegativo = resultado.serie.find(
    (point) => point.depois < margem,
  );
  const desfecho = primeiroNegativo
    ? `e fica negativo a partir de ${formatMonthShort(primeiroNegativo.data.slice(0, 7))}, com menor saldo de ${formatCurrency(resultado.menorDepois.saldo)}`
    : "e não fica negativo em nenhum mês";

  return `Com a simulação você ${comparacao} ${desfecho}.`;
}

/** Resumo curto de cada alavanca quando o cartão está recolhido. */
export function resumoDaCompra(entrada: {
  valor: number;
  parcelas: number;
  destino: string;
}): string {
  const parcelas = Math.max(1, Math.trunc(entrada.parcelas));
  return `${formatCurrency(entrada.valor)} em ${parcelas}x · ${entrada.destino}`;
}

export function resumoDoAumento(entrada: {
  modo: "valor" | "percentual";
  valor: number;
  descricao: string;
}): string {
  const aumento =
    entrada.modo === "percentual"
      ? `${entrada.valor}%`
      : formatCurrency(entrada.valor);
  return `+${aumento} em ${entrada.descricao}`;
}

export function resumoDoReajuste(entrada: {
  percentual: number;
  itens: number;
}): string {
  const itens = Math.max(0, Math.trunc(entrada.itens));
  return `+${entrada.percentual}% em ${itens} ${itens === 1 ? "item" : "itens"}`;
}

/** Item do reajuste: valor mensal, ocorrência única ou desabilitado. */
export function descreverItemDoSimulador(item: {
  valorMensal: number;
  ocorrencias: number;
}): { desabilitado: boolean; valor: string } {
  if (item.valorMensal <= 0) {
    return { desabilitado: true, valor: "sem valor estimado" };
  }
  if (item.ocorrencias === 1) {
    return {
      desabilitado: false,
      valor: `${formatCurrency(item.valorMensal)} (1 ocorrência)`,
    };
  }
  return { desabilitado: false, valor: `${formatCurrency(item.valorMensal)}/mês` };
}
