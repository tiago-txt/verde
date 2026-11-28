"use client";

import {
  AlertTriangle,
  CalendarDays,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { formatCurrency, formatDate, formatMonthShort } from "@/lib/format";
import { resumoDoTopo } from "@/lib/finance/forecast-display";
import type { ForecastProjection } from "@/lib/finance/forecast";

const SITUACOES = {
  positivo: {
    rotulo: "Positivo",
    detalhe: "sem saldo negativo",
    icone: TrendingUp,
    classe: "border-success/40 bg-success/5",
    texto: "text-success",
  },
  atencao: {
    rotulo: "Atenção",
    detalhe: "abaixo da margem",
    icone: AlertTriangle,
    classe: "border-warning/40 bg-warning/5",
    texto: "text-warning",
  },
  negativo: {
    rotulo: "Negativo",
    detalhe: "há período negativo",
    icone: TrendingDown,
    classe: "border-destructive/40 bg-destructive/5",
    texto: "text-error-text",
  },
} as const;

/**
 * Quatro cartões de resposta, sempre com números que já existem na série.
 * Não recalcula saldo: só lê `resumoDoTopo`.
 */
export function ForecastSummaryCards({
  projection,
}: {
  projection: ForecastProjection;
}) {
  const resumo = resumoDoTopo(projection);
  const hoje = projection.entrada.hoje;
  const situacao = SITUACOES[resumo.situacao];
  const IconeSituacao = situacao.icone;
  const quando =
    resumo.menor.data === hoje
      ? "hoje"
      : formatDate(resumo.menor.data);

  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <div className="rounded-xl border border-border bg-card p-2.5 sm:p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Saldo hoje
        </p>
        <p className="tabular mt-1 text-base font-semibold sm:text-lg">
          {formatCurrency(resumo.saldoHoje)}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-2.5 sm:p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Menor saldo
        </p>
        <p className="tabular mt-1 text-base font-semibold sm:text-lg">
          {formatCurrency(resumo.menor.saldo)}
        </p>
        <p className="text-xs text-muted-foreground">em {quando}</p>
      </div>

      <div className="rounded-xl border border-border bg-card p-2.5 sm:p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Saldo em {formatMonthShort(resumo.final.mes)}
        </p>
        <p className="tabular mt-1 text-base font-semibold sm:text-lg">
          {formatCurrency(resumo.final.saldo)}
        </p>
      </div>

      <div className={`rounded-xl border p-2.5 sm:p-3 ${situacao.classe}`}>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <IconeSituacao className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Situação
        </p>
        <p className={`mt-1 text-base font-semibold sm:text-lg ${situacao.texto}`}>
          {situacao.rotulo}
        </p>
        <p className="text-xs text-muted-foreground">{situacao.detalhe}</p>
      </div>
    </div>
  );
}
