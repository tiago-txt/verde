/**
 * Harmoniza CORES DE CATEGORIA para o "pastel empoeirado" da paleta.
 *
 * As categorias guardam hexadecimal no banco (escolhido pelo usuário ou herdado
 * de versões antigas com cores neon). Em vez de migrar dados, a exibição
 * recalcula a cor em OKLCH: mesma luminosidade e croma moderado para todas,
 * preservando o matiz — então categorias vizinhas continuam distinguíveis.
 *
 * Função pura, sem React e sem relógio.
 */

const TARGET_LIGHTNESS = 0.655;
const MAX_CHROMA = 0.105;

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  return value <= 0.0031308
    ? 12.92 * value
    : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const raw = match[1] as string;
  return [
    parseInt(raw.slice(0, 2), 16) / 255,
    parseInt(raw.slice(2, 4), 16) / 255,
    parseInt(raw.slice(4, 6), 16) / 255,
  ];
}

function rgbToOklab([r, g, b]: [number, number, number]): [
  number,
  number,
  number,
] {
  const red = srgbToLinear(r);
  const green = srgbToLinear(g);
  const blue = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]: [number, number, number]): [
  number,
  number,
  number,
] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => Math.min(255, Math.max(0, Math.round(linearToSrgb(value) * 255)))) as [
    number,
    number,
    number,
  ];
}

const toHex = (rgb: [number, number, number]) =>
  "#" + rgb.map((value) => value.toString(16).padStart(2, "0")).join("");

/**
 * Devolve a cor da categoria na versão empoeirada da paleta.
 * Valores que não são hexadecimal de 6 dígitos passam intactos, para não
 * quebrar tokens como `hsl(var(--clay))`.
 */
export function corDeCategoria(cor: string | null | undefined): string | null | undefined {
  if (!cor) return cor;
  const rgb = hexToRgb(cor);
  if (!rgb) return cor;
  const [, a, b] = rgbToOklab(rgb);
  const chroma = Math.min(Math.hypot(a, b), MAX_CHROMA);
  const hue = Math.atan2(b, a);
  return toHex(
    oklabToRgb([
      TARGET_LIGHTNESS,
      chroma * Math.cos(hue),
      chroma * Math.sin(hue),
    ]),
  );
}

/** Cor de categoria (harmonizada) ou, sem cor salva, uma reserva da paleta. */
export function corDaCategoria(
  cor: string | null | undefined,
  reserva: readonly string[],
  index: number,
): string {
  return (
    corDeCategoria(cor) ?? reserva[index % reserva.length] ?? reserva[0] ?? ""
  );
}
