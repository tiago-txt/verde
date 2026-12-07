/**
 * Termos que identificam movimentações de investimento pelo nome da categoria.
 * Inclui aportes/resgates e rendimentos, independentemente do tipo.
 */
const INVESTMENT_TERMS = [
  "investimento",
  "investimentos",
  "rendimento",
  "rendimentos",
  "dividendo",
  "dividendos",
  "aporte",
  "aportes",
  "resgate",
  "resgates",
];

/** Normaliza nome de categoria: sem acentos, minúsculo e sem espaços nas pontas. */
function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function isInvestmentCategory(nome?: string | null): boolean {
  if (!nome) return false;
  const normalized = normalize(nome);
  return INVESTMENT_TERMS.some((term) => normalized.includes(term));
}
