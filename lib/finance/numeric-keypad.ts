export const KEYPAD_MAX_DIGITS = 9;

/**
 * Teclado numérico em centavos: cada dígito desloca o valor para a esquerda.
 * "00" adiciona dois zeros; apagar remove o último dígito.
 */
export function applyKeypadKey(
  cents: number,
  key: string,
  maxDigits = KEYPAD_MAX_DIGITS,
): number {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.trunc(cents)) : 0;
  if (key === "backspace") return Math.floor(safe / 10);
  if (key === "clear") return 0;
  if (!/^\d{1,2}$/.test(key)) return safe;

  const digits = String(safe) === "0" ? "" : String(safe);
  const next = `${digits}${key}`.replace(/^0+(?=\d)/, "");
  const limited = next.slice(0, maxDigits);
  return limited ? Number(limited) : 0;
}

export function keypadDisplay(cents: number): string {
  const sequence = valueSequence(cents);
  return `${sequence.slice(0, -2)},${sequence.slice(-2)}`;
}

/** Dígitos do valor (a vírgula é fixa: sempre 2 casas no fim). */
function valueSequence(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.trunc(cents)) : 0;
  return String(safe).padStart(3, "0").slice(-KEYPAD_MAX_DIGITS);
}

export type ValueEdit = { cents: number; caret: number };

/**
 * Posição do caret na string exibida (que tem uma vírgula) → posição entre os
 * dígitos do valor. `displayLength` é o tamanho da string formatada.
 */
export function caretToSequence(
  displayCaret: number,
  displayLength: number,
): number {
  const comma = Math.max(0, displayLength - 3);
  const clamped = Math.min(
    displayLength,
    Math.max(0, Number.isFinite(displayCaret) ? Math.trunc(displayCaret) : displayLength),
  );
  return clamped <= comma ? clamped : clamped - 1;
}

/** Caminho inverso: posição entre os dígitos → posição na string exibida. */
export function sequenceToCaret(
  sequenceCaret: number,
  displayLength: number,
): number {
  const comma = Math.max(0, displayLength - 3);
  const clamped = Math.min(displayLength - 1, Math.max(0, sequenceCaret));
  return clamped <= comma ? clamped : clamped + 1;
}

/**
 * Insere dígitos na posição do caret, mantendo as duas últimas posições como
 * centavos. Sem caret (undefined) o dígito entra no fim, como no teclado.
 */
export function insertKeypadDigits(
  cents: number,
  sequenceCaret: number,
  digits: string,
): ValueEdit {
  const clean = digits.replace(/\D/g, "");
  const sequence = valueSequence(cents).split("");
  if (!clean) return { cents, caret: sequenceCaret };
  const at = Math.min(sequence.length, Math.max(0, sequenceCaret));
  sequence.splice(at, 0, ...clean.split(""));
  const joined = sequence.join("").slice(-KEYPAD_MAX_DIGITS);
  return {
    cents: Number(joined),
    caret: Math.min(KEYPAD_MAX_DIGITS, at + clean.length),
  };
}

/** Apaga o dígito imediatamente à esquerda do caret. */
export function backspaceKeypad(
  cents: number,
  sequenceCaret: number,
): ValueEdit {
  const sequence = valueSequence(cents).split("");
  const at = Math.min(sequence.length, Math.max(0, sequenceCaret));
  if (at === 0) return { cents, caret: 0 };
  sequence.splice(at - 1, 1);
  const joined = sequence.join("") || "0";
  return { cents: Number(joined), caret: at - 1 };
}

export type KeypadOperator = "+" | "-";

/**
 * Calculadora simples do teclado, sempre em centavos inteiros.
 * A subtração não deixa o valor negativo porque o lançamento não aceita isso.
 */
export function applyCalculatorOperator(
  left: number,
  right: number,
  operator: KeypadOperator,
): number {
  const safeLeft = Number.isFinite(left) ? Math.max(0, Math.trunc(left)) : 0;
  const safeRight = Number.isFinite(right) ? Math.max(0, Math.trunc(right)) : 0;
  const result =
    operator === "+" ? safeLeft + safeRight : safeLeft - safeRight;
  return Math.max(0, result);
}
