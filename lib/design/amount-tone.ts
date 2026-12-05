export type AmountTone = "neutral" | "positive" | "negative";

/**
 * Tom semântico de um valor exibido. Zero é sempre neutro: um valor vazio não
 * ganha verde nem vermelho.
 */
export function toneForAmount(
  valor: number,
  tonePositivo: "positive" | "negative" = "positive",
): AmountTone {
  if (valor === 0) return "neutral";
  if (valor > 0) return tonePositivo;
  return tonePositivo === "positive" ? "negative" : "positive";
}
