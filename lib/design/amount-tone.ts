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

/** Classe de texto para o tom. Neutro não recebe cor semântica. */
export function amountToneClass(tone: AmountTone): string | undefined {
  if (tone === "positive") return "text-success";
  if (tone === "negative") return "text-destructive";
  return undefined;
}

/** Atalho: valor -> classe de texto (zero fica neutro). */
export function amountClassFor(
  valor: number,
  tonePositivo: "positive" | "negative" = "positive",
): string | undefined {
  return amountToneClass(toneForAmount(valor, tonePositivo));
}
