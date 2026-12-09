import { describe, expect, it } from "vitest";
import { mostrarDicaDePrimeiroAcesso } from "./login-display";

describe("mostrarDicaDePrimeiroAcesso", () => {
  it("mostra a dica fora de produção", () => {
    expect(mostrarDicaDePrimeiroAcesso("development")).toBe(true);
    expect(mostrarDicaDePrimeiroAcesso(undefined)).toBe(true);
    expect(mostrarDicaDePrimeiroAcesso("test")).toBe(true);
  });

  it("esconde a dica em produção", () => {
    expect(mostrarDicaDePrimeiroAcesso("production")).toBe(false);
  });
});
