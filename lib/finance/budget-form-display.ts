import type { BudgetOrigin, BudgetSobraPolicy } from "@/lib/db/schema";
import { formatDate } from "@/lib/format";
import { intervaloDoCiclo } from "./budgets";

/**
 * Apresentação do formulário de orçamento. Nada aqui calcula limite, reserva ou
 * sobra: só escolhe texto e decide o que mostrar. As funções recebem os dados
 * já resolvidos pelo chamador e nunca leem relógio.
 */

export type PreviaDoCiclo = { inicio: string; fim: string };

/**
 * Intervalo do ciclo que contém `hoje` para quem fecha no dia `diaInicio`.
 * Reaproveita `cicloDaData`/`intervaloDoCiclo`, então a prévia mostra
 * exatamente o ciclo que o motor usa — inclusive dia 31 em mês curto.
 */
export function previaDoCiclo(
  diaInicio: number,
  hoje: string,
): PreviaDoCiclo {
  return intervaloDoCiclo(hoje.slice(0, 7), diaInicio);
}

/**
 * Primeiro dia do ciclo de um mês (`YYYY-MM`). É o valor padrão do campo de
 * data ao criar e a data exibida ao editar: um dia de fechamento + um mês já
 * descrevem o ciclo inteiro.
 *
 * Reaproveita `intervaloDoCiclo`, então dia 31 em mês curto cai no último dia
 * (fevereiro → 28/29) exatamente como o motor faz.
 */
export function dataDoPrimeiroCiclo(
  diaFechamento: number,
  dataInicio: string,
): string {
  return intervaloDoCiclo(dataInicio, diaFechamento).inicio;
}

/**
 * Separa uma data (`YYYY-MM-DD`) no par que o banco guarda: o dia vira
 * `diaFechamento` e o mês vira `dataInicio`. Nenhum formato novo é criado.
 */
export function dividirDataEmCiclo(dataISO: string): {
  diaFechamento: number;
  dataInicio: string;
} {
  return {
    diaFechamento: Number(dataISO.slice(8, 10)) || 1,
    dataInicio: dataISO.slice(0, 7),
  };
}

/** Data de hoje no ciclo padrão de quem fecha no dia 1 (1º dia do mês). */
export function primeiroCicloDeHoje(hoje: string): {
  diaFechamento: number;
  dataInicio: string;
} {
  return { diaFechamento: 1, dataInicio: hoje.slice(0, 7) };
}

/**
 * Frase do período do orçamento, com o primeiro ciclo, o último dia coberto e
 * a repetição. Reaproveita `intervaloDoCiclo`/`dataDeFechamento` — a regra de
 * ciclo não é reimplementada aqui.
 *
 * `dataFim` é o mês do ÚLTIMO ciclo (inclusive): a frase mostra o fim do ciclo
 * que começa nesse mês.
 */
export function fraseDoPeriodo(input: {
  diaFechamento: number;
  dataInicio: string;
  periodicidadeMeses: number;
  dataFim: string | null;
}): string {
  const dia = Number.isFinite(input.diaFechamento)
    ? Math.min(31, Math.max(1, Math.trunc(input.diaFechamento)))
    : 1;
  const ultimoCiclo = input.dataFim ?? input.dataInicio;
  const primeiro = intervaloDoCiclo(input.dataInicio, dia);
  // O fim exibido é o último dia coberto pelo último ciclo.
  const ultimo = intervaloDoCiclo(ultimoCiclo, dia);

  const periodo = `${dataCurta(primeiro.inicio)} a ${dataCurta(ultimo.fim)}`;
  const repeticao =
    input.periodicidadeMeses > 1
      ? `a cada ${input.periodicidadeMeses} meses, todo dia ${dia}`
      : `repete todo dia ${dia}`;
  return `${periodo} · ${repeticao}`;
}

/** "2026-12-10" -> "10/12/2026". */
function dataCurta(iso: string): string {
  return formatDate(iso);
}

export type ContaDaReserva = {
  id: string;
  nome: string;
  cor: string;
  icone: string;
  arquivada: boolean;
};

/**
 * Conta que o formulário mostra em "Conta da reserva". Sem escolha salva, a
 * action usa a conta padrão do workspace — então é ela que o campo deve
 * exibir, para não parecer que a reserva não tem conta. Sem padrão, a primeira
 * ativa; sem nenhuma, nada.
 */
export function contaDaReserva<T extends ContaDaReserva>(
  contaId: string | null,
  contaPadraoId: string | null,
  contas: readonly T[],
): T | null {
  return (
    contas.find((conta) => conta.id === contaId) ??
    contas.find((conta) => conta.id === contaPadraoId) ??
    contas.find((conta) => !conta.arquivada) ??
    null
  );
}

const GASTOS_LABEL: Record<BudgetOrigin, string> = {
  todas: "Conta e cartão",
  cartao: "Só cartão",
  contas: "Só contas",
};

export function rotuloDosGastos(origens: BudgetOrigin): string {
  return GASTOS_LABEL[origens] ?? GASTOS_LABEL.todas;
}

/** Cabeçalho do bloco Ciclo: "Mensal · fechamento do Nu". */
export function resumoDoBlocoCiclo(input: {
  repete: string;
  cartaoNome: string | null;
}): string {
  return input.cartaoNome
    ? `${input.repete} · fechamento do ${input.cartaoNome}`
    : input.repete;
}

/** Cabeçalho do bloco Gastos: o mesmo texto da opção escolhida. */
export function resumoDosGastos(origens: BudgetOrigin): string {
  return rotuloDosGastos(origens);
}

/** Cabeçalho do bloco Reserva e sobra: "Sobra liberada · reserva em X". */
export function resumoDaReserva(input: {
  contaNome: string | null;
  antecedenciaCiclos: number;
  sobraPolicy: BudgetSobraPolicy;
  sobraDestinoNome: string | null;
  sobraApenasAoFechar: boolean;
}): string {
  const sobra =
    input.sobraPolicy === "rolar"
      ? "Sobra para o próximo ciclo"
      : input.sobraPolicy === "realocar"
        ? `Sobra para ${input.sobraDestinoNome ?? "outro orçamento"}`
        : "Sobra liberada";
  const reserva =
    input.antecedenciaCiclos === 1
      ? `reserva com 1 ciclo de antecedência em ${input.contaNome ?? "conta principal"}`
      : `reserva em ${input.contaNome ?? "conta principal"}`;
  const espera = input.sobraApenasAoFechar ? " · espera fechamento" : "";
  return `${sobra} · ${reserva}${espera}`;
}

/**
 * Quais controles de sobra aparecem.
 * - destino: só ao passar para outro orçamento;
 * - esperar fechamento: sempre. O ajuste existe nas três opções (ele adia a
 *   hora de liberar), e esconder o switch em "rolar"/"realocar" impediria
 *   desligá-lo em orçamentos que já o têm ligado.
 */
export function opcaoDeSobraVisivel(sobraPolicy?: BudgetSobraPolicy): {
  destino: boolean;
  esperarFechamento: boolean;
} {
  return {
    destino: sobraPolicy === "realocar",
    esperarFechamento: true,
  };
}

/**
 * A opção "Passar para outro orçamento" só existe quando há outro orçamento
 * ativo para receber a sobra.
 */
export function podeRealocar(outrosOrcamentos: number): boolean {
  return outrosOrcamentos > 0;
}

/**
 * Filtro da grade de categorias: selecionadas primeiro, mantendo a ordem
 * original dentro de cada grupo (o pai continua antes dos filhos).
 */
export function ordenarComSelecionadasPrimeiro<T extends { categoria: { id: string } }>(
  itens: readonly T[],
  selecionadas: readonly string[],
): T[] {
  const marcadas = new Set(selecionadas);
  const primeiro: T[] = [];
  const resto: T[] = [];
  for (const item of itens) {
    if (marcadas.has(item.categoria.id)) primeiro.push(item);
    else resto.push(item);
  }
  return [...primeiro, ...resto];
}

export type BonusParaAbrir = {
  periodicidadeMeses: number;
  cartaoId: string | null;
  origens: BudgetOrigin;
  contaId: string | null;
  contaPadraoId: string | null;
  antecedenciaCiclos: number;
  sobraPolicy?: BudgetSobraPolicy;
  sobraDestinoBudgetId?: string | null;
  sobraApenasAoFechar?: boolean;
  dataInicio: string;
  ciclo: string;
  dataFim: string | null;
};

/**
 * "Mais opções" abre sozinho na edição quando algum campo está fora do padrão,
 * para o usuário ver o que já estava configurado.
 */
export function temValorNaoPadrao(valores: BonusParaAbrir): boolean {
  return (
    valores.periodicidadeMeses !== 1 ||
    valores.cartaoId !== null ||
    valores.origens !== "todas" ||
    valores.contaId !== valores.contaPadraoId ||
    valores.antecedenciaCiclos !== 0 ||
    (valores.sobraPolicy ?? "liberar") !== "liberar" ||
    (valores.sobraDestinoBudgetId ?? null) !== null ||
    Boolean(valores.sobraApenasAoFechar) ||
    valores.dataInicio !== valores.ciclo ||
    valores.dataFim !== null
  );
}
