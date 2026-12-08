/**
 * Decisões de exibição da Visão geral. Nada aqui calcula valor: só decide o
 * que mostrar, para as regras ficarem testáveis fora do JSX.
 */

/**
 * A variação percentual só aparece quando existe base de comparação. Sem base
 * (mês anterior zerado), o número é `null` ou 0 e o "↘ 0,0%" só polui.
 */
export function shouldShowVariation(value: number | null): boolean {
  return value !== null && value !== 0;
}
