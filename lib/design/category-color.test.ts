import { describe, expect, it } from "vitest";
import { corDaCategoria, corDeCategoria } from "./category-color";

/** Converte um hex para OKLCH, para conferir a harmonização. */
function oklch(hex: string): { L: number; C: number; h: number } {
  const [r, g, b] = [0, 2, 4].map(
    (index) => parseInt(hex.slice(1 + index, 3 + index), 16) / 255,
  ) as [number, number, number];
  const lin = (v: number) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    L,
    C: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

describe("harmonização das cores de categoria", () => {
  it("não mexe em token nem em valor vazio", () => {
    expect(corDeCategoria("hsl(var(--clay))")).toBe("hsl(var(--clay))");
    expect(corDeCategoria(null)).toBeNull();
    expect(corDeCategoria(undefined)).toBeUndefined();
    expect(corDeCategoria("")).toBe("");
  });

  it("alinhou luminosidade e croma sem mudar o matiz", () => {
    for (const original of ["#d946ef", "#22c55e", "#f97316", "#3b82f6", "#ef4444"]) {
      const harmonizada = corDeCategoria(original) as string;
      const antes = oklch(original);
      const depois = oklch(harmonizada);
      expect(depois.L).toBeCloseTo(0.655, 1);
      // Hex de 8 bits arredonda o croma; a folga cobre só essa quantização.
      expect(depois.C).toBeLessThanOrEqual(0.105 + 0.006);
      expect(Math.abs(depois.h - antes.h)).toBeLessThan(2);
    }
  });

  it("não transforma cores saturadas em tom único: matizes seguem distintos", () => {
    const a = oklch(corDeCategoria("#ef4444") as string).h;
    const b = oklch(corDeCategoria("#22c55e") as string).h;
    const c = oklch(corDeCategoria("#3b82f6") as string).h;
    expect(Math.abs(a - b)).toBeGreaterThan(60);
    expect(Math.abs(b - c)).toBeGreaterThan(60);
  });

  it("usa a reserva da paleta quando a categoria não tem cor", () => {
    const reserva = ["#111111", "#222222"];
    expect(corDaCategoria(null, reserva, 0)).toBe("#111111");
    expect(corDaCategoria(null, reserva, 1)).toBe("#222222");
    expect(corDaCategoria(null, reserva, 4)).toBe("#111111");
  });
});
