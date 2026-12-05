import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda do tema: garante que as chaves de `boxShadow` não colidam com nomes
 * de cor. O Tailwind interpreta `shadow-<cor>` como cor da sombra e a regra
 * gerada anula a sombra (`--tw-shadow: var(--tw-shadow-colored)`), fazendo o
 * card perder a profundidade sem nenhum erro visível no build.
 */

const config = fs.readFileSync(
  path.join(process.cwd(), "tailwind.config.ts"),
  "utf8",
);

/** Chaves declaradas em um bloco `nome: { ... }` de primeiro nível. */
function keysOf(blockName: string): string[] {
  const start = config.indexOf(`${blockName}: {`);
  expect(start, `bloco ${blockName} não encontrado`).toBeGreaterThan(-1);
  const open = config.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (let index = open; index < config.length; index += 1) {
    if (config[index] === "{") depth += 1;
    if (config[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  const body = config.slice(open + 1, end);
  const keys: string[] = [];
  for (const match of body.matchAll(/^\s{8}"?([a-zA-Z-]+)"?\s*:/gm)) {
    if (match[1]) keys.push(match[1]);
  }
  return keys;
}

describe("tema: sombras não colidem com cores", () => {
  const colors = new Set(keysOf("colors"));
  const shadows = keysOf("boxShadow");

  it("lê as duas listas", () => {
    expect(colors.size).toBeGreaterThan(20);
    expect(shadows.length).toBeGreaterThanOrEqual(6);
  });

  it("nenhuma sombra usa o nome de uma cor", () => {
    for (const shadow of shadows) {
      expect(
        colors.has(shadow),
        `boxShadow.${shadow} colide com colors.${shadow}: vira shadow-color e anula a sombra`,
      ).toBe(false);
    }
  });
});
