import { describe, expect, it } from "vitest";
import { COLOR_PALETTE, DEFAULT_COLOR } from "./colors";

/**
 * A paleta de categorias foi gerada em OKLCH com a mesma luminosidade e croma.
 * O teste confere o que importa: valores hex válidos, rótulos únicos, dez
 * cores estáveis e o padrão dentro da lista.
 */
describe("paleta de cores", () => {
  it("mantém valores e rótulos únicos", () => {
    const values = COLOR_PALETTE.map((color) => color.value.toLowerCase());
    const labels = COLOR_PALETTE.map((color) => color.label);
    expect(new Set(values).size).toBe(values.length);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("usa apenas cores hexadecimais válidas", () => {
    for (const color of COLOR_PALETTE) {
      expect(color.value).toMatch(/^#[0-9a-f]{6}$/i);
      expect(color.label.trim().length).toBeGreaterThan(0);
    }
  });

  it("tem dez cores espalhadas pelo círculo cromático", () => {
    expect(COLOR_PALETTE.length).toBe(10);
    const hues = COLOR_PALETTE.map((color) => {
      const [r, g, b] = [0, 2, 4].map(
        (index) => parseInt(color.value.slice(1 + index, 3 + index), 16) / 255,
      ) as [number, number, number];
      // OKLab hue aproximado, em graus.
      const lin = (v: number) =>
        v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const [R, G, B] = [lin(r), lin(g), lin(b)];
      const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
      const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
      const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
      const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
      const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
      return Math.round(((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360);
    });
    // Pelo menos 8 faixas de 45° ocupadas: nada de várias cores no mesmo tom.
    const buckets = new Set(hues.map((hue) => Math.floor(hue / 45)));
    expect(buckets.size).toBeGreaterThanOrEqual(8);
  });

  it("mantém o padrão dentro da paleta", () => {
    expect(COLOR_PALETTE.some((color) => color.value === DEFAULT_COLOR)).toBe(
      true,
    );
  });
});
