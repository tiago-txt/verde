import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda de hover da linha: o lápis de editar não reserva espaço quando parado
 * e só aparece (empurrando os selos) no hover/foco. A descrição mostra
 * sublinhado no hover, sem o fundo que fazia o "hover duplo".
 */

function source(relative: string): string {
  return fs.readFileSync(path.join(process.cwd(), relative), "utf8");
}

/** Classes do `className` que contém `marker` no arquivo. */
function classListOf(text: string, marker: string): string[] {
  const values = [
    ...text.matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\})/g),
  ].map((match) => match[1] ?? match[2] ?? "");
  const found = values.filter((value) => value.includes(marker));
  expect(found.length, `className com "${marker}" não encontrado`).toBe(1);
  return (found[0] ?? "").split(/\s+/).filter(Boolean);
}

const row = source("components/transactions/transaction-row.tsx");
const datePicker = source("components/calendar/date-picker.tsx");
const monthPicker = source("components/calendar/month-picker.tsx");
const page = source("components/transactions/transactions-page-client.tsx");
const invoiceRow = source("components/transactions/card-invoice-row.tsx");
const budgetRow = source("components/transactions/budget-event-row.tsx");

describe("linha de lançamento: lápis de editar", () => {
  const pencil = classListOf(row, "pointer-events-none -mx-0.5 h-3.5");

  it("não ocupa largura quando parado", () => {
    expect(pencil).toContain("w-0");
    expect(pencil).toContain("opacity-0");
  });

  it("surge e afasta os selos no hover e no foco", () => {
    expect(pencil).toContain("group-hover/name:w-3.5");
    expect(pencil).toContain("group-hover/name:opacity-100");
    expect(pencil).toContain("group-focus-within/name:w-3.5");
    expect(pencil).toContain("group-focus-within/name:opacity-100");
  });

  it("não fica posicionado por cima dos selos", () => {
    expect(pencil).not.toContain("absolute");
  });
});

describe("descrição: hover sem fundo duplicado", () => {
  const title = classListOf(row, "hover-action group/name");

  it("sublinha o nome no hover", () => {
    // O sublinhado vive no `span.row-title`, montado por `cn(...)`.
    expect(row).toContain("lg:group-hover/name:underline");
    expect(row).toContain("underline-offset-4");
  });

  it("não pinta o fundo do nome no hover", () => {
    expect(title.some((item) => item.includes("hover:bg"))).toBe(false);
  });
});

describe("ícones de calendário e carteira herdam o tom neutro", () => {
  it("calendário do campo de data é mudo", () => {
    const classes = classListOf(datePicker, "h-5 w-5 shrink-0");
    expect(classes).toContain("text-muted-foreground");
  });

  it("calendário do seletor de mês é mudo", () => {
    const classes = classListOf(monthPicker, "h-4 w-4");
    expect(classes).toContain("text-muted-foreground");
  });

  it("carteira do saldo do dia é muda", () => {
    const classes = classListOf(page, "hidden h-3.5 w-3.5");
    expect(classes).toContain("text-muted-foreground");
  });
});

describe("fatura e orçamento: ícone só no hover", () => {
  it("a fatura usa olho, não lápis (não há edição de fatura)", () => {
    expect(invoiceRow).toContain("Eye");
    expect(invoiceRow).not.toContain("Pencil");
  });

  it("o olho da fatura nasce sem largura e aparece no hover", () => {
    const classes = classListOf(invoiceRow, "pointer-events-none ml-0");
    expect(classes).toContain("w-0");
    expect(classes).toContain("opacity-0");
    expect(classes).toContain("group-hover:w-3.5");
    expect(classes).toContain("group-hover:opacity-100");
  });

  it("o orçamento usa lápis que abre o ajuste do ciclo", () => {
    expect(budgetRow).toContain("Pencil");
    expect(budgetRow).toContain("onAdjust");
    expect(budgetRow).toContain("Ajustar este ciclo");
  });

  it("o lápis do orçamento nasce sem largura e aparece no hover", () => {
    const classes = classListOf(budgetRow, "hover-action pointer-events-auto");
    expect(classes).toContain("w-0");
    expect(classes).toContain("h-0");
    expect(classes).toContain("opacity-0");
    expect(classes).toContain("group-hover:w-5");
    expect(classes).toContain("group-hover:opacity-100");
  });
});

describe("ícones de ação aparecem com mouse, inclusive em tela estreita", () => {
  const alvos = [
    ["lançamento", classListOf(row, "pointer-events-none -mx-0.5 h-3.5")],
    ["fatura", classListOf(invoiceRow, "pointer-events-none ml-0")],
    ["orçamento", classListOf(budgetRow, "hover-action pointer-events-auto")],
  ] as const;

  it("não somem por largura (max-lg), só quando não há mouse", () => {
    for (const [nome, classes] of alvos) {
      expect(classes, nome).not.toContain("max-lg:hidden");
      expect(classes, nome).toContain("[@media(hover:none)]:hidden");
    }
  });
});

describe("lista carrega mais dias ao rolar", () => {
  it("não há botão de carregar mais", () => {
    expect(page).not.toContain("Carregar mais dias");
  });

  it("usa um sentinela observado, que avança a janela", () => {
    expect(page).toContain("IntersectionObserver");
    expect(page).toContain("nextVisibleDayCount");
    expect(page).toContain("loadMoreRef");
  });
});
