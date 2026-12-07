import type { BudgetOrigin, BudgetSobraPolicy } from "@/lib/db/schema";
import { cicloDaData, intervaloDoCiclo } from "./budgets";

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
  const dia = Number.isFinite(diaInicio)
    ? Math.min(31, Math.max(1, Math.trunc(diaInicio)))
    : 1;
  return intervaloDoCiclo(cicloDaData(hoje, dia), dia);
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

/** Cartões do "Mais opções" no desktop. */
export type CartaoDeOpcoes = "ciclo" | "gastos" | "reserva";

export const CARTOES_DE_OPCOES: readonly CartaoDeOpcoes[] = [
  "ciclo",
  "gastos",
  "reserva",
];

export type ValoresDosCartoes = {
  periodicidadeMeses: number;
  cartaoId: string | null;
  origens: BudgetOrigin;
  contaId: string | null;
  contaPadraoId: string | null;
  antecedenciaCiclos: number;
  sobraPolicy?: BudgetSobraPolicy;
  sobraDestinoBudgetId?: string | null;
  sobraApenasAoFechar?: boolean;
};

function cartaoForaDoPadrao(
  cartao: CartaoDeOpcoes,
  valores: ValoresDosCartoes,
): boolean {
  if (cartao === "ciclo") {
    return valores.periodicidadeMeses !== 1 || valores.cartaoId !== null;
  }
  if (cartao === "gastos") return valores.origens !== "todas";
  return (
    valores.contaId !== valores.contaPadraoId ||
    valores.antecedenciaCiclos !== 0 ||
    (valores.sobraPolicy ?? "liberar") !== "liberar" ||
    (valores.sobraDestinoBudgetId ?? null) !== null ||
    Boolean(valores.sobraApenasAoFechar)
  );
}

/** Cartões que merecem o ponto de "tem ajuste" na edição. */
export function cartoesComAjuste(
  valores: ValoresDosCartoes,
): CartaoDeOpcoes[] {
  return CARTOES_DE_OPCOES.filter((cartao) =>
    cartaoForaDoPadrao(cartao, valores),
  );
}

/**
 * Cartão aberto ao iniciar a edição: o primeiro que tem ajuste, na ordem da
 * tela. Sem ajuste nenhum, nada abre.
 */
export function cartaoInicialAberto(
  valores: ValoresDosCartoes,
): CartaoDeOpcoes | null {
  return cartoesComAjuste(valores)[0] ?? null;
}

/** Clique no cartão: abre o escolhido e fecha o anterior (um por vez). */
export function alternarCartao(
  atual: CartaoDeOpcoes | null,
  escolhido: CartaoDeOpcoes,
): CartaoDeOpcoes | null {
  return atual === escolhido ? null : escolhido;
}

/**
 * A opção "Passar para outro orçamento" só existe quando há outro orçamento
 * ativo para receber a sobra.
 */
export function podeRealocar(outrosOrcamentos: number): boolean {
  return outrosOrcamentos > 0;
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
