/**
 * Paleta de cores de categorias/instituições.
 *
 * Todas as dez cores foram geradas em OKLCH com a mesma luminosidade
 * (L = 0.655) e o mesmo croma moderado (C ≈ 0.095), espalhadas pelo círculo
 * cromático. O resultado é "pastel empoeirado": nada de neon, nada de
 * rosa-choque, e o conjunto conversa com o rosa empoeirado da marca.
 *
 * As cores são gravadas em hexadecimal no banco; `corDeCategoria` ajusta o
 * que já está salvo para a mesma luminosidade/croma na hora de exibir.
 */
export const COLOR_PALETTE = [
  { value: "#64a172", label: "Verde" },
  { value: "#3da398", label: "Turquesa" },
  { value: "#469dbc", label: "Azul" },
  { value: "#7490cb", label: "Índigo" },
  { value: "#9a83c2", label: "Violeta" },
  { value: "#b27bac", label: "Malva" },
  { value: "#c47a6e", label: "Terracota" },
  { value: "#b6864d", label: "Ocre" },
  { value: "#94964e", label: "Oliva" },
  { value: "#928e9b", label: "Grafite" },
] as const;

export const DEFAULT_COLOR = "#64a172";

/** Cores de reserva para categorias sem cor, na ordem da paleta. */
export const CATEGORY_FALLBACK_COLORS = COLOR_PALETTE.map(
  (color) => color.value,
);
