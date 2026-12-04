import { describe, expect, it } from "vitest";
import {
  ajustarDeslocamento,
  cicloTemOrcamento,
  deveComecarSemOrcamento,
} from "./budget-cycle-choice";

describe("escolha do ciclo de orçamento", () => {
  it("reconhece ciclo com e sem orçamento", () => {
    const disponiveis = { [-1]: 0, 0: 0, 1: 3 };
    expect(cicloTemOrcamento(disponiveis, 1)).toBe(true);
    expect(cicloTemOrcamento(disponiveis, 0)).toBe(false);
    expect(cicloTemOrcamento(disponiveis, -1)).toBe(false);
    // Deslocamento sem entrada não conta como disponível.
    expect(cicloTemOrcamento({}, 0)).toBe(false);
  });

  it("começa sem orçamento quando o ciclo da data está vazio", () => {
    expect(deveComecarSemOrcamento({ 0: 0, 1: 2 })).toBe(true);
    expect(deveComecarSemOrcamento({ 0: 1 })).toBe(false);
    expect(deveComecarSemOrcamento({})).toBe(true);
    // Um ciclo anterior com orçamento não muda o padrão do ciclo atual.
    expect(deveComecarSemOrcamento({ [-1]: 2 })).toBe(true);
  });

  it("só mantém a escolha em um ciclo que ainda tem orçamento", () => {
    // Nada muda quando o ciclo escolhido continua disponível.
    expect(ajustarDeslocamento({ 0: 1, 1: 1 }, 1)).toBeNull();
    expect(ajustarDeslocamento({ 0: 1 }, 0)).toBeNull();
    // Ciclo esvaziou: volta para o ciclo da data (sem consumo).
    expect(ajustarDeslocamento({ 0: 1, 1: 0 }, 1)).toBe(0);
    expect(ajustarDeslocamento({ 0: 0, 1: 2 }, 0)).toBe(0);
    expect(ajustarDeslocamento({}, -1)).toBe(0);
  });
});
