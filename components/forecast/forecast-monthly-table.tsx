"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { formatCurrency, formatMonthShort } from "@/lib/format";
import { fechamentoDoMes } from "@/lib/finance/forecast-display";
import type { ForecastMonth } from "@/lib/finance/forecast";
import { cn } from "@/lib/utils";

/** Mês corrente: o resumo mistura o que já aconteceu com o que ainda vem. */
const DICA_MINIMO = "No mês atual, inclui os dias anteriores a hoje.";

function Detalhes({ month }: { month: ForecastMonth }) {
  const fechamento = fechamentoDoMes(month);
  return (
    <div className="space-y-1 rounded-md bg-surface-low p-2 text-xs">
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">Saldo inicial</span>
        <span className="tabular">{formatCurrency(month.saldoInicial)}</span>
      </div>
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">Liberações de orçamento</span>
        <span className="tabular text-success">
          {formatCurrency(month.liberacoes)}
        </span>
      </div>
      <div className="flex justify-between gap-2 border-t border-border/70 pt-1">
        <span className="text-muted-foreground">
          Inicial + entradas + liberações − saídas
        </span>
        <span className="tabular font-medium">
          {formatCurrency(fechamento.calculado)}
        </span>
      </div>
      <p className="text-muted-foreground">
        {fechamento.fecha
          ? "Confere com o saldo final."
          : `Diferença de ${formatCurrency(fechamento.diferenca)} para o final.`}
      </p>
    </div>
  );
}

export function ForecastMonthlyTable({ months }: { months: ForecastMonth[] }) {
  return (
    <div className="space-y-2">
      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Mês</th>
              <th className="px-3 py-2 text-right font-medium">Entradas</th>
              <th className="px-3 py-2 text-right font-medium">Saídas</th>
              <th className="px-3 py-2 text-right font-medium">Saldo final</th>
              <th
                className="px-3 py-2 text-right font-medium"
                title={DICA_MINIMO}
                aria-label={`Mínimo — ${DICA_MINIMO}`}
              >
                Mínimo
              </th>
              <th className="px-3 py-2 text-right font-medium">
                <span className="sr-only">Detalhes</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {months.map((month) => (
              <tr
                key={month.mes}
                className={cn(
                  "align-top transition-colors hover:bg-accent/40",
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
                <td className="px-3 py-2 text-right">
                  <details className="group">
                    <summary
                      className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 text-muted-foreground underline-offset-4 hover:bg-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
                      aria-label={`Ver detalhes de ${formatMonthShort(month.mes)}`}
                    >
                      Ver detalhes
                      <ChevronDown
                        className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <div className="mt-1 w-56 text-left">
                      <Detalhes month={month} />
                    </div>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-2 sm:hidden">
        {months.map((month) => (
          <li key={month.mes}>
            <details
              className={cn(
                "group rounded-xl border border-border bg-card",
                month.negativo && "border-destructive/40 bg-destructive/5",
              )}
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 p-3 text-sm [&::-webkit-details-marker]:hidden">
                <span className="font-medium">{formatMonthShort(month.mes)}</span>
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "tabular font-semibold",
                      month.saldoFinal < 0 && "text-error-text",
                    )}
                  >
                    {formatCurrency(month.saldoFinal)}
                  </span>
                  <ChevronDown
                    className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </span>
              </summary>
              <div className="space-y-1 border-t border-border/70 px-3 py-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Entradas</span>
                  <span className="tabular text-success">
                    {formatCurrency(month.entradas)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Saídas</span>
                  <span className="tabular text-error-text">
                    {formatCurrency(month.saidas)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground" title={DICA_MINIMO}>
                    Mínimo
                  </span>
                  <span
                    className={cn(
                      "tabular",
                      month.minimo < 0 && "font-semibold text-error-text",
                    )}
                  >
                    {formatCurrency(month.minimo)}
                  </span>
                </div>
                <Detalhes month={month} />
                <Link
                  href={`/lancamentos?mes=${month.mes}`}
                  className="mt-1 inline-flex min-h-12 items-center underline-offset-4 hover:underline"
                >
                  Ver lançamentos de {formatMonthShort(month.mes)}
                </Link>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
