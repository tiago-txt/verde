import { formatDate } from "@/lib/format";

export type CicloPeriodo = { inicio: string; fim: string };

/**
 * Período do cabeçalho: o intervalo que mais orçamentos usam no ciclo.
 *
 * Não dá para exigir que TODOS coincidam: um orçamento bimestral continua no
 * ciclo anterior nos meses pares, e aí o chip sumiria justamente nesses meses.
 * O período dominante é estável e honesto — o cartão que estiver fora dele
 * continua mostrando o próprio período.
 *
 * Empate: vence o intervalo mais frequente; se ainda empatar, `null` (sem
 * rótulo único possível).
 */
export function periodoDominante(
  periodos: readonly CicloPeriodo[],
): CicloPeriodo | null {
  if (periodos.length === 0) return null;

  const contagem = new Map<string, { periodo: CicloPeriodo; total: number }>();
  for (const periodo of periodos) {
    const chave = `${periodo.inicio}|${periodo.fim}`;
    const atual = contagem.get(chave);
    if (atual) atual.total += 1;
    else contagem.set(chave, { periodo, total: 1 });
  }

  const ordenados = [...contagem.values()].sort((a, b) => b.total - a.total);
  const [primeiro, segundo] = ordenados;
  if (!primeiro) return null;
  if (segundo && segundo.total === primeiro.total) return null;
  return primeiro.periodo;
}

/** "2027-01-10" + "2027-02-09" -> "10/01 a 09/02". */
export function rotuloDoPeriodo(periodo: CicloPeriodo): string {
  return `${formatDate(periodo.inicio).slice(0, 5)} a ${formatDate(periodo.fim).slice(0, 5)}`;
}

/**
 * O cartão omite o período quando ele já está no cabeçalho: o mesmo intervalo
 * não precisa aparecer duas vezes.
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
