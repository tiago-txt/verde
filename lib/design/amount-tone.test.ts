import { describe, expect, it } from "vitest";
import { amountClassFor, amountToneClass, toneForAmount } from "./amount-tone";

describe("toneForAmount", () => {
  it("trata zero como neutro, independente do tom escolhido", () => {
    expect(toneForAmount(0, "positive")).toBe("neutral");
    expect(toneForAmount(0, "negative")).toBe("neutral");
  });

  it("positivo segue o tom pedido", () => {
    expect(toneForAmount(1, "positive")).toBe("positive");
    expect(toneForAmount(150_00, "positive")).toBe("positive");
    expect(toneForAmount(1, "negative")).toBe("negative");
  });

  it("negativo inverte o tom pedido", () => {
    expect(toneForAmount(-1, "positive")).toBe("negative");
    expect(toneForAmount(-150_00, "positive")).toBe("negative");
    expect(toneForAmount(-1, "negative")).toBe("positive");
  });
});

describe("amountToneClass", () => {
  it("neutro não pinta o valor", () => {
    expect(amountToneClass("neutral")).toBeUndefined();
  });

  it("positivo e negativo usam as cores semânticas", () => {
    expect(amountToneClass("positive")).toBe("text-success");
    expect(amountToneClass("negative")).toBe("text-destructive");
  });
});

describe("amountClassFor", () => {
  it("zero fica sem cor, mesmo com gasto em tom negativo", () => {
    expect(amountClassFor(0, "negative")).toBeUndefined();
  });

  it("gasto acima de zero em tom negativo fica vermelho", () => {
    expect(amountClassFor(310_87, "negative")).toBe("text-destructive");
  });

  it("saldo positivo fica verde e negativo fica vermelho", () => {
    expect(amountClassFor(809_13)).toBe("text-success");
    expect(amountClassFor(-1)).toBe("text-destructive");
  });
});
