import { formatDate } from "@/lib/format";

export type CicloPeriodo = { inicio: string; fim: string };

/**
 * Período comum aos orçamentos do ciclo. Só é exibido junto ao seletor quando
 * todos compartilham o mesmo intervalo: orçamentos vinculados a cartão têm
 * fechamento próprio e um rótulo único seria falso.
 */
export function periodoComum(
  periodos: readonly CicloPeriodo[],
): CicloPeriodo | null {
  const primeiro = periodos[0];
  if (!primeiro) return null;
  const iguais = periodos.every(
    (periodo) =>
      periodo.inicio === primeiro.inicio && periodo.fim === primeiro.fim,
  );
  return iguais ? primeiro : null;
}

/** "2027-01-10" + "2027-02-09" -> "10/01 a 09/02". */
export function rotuloDoPeriodo(periodo: CicloPeriodo): string {
  return `${formatDate(periodo.inicio).slice(0, 5)} a ${formatDate(periodo.fim).slice(0, 5)}`;
}

/**
 * O cartão omite o período quando ele já está no cabeçalho (período comum a
 * todos): o mesmo intervalo não precisa aparecer em cada cartão.
 */
export function periodoDoCartaoVisivel(
  periodoDoCartao: CicloPeriodo,
  periodoDoCabecalho: CicloPeriodo | null,
): boolean {
  if (!periodoDoCabecalho) return true;
  return (
    periodoDoCartao.inicio !== periodoDoCabecalho.inicio ||
    periodoDoCartao.fim !== periodoDoCabecalho.fim
  );
}

/** Faixa de totais só existe quando há orçamentos no ciclo. */
export function shouldShowBudgetSummary(quantidade: number): boolean {
  return quantidade > 0;
}
