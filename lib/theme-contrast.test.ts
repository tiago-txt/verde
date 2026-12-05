import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda do sistema de cor da paleta rosa.
 *
 * Lê as custom properties de `app/globals.css` e valida o que a mudança de tema
 * promete: superfícies neutras com hierarquia, marca separada da semântica e
 * pares texto/fundo com contraste WCAG AA nos dois temas.
 */

const css = fs.readFileSync(
  path.join(process.cwd(), "app", "globals.css"),
  "utf8",
);

const LIGHT = ':root[data-palette="rosa"]:not(.dark) {';
const DARK = ':root.dark[data-palette="rosa"] {';

function declarations(selector: string): Map<string, string> {
  const start = css.indexOf(selector);
  expect(start, `bloco ${selector} não encontrado`).toBeGreaterThan(-1);
  const open = css.indexOf("{", start);
  const close = css.indexOf("\n  }", open);
  expect(close).toBeGreaterThan(open);
  const body = css.slice(open + 1, close);
  const entries: [string, string][] = [];
  for (const match of body.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm)) {
    const token = match[1];
    const value = match[2];
    if (!token || !value) continue;
    entries.push([token, value.trim()]);
  }
  return new Map(entries);
}

type Hsl = [number, number, number];

/** Converte "h s% l%" em HSL numérico. */
function hsl(value: string | undefined): Hsl {
  expect(value, "token ausente").toBeTruthy();
  const match = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/.exec(
    value as string,
  );
  expect(match, `valor HSL inesperado: ${value}`).not.toBeNull();
  return [Number(match![1]), Number(match![2]), Number(match![3])];
}

function toRgb([h, s, l]: Hsl): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgb.map((channel) => Math.round((channel + m) * 255)) as [
    number,
    number,
    number,
  ];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const a = luminance(toRgb(hsl(foreground)));
  const b = luminance(toRgb(hsl(background)));
  const [high, low] = a > b ? [a, b] : [b, a];
  return (high + 0.05) / (low + 0.05);
}

const AA_TEXT = 4.5;

describe.each([
  ["claro", LIGHT],
  ["escuro", DARK],
])("paleta rosa %s", (_, selector) => {
  const tokens = declarations(selector);
  const value = (token: string) => {
    expect(tokens.has(token), `rosa ${_} sem ${token}`).toBe(true);
    return tokens.get(token) as string;
  };

  it("atinge contraste AA em todos os pares texto/fundo", () => {
    const pairs: [string, string, string][] = [
      ["texto sobre fundo", "--foreground", "--background"],
      ["texto sobre card", "--foreground", "--card"],
      ["texto sobre popover", "--popover-foreground", "--popover"],
      ["texto sobre sidebar", "--sidebar-foreground", "--sidebar"],
      ["texto secundário sobre card", "--muted-foreground", "--card"],
      ["texto secundário sobre fundo", "--muted-foreground", "--background"],
      ["texto secundário sobre hover", "--muted-foreground", "--accent"],
      ["contorno sobre card", "--outline", "--card"],
      ["marca sobre card", "--primary", "--card"],
      ["marca sobre fundo", "--primary", "--background"],
      ["rótulo do botão", "--primary-fill-foreground", "--primary-fill"],
      ["texto sobre erro", "--destructive-foreground", "--destructive"],
      ["texto sobre receita", "--success-foreground", "--success"],
      ["texto sobre aviso", "--warning-foreground", "--warning"],
      ["texto sobre informação", "--info-foreground", "--info"],
      ["texto sobre dourado", "--gold-foreground", "--gold"],
    ];
    for (const [label, foreground, background] of pairs) {
      const ratio = contrast(value(foreground), value(background));
      expect(
        ratio,
        `${_} ${label}: ${ratio.toFixed(2)} < ${AA_TEXT}`,
      ).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it("mantém o foco visível com contraste não-textual", () => {
    for (const background of ["--background", "--card"]) {
      const ratio = contrast(value("--ring"), value(background));
      expect(
        ratio,
        `${_} anel de foco sobre ${background}: ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("valores e gráficos legíveis sobre os três fundos", () => {
    for (const token of [
      "--expense-value",
      "--income-value",
      "--destructive",
      "--warning",
      "--chart-line",
      "--chart-margin",
    ]) {
      for (const background of ["--card", "--background", "--forest-container"]) {
        const ratio = contrast(value(token), value(background));
        expect(
          ratio,
          `${_} ${token} sobre ${background}: ${ratio.toFixed(2)}`,
        ).toBeGreaterThanOrEqual(AA_TEXT);
      }
    }
  });

  it("separa a marca do vermelho de despesa/alerta", () => {
    const primaryHue = hsl(value("--primary"))[0];
    const destructiveHue = hsl(value("--destructive"))[0];
    // Marca no rosa (320–350); erro no vermelho quente, longe do rosa.
    expect(primaryHue).toBeGreaterThanOrEqual(320);
    expect(primaryHue).toBeLessThanOrEqual(350);
    expect(destructiveHue).toBeLessThan(20);
    expect(Math.abs(primaryHue - destructiveHue)).toBeGreaterThan(10);
  });

  it("define a escala da marca de 50 a 900", () => {
    for (let step = 1; step <= 9; step += 1) {
      expect(tokens.has(`--brand-${step * 100}`)).toBe(true);
    }
  });

  it("dá terracota à despesa e verde-azulado à receita", () => {
    // Despesa: terracota quente (hue 8–25), distinto do rosa da marca.
    const expenseHue = hsl(value("--expense-value"))[0];
    expect(expenseHue).toBeGreaterThanOrEqual(8);
    expect(expenseHue).toBeLessThanOrEqual(25);
    // Receita tem matiz verde-azulada, separada do rosa da marca.
    const incomeHue = hsl(value("--income-value"))[0];
    expect(incomeHue).toBeGreaterThanOrEqual(120);
    expect(incomeHue).toBeLessThanOrEqual(190);
    // Resultado positivo acompanha a marca, sem virar vermelho.
    expect(hsl(value("--result-accent"))[0]).toBeGreaterThanOrEqual(320);
  });

  it("mantém a despesa legível no card", () => {
    const ratio = contrast(value("--expense-value"), value("--card"));
    expect(
      ratio,
      `${_} despesa sobre card: ${ratio.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("não depende só da cor: filetes de tipo usam os mesmos tokens", () => {
    for (const token of ["--income-line", "--expense-line", "--income-accent", "--expense-accent"]) {
      expect(tokens.has(token), `rosa ${_} sem ${token}`).toBe(true);
    }
  });
});

describe("hierarquia de superfícies da paleta rosa", () => {
  it("sobe do fundo para o card e para o card elevado", () => {
    const light = declarations(LIGHT);
    const dark = declarations(DARK);
    const lightness = (map: Map<string, string>, token: string) =>
      hsl(map.get(token))[2];

    for (const [name, map] of [
      ["claro", light],
      ["escuro", dark],
    ] as const) {
      const bg = lightness(map, "--background");
      const card = lightness(map, "--card");
      const elevated = lightness(map, "--forest-container");
      expect(card, `${name}: card deve diferir do fundo`).not.toBe(bg);
      if (name === "claro") {
        expect(card).toBeGreaterThan(bg);
        expect(elevated).toBeLessThan(card);
      } else {
        expect(card).toBeGreaterThan(bg);
        expect(elevated).toBeGreaterThanOrEqual(card);
      }
    }
  });

  it("usa neutro arroxeado no escuro, não marrom", () => {
    const dark = declarations(DARK);
    // Marrom ficaria entre 20° e 60°; o fundo escuro usa 300° (roxo acinzentado).
    expect(hsl(dark.get("--background"))[0]).toBeGreaterThanOrEqual(280);
    expect(hsl(dark.get("--background"))[0]).toBeLessThanOrEqual(320);
    expect(hsl(dark.get("--foreground"))[0]).toBeGreaterThanOrEqual(320);
  });

  it("não usa vinho como cor solta: primary é o degrau 700 da escala", () => {
    const light = declarations(LIGHT);
    expect(light.get("--primary")).toBe(light.get("--brand-700"));
    expect(light.get("--primary-fill")).toBe(light.get("--brand-600"));
  });
});
