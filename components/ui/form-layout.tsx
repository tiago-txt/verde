"use client";

import * as React from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Primitivos de layout do formulário de orçamento.
 *
 * Uma única grade de 12 colunas dá a todas as linhas a mesma largura de
 * conteúdo; um único gap cuida do ritmo vertical e horizontal; os rótulos têm
 * a mesma tipografia e o mesmo espaço até o controle. Nada aqui conhece regra
 * de negócio.
 */

/**
 * Altura de qualquer controle do formulário: 40px no desktop e 48px no toque
 * (abaixo de 768px). Fica num só lugar para que todos os campos coincidam.
 */
export const CONTROLE = "h-10 max-md:h-12";

/** Os 12 vãos da grade, escritos por extenso para o Tailwind enxergá-los. */
const COLUNAS: Record<number, string> = {
  1: "md:col-span-1",
  2: "md:col-span-2",
  3: "md:col-span-3",
  4: "md:col-span-4",
  5: "md:col-span-5",
  6: "md:col-span-6",
  7: "md:col-span-7",
  8: "md:col-span-8",
  9: "md:col-span-9",
  10: "md:col-span-10",
  11: "md:col-span-11",
  12: "md:col-span-12",
};

export function FormGrid({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid grid-cols-12 gap-4", className)}>{children}</div>
  );
}

/** Uma célula da grade: largura total no mobile, `span` colunas no desktop. */
export function FormCell({
  span = 12,
  className,
  children,
  ...props
}: {
  span?: number;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("col-span-12 min-w-0", COLUNAS[span], className)}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * Bloco do formulário. Sem caixa e sem padding lateral: o divisor é a única
 * separação, e o espaço entre seções é sempre o mesmo.
 */
export function FormSection({
  divisor = true,
  className,
  children,
}: {
  divisor?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      data-form-section=""
      className={cn("min-w-0", divisor && "border-t border-border pt-6", className)}
    >
      {children}
    </section>
  );
}

/** Rótulo de campo: mesma fonte, peso, tamanho e altura de linha em todos. */
export function FieldLabel({
  htmlFor,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Label>) {
  return (
    <Label
      htmlFor={htmlFor}
      className={cn(
        "block text-xs font-medium leading-4 text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </Label>
  );
}

/**
 * Controle com adereço interno: o adereço ocupa a altura toda do campo e o
 * texto começa depois dele, dentro da mesma borda.
 */
export function InputGroup({
  adornment,
  className,
  children,
}: {
  adornment?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("relative", adornment && "[&_input]:pl-12", className)}>
      {children}
      {adornment && (
        <span
          data-adorno-campo=""
          className="absolute inset-y-0 left-1.5 z-10 flex items-center"
        >
          {adornment}
        </span>
      )}
    </div>
  );
}
