"use client";

import Link from "next/link";
import { formatCurrency, formatMonthShort } from "@/lib/format";
import type { ForecastMonth } from "@/lib/finance/forecast";
import { cn } from "@/lib/utils";

/** Mês corrente: o resumo mistura o que já aconteceu com o que ainda vem. */
const DICA_MINIMO = "No mês atual, inclui os dias anteriores a hoje.";

export function ForecastMonthlyTable({ months }: { months: ForecastMonth[] }) {
  return (
    <div className="space-y-2">
      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Mês</th>
              <th className="px-3 py-2 text-right font-medium">Inicial</th>
              <th className="px-3 py-2 text-right font-medium">Entradas</th>
              <th className="px-3 py-2 text-right font-medium">Saídas</th>
              <th className="px-3 py-2 text-right font-medium">Final</th>
              <th
                className="px-3 py-2 text-right font-medium"
                title={DICA_MINIMO}
                aria-label={`Mínimo — ${DICA_MINIMO}`}
              >
                Mínimo
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {months.map((month) => (
              <tr
                key={month.mes}
                className={cn(
                  "transition-colors hover:bg-accent/40",
                  month.negativo && "bg-destructive/5",
                )}
              >
                <td className="whitespace-nowrap px-3 py-2">
                  <Link
                    href={`/lancamentos?mes=${month.mes}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {formatMonthShort(month.mes)}
                  </Link>
                </td>
                <td className="tabular px-3 py-2 text-right">
                  {formatCurrency(month.saldoInicial)}
                </td>
                <td className="tabular px-3 py-2 text-right text-success">
                  {formatCurrency(month.entradas)}
                </td>
                <td className="tabular px-3 py-2 text-right text-error-text">
                  {formatCurrency(month.saidas)}
                </td>
                <td
                  className={cn(
                    "tabular px-3 py-2 text-right font-semibold",
                    month.saldoFinal < 0 && "text-error-text",
                  )}
                >
                  {formatCurrency(month.saldoFinal)}
                </td>
                <td
                  className={cn(
                    "tabular px-3 py-2 text-right",
                    month.minimo < 0 && "font-semibold text-error-text",
                  )}
                >
                  {formatCurrency(month.minimo)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-2 sm:hidden">
        {months.map((month) => (
          <li key={month.mes}>
            <Link
              href={`/lancamentos?mes=${month.mes}`}
              className={cn(
                "block rounded-xl border border-border bg-card p-3 text-sm",
                month.negativo && "border-destructive/40 bg-destructive/5",
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{formatMonthShort(month.mes)}</span>
                <span
                  className={cn(
                    "tabular font-semibold",
                    month.saldoFinal < 0 && "text-error-text",
                  )}
                >
                  {formatCurrency(month.saldoFinal)}
                </span>
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                inicial {formatCurrency(month.saldoInicial)} · entradas{" "}
                {formatCurrency(month.entradas)} · saídas{" "}
                {formatCurrency(month.saidas)}
              </span>
              <span
                className="mt-0.5 block text-xs text-muted-foreground"
                title={DICA_MINIMO}
              >
                mínimo{" "}
                <span
                  className={cn(
                    month.minimo < 0 && "font-semibold text-error-text",
                  )}
                >
                  {formatCurrency(month.minimo)}
                </span>
              </span>            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
