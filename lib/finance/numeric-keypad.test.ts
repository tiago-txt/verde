import { describe, expect, it } from "vitest";
import {
  applyCalculatorOperator,
  applyKeypadKey,
  backspaceKeypad,
  caretToSequence,
  insertKeypadDigits,
  KEYPAD_MAX_DIGITS,
  keypadDisplay,
  sequenceToCaret,
} from "./numeric-keypad";

describe("teclado numérico em centavos", () => {
  it("digita dígitos e 00 deslocando em centavos", () => {
    expect(applyKeypadKey(0, "1")).toBe(1);
    expect(applyKeypadKey(1, "2")).toBe(12);
    expect(applyKeypadKey(12, "00")).toBe(1200);
    expect(keypadDisplay(1200)).toBe("12,00");
  });

  it("apaga o último dígito", () => {
    expect(applyKeypadKey(1234, "backspace")).toBe(123);
    expect(applyKeypadKey(1, "backspace")).toBe(0);
  });

  it("respeita o limite de dígitos", () => {
    let value = 0;
    for (let index = 0; index < 15; index += 1) {
      value = applyKeypadKey(value, "9");
    }
    expect(String(value)).toHaveLength(KEYPAD_MAX_DIGITS);
  });

  it("ignora teclas inválidas e limpa", () => {
    expect(applyKeypadKey(500, "x")).toBe(500);
    expect(applyKeypadKey(500, "clear")).toBe(0);
  });
});

describe("cursor no campo de valor", () => {
  it("converte caret da string exibida para posição entre dígitos", () => {
    // "1.234,56" tem 8 caracteres; a vírgula fica no índice 5.
    expect(caretToSequence(8, 8)).toBe(7);
    expect(caretToSequence(5, 8)).toBe(5);
    expect(caretToSequence(0, 8)).toBe(0);
    // À direita da vírgula desconta a vírgula.
    expect(caretToSequence(6, 8)).toBe(5);
  });

  it("faz o caminho inverso", () => {
    expect(sequenceToCaret(7, 8)).toBe(8);
    expect(sequenceToCaret(0, 8)).toBe(0);
    expect(sequenceToCaret(6, 8)).toBe(7);
  });

  it("insere um dígito no meio do valor, empurrando os centavos", () => {
    // 12,00 → inserir "9" depois do "1" vira 192,00 (centavos deslocam).
    const next = insertKeypadDigits(1200, 1, "9");
    expect(next.cents).toBe(19200);
    expect(next.caret).toBe(2);
  });

  it("apaga o dígito à esquerda do cursor, não o último", () => {
    // 1.234,56 = 123456; cursor depois do "1" apaga esse "1" e mantém centavos.
    const next = backspaceKeypad(123456, 1);
    expect(next.cents).toBe(23456);
    expect(next.caret).toBe(0);
  });

  it("sem cursor (fim) o comportamento continua o do teclado", () => {
    expect(applyKeypadKey(1200, "9")).toBe(12009);
  });
});

describe("calculadora do teclado em centavos", () => {
  it("soma e subtrai valores inteiros", () => {
    expect(applyCalculatorOperator(1_000, 250, "+")).toBe(1_250);
    expect(applyCalculatorOperator(1_000, 250, "-")).toBe(750);
  });

  it("não deixa o lançamento negativo", () => {
    expect(applyCalculatorOperator(100, 250, "-")).toBe(0);
  });

  it("ignora valores inválidos e arredonda centavos", () => {
    expect(applyCalculatorOperator(Number.NaN, 500, "+")).toBe(500);
    expect(applyCalculatorOperator(500.9, 100.2, "+")).toBe(600);
  });
});
