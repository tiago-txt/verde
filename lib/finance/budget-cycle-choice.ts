/**
 * Escolha do ciclo de orçamento em um lançamento.
 *
 * O usuário pode lançar no ciclo anterior, neste ou no próximo. Só faz sentido
 * oferecer um ciclo em que existe pelo menos um orçamento que aceitaria o
 * lançamento (vigência, origem e cartão). Quando nada está disponível no ciclo
 * atual, a escolha padrão é "Nenhum orçamento" — nunca um ciclo vazio.
 */

export const CICLOS_DE_ORCAMENTO = [-1, 0, 1] as const;

export type CicloDeOrcamento = (typeof CICLOS_DE_ORCAMENTO)[number];

export const CICLO_LABELS: Record<CicloDeOrcamento, string> = {
  [-1]: "Ciclo anterior",
  [0]: "Neste ciclo",
  [1]: "Próximo ciclo",
};

/** Disponibilidade de orçamentos por ciclo (uma entrada por deslocamento). */
export type CiclosDisponiveis = Partial<Record<CicloDeOrcamento, number>>;

/** O deslocamento tem algum orçamento disponível? */
export function cicloTemOrcamento(
  disponiveis: CiclosDisponiveis,
  deslocamento: number,
): boolean {
  const total = disponiveis[deslocamento as CicloDeOrcamento];
  return typeof total === "number" && total > 0;
}

/**
 * O lançamento deve começar sem orçamento? Sim quando o ciclo padrão (o da
 * data) não tem nenhum orçamento disponível. O usuário continua podendo
 * escolher um ciclo que tenha, ou dividir entre orçamentos.
 */
export function deveComecarSemOrcamento(
  disponiveis: CiclosDisponiveis,
): boolean {
  return !cicloTemOrcamento(disponiveis, 0);
}

/**
 * O deslocamento escolhido continua válido? Um ciclo vazio deixa de valer
 * quando o valor/data/origem mudam. `null` mantém o valor atual (rateio,
 * "nenhum orçamento" ou orçamento manual já escolhido não são afetados aqui).
 */
export function ajustarDeslocamento(
  disponiveis: CiclosDisponiveis,
  deslocamento: number,
): number | null {
  if (cicloTemOrcamento(disponiveis, deslocamento)) return null;
  // Sem orçamento nos três ciclos, o padrão é o da data (nenhum consumo).
  return 0;
}
