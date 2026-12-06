/**
 * Paleta de cores de categorias/instituições.
 *
 * Cores saturadas o bastante para as pastilhas de ícone (pequenas, sobre
 * superfície escura) continuarem legíveis. A exibição usa a cor salva como
 * está: nenhuma etapa de dessaturação na borda.
 */
export const COLOR_PALETTE = [
  { value: "#34d399", label: "Verde" },
  { value: "#10b981", label: "Esmeralda" },
  { value: "#14b8a6", label: "Turquesa" },
  { value: "#38bdf8", label: "Azul" },
  { value: "#818cf8", label: "Indigo" },
  { value: "#a78bfa", label: "Violeta" },
  { value: "#f472b6", label: "Rosa" },
  { value: "#fb7185", label: "Rosé" },
  { value: "#f97316", label: "Laranja" },
  { value: "#facc15", label: "Amarelo" },
  { value: "#84cc16", label: "Lima" },
  { value: "#94a3b8", label: "Cinza" },
  { value: "#059669", label: "Esmeralda escura" },
  { value: "#0ea5e9", label: "Céu" },
  { value: "#3b82f6", label: "Azul royal" },
  { value: "#8b5cf6", label: "Púrpura" },
  { value: "#d946ef", label: "Fúcsia" },
  { value: "#ec4899", label: "Magenta" },
  { value: "#ef4444", label: "Vermelho" },
  { value: "#ea580c", label: "Terracota" },
  { value: "#d97706", label: "Âmbar" },
  { value: "#64748b", label: "Ardósia" },
] as const;

export const DEFAULT_COLOR = COLOR_PALETTE[0].value;

/** Cores de reserva para categorias sem cor, na ordem da paleta. */
export const CATEGORY_FALLBACK_COLORS = COLOR_PALETTE.map(
  (color) => color.value,
);
