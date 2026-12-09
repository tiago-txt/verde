import { countLabel } from "./plural";

/**
 * Complemento do card "Contas ativas": o número de contas ativas já é o valor
 * do card, então o texto de apoio só acrescenta quantas estão arquivadas — e
 * desaparece quando não há nenhuma.
 */
export function resumoArquivadas(arquivadas: number): string | undefined {
  if (arquivadas <= 0) return undefined;
  return countLabel(arquivadas, "arquivada", "arquivadas");
}
