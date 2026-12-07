import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda do modal de lançamento no mobile.
 *
 * 1. O build 1.0.0 renderizava os campos de desktop E o cabeçalho mobile ao
 *    mesmo tempo: `useIsMobile` nasce `false`, então o primeiro render monta o
 *    layout de desktop no celular. Os ids apareciam duplicados
 *    (`transaction-descricao`, `-data`, `-conta`, `-categoria`).
 * 2. A grade de categoria inline dentro do modal era cortada pelo rodapé fixo.
 */

function source(relative: string): string {
  return fs.readFileSync(path.join(process.cwd(), relative), "utf8");
}

const form = source("components/transactions/transaction-form-dialog.tsx");
const hook = source("lib/hooks/use-is-mobile.ts");

describe("hook de viewport mobile", () => {
  it("lê a largura no primeiro render quando pedido", () => {
    expect(hook).toContain("immediate");
    expect(hook).toContain("useState(() =>");
    expect(hook).toContain("matchMedia(\"(max-width: 639px)\").matches");
  });
});

describe("modal de lançamento: um bloco por viewport", () => {
  it("o modal pede a leitura imediata do viewport", () => {
    expect(form).toContain("useIsMobile({ immediate: true })");
  });

  it("tem exatamente dois blocos: linhas mobile e campos desktop", () => {
    // Um bloco por viewport (mutuamente exclusivos). Se aparecer um terceiro,
    // voltou a duplicar campos na mesma tela.
    for (const id of [
      "transaction-descricao",
      "transaction-data",
      "transaction-categoria",
    ]) {
      const count = form.split(`id="${id}"`).length - 1;
      expect(count, `${id} deveria ter 1 bloco mobile + 1 desktop`).toBe(2);
    }
  });

  it("o layout de desktop fica atrás de !isMobile", () => {
    expect(form).toContain("{!isMobile && (");
    expect(form).toContain("{isMobile && (");
  });
});

describe("categoria no mobile abre em bottom sheet", () => {
  it("a categoria mobile não usa a grade inline", () => {
    const block = form.slice(form.indexOf('rowMode={{ icon: Tag, label: "Categoria" }}'));
    const usage = block.slice(0, 240);
    expect(usage).not.toContain("inline");
  });
});
