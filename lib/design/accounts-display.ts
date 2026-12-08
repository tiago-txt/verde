import { countLabel } from "./plural";

/**
 * Resumo do cabeçalho de Contas: quantas estão ativas e, só quando existirem,
 * quantas estão arquivadas. O total não se repete: "3 ativas" já é a contagem
 * que importa, e "4 no total" repetiria o número em outra forma.
 */
export function resumoContas(ativas: number, arquivadas: number): string {
  const base = countLabel(ativas, "ativa", "ativas");
  if (arquivadas === 0) return base;
  return `${base} · ${countLabel(arquivadas, "arquivada", "arquivadas")}`;
}
