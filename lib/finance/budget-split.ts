import type { BudgetSplit } from "@/lib/db/schema";

/**
 * Rateio de um lançamento entre orçamentos.
 *
 * O valor total do lançamento continua sendo um só (é o que sai da conta /
 * entra na fatura). O rateio apenas diz quanto desse valor cada orçamento
 * consome; o que não estiver no rateio fica fora de qualquer orçamento.
 *
 * Um lançamento sem rateio (`[]`) mantém o comportamento anterior: consome
 * pelo orçamento manual (`orcamentoId`) ou pela categoria.
 */

export const MAX_RATEIO_ITEMS = 20;

export function temRateio(rateio: BudgetSplit[] | null | undefined): boolean {
  return Boolean(rateio && rateio.length > 0);
}

export function totalDoRateio(rateio: BudgetSplit[]): number {
  return rateio.reduce((total, item) => total + item.valor, 0);
}

/** Parte do lançamento que fica fora de qualquer orçamento. */
export function restanteDoRateio(
  valorTotal: number,
  rateio: BudgetSplit[],
): number {
  return Math.max(0, valorTotal - totalDoRateio(rateio));
}

/**
 * Valor consumido por um orçamento dentro do lançamento.
 * `null` quando o lançamento não tem rateio (o consumo vem de outra regra).
 */
export function valorDoRateioPara(
  rateio: BudgetSplit[] | null | undefined,
  budgetId: string,
): number | null {
  if (!temRateio(rateio)) return null;
  return rateio!.find((item) => item.budgetId === budgetId)?.valor ?? 0;
}

/**
 * Valida um rateio contra o valor do lançamento. Retorna a mensagem de erro em
 * pt-BR ou `null` quando está consistente. Centavos inteiros positivos.
 */
export function validarRateio(
  rateio: BudgetSplit[],
  valorTotal: number,
): string | null {
  if (rateio.length > MAX_RATEIO_ITEMS) {
    return `Máximo de ${MAX_RATEIO_ITEMS} orçamentos por lançamento.`;
  }

  const vistos = new Set<string>();
  for (const item of rateio) {
    if (!item.budgetId) return "Escolha o orçamento de cada parte.";
    if (vistos.has(item.budgetId)) return "O mesmo orçamento aparece mais de uma vez.";
    vistos.add(item.budgetId);
    if (!Number.isInteger(item.valor) || item.valor <= 0) {
      return "Cada parte precisa ter valor maior que zero.";
    }
  }

  if (totalDoRateio(rateio) > valorTotal) {
    return "O rateio não pode passar do valor do lançamento.";
  }

  return null;
}

/**
 * Reaproveita um rateio em outra base de valor (ex.: parcelas). Mantém a
 * mesma proporção do lançamento original (inclusive o que ficava fora de
 * orçamento) e nunca perde centavos.
 * Quando não há rateio, devolve `[]`.
 */
export function redistribuirRateio(
  rateio: BudgetSplit[],
  totalOriginal: number,
  novoTotal: number,
): BudgetSplit[] {
  const total = totalDoRateio(rateio);
  if (total <= 0 || totalOriginal <= 0 || novoTotal <= 0) return [];

  const distribuido = rateio.map((item) => ({
    budgetId: item.budgetId,
    valor: Math.floor((item.valor * novoTotal) / totalOriginal),
  }));
  // O centavo da divisão vai para as primeiras partes, como em parcelas.
  const alvo = Math.round((total * novoTotal) / totalOriginal);
  let sobra = alvo - totalDoRateio(distribuido);
  for (const item of distribuido) {
    if (sobra <= 0) break;
    item.valor += 1;
    sobra -= 1;
  }

  return distribuido.filter((item) => item.valor > 0);
}

export type BudgetConsumptionInput = {
  valor: number;
  categoriaId: string | null;
  orcamentoId: string | null;
  orcamentoIgnorado: boolean;
  orcamentoRateio: BudgetSplit[] | null | undefined;
};

export type BudgetConsumptionTarget = {
  id: string;
  /** Categorias cobertas (já expandidas com descendentes). */
  categoriaIds: ReadonlySet<string>;
};

/**
 * Quanto do lançamento este orçamento consome. `null` quando o lançamento não
 * pertence ao orçamento (não entra na lista do ciclo).
 *
 * Precedência: ignorado > rateio > orçamento manual > categoria.
 * Com rateio, só os orçamentos citados pertencem ao lançamento, e cada um
 * consome apenas a sua parte.
 */
export function consumoPeloOrcamento(
  transaction: BudgetConsumptionInput,
  budget: BudgetConsumptionTarget,
): number | null {
  if (transaction.orcamentoIgnorado) return null;

  if (temRateio(transaction.orcamentoRateio)) {
    const valor = valorDoRateioPara(transaction.orcamentoRateio, budget.id);
    return valor && valor > 0 ? valor : null;
  }

  if (transaction.orcamentoId) {
    return transaction.orcamentoId === budget.id ? transaction.valor : null;
  }

  if (!transaction.categoriaId) return null;
  return budget.categoriaIds.has(transaction.categoriaId)
    ? transaction.valor
    : null;
}
