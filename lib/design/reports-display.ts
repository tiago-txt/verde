/**
 * Decisões de exibição da tela de Relatórios. Só decidem o que mostrar; nenhum
 * valor, percentual ou total é recalculado aqui.
 */

/**
 * Houve movimento no período? A tabela por mês sempre tem os meses do período
 * (com zeros nos vazios), então "tem dados" é a soma de receitas e despesas.
 */
export function temMovimentoNoPeriodo(totais: {
  receitas: number;
  despesas: number;
}): boolean {
  return totais.receitas !== 0 || totais.despesas !== 0;
}
