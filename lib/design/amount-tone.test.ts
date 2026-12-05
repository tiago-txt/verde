import { describe, expect, it } from "vitest";
import { toneForAmount } from "./amount-tone";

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
