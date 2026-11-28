"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  fraseDoAlerta,
  resumoDoTopo,
} from "@/lib/finance/forecast-display";
import type { ForecastAlert, ForecastData } from "@/lib/db/queries/forecast";

/**
 * Alerta em UMA frase, acima do gráfico. Reaproveita início, fim, menor saldo,
 * causas e recuperação já calculados — não recalcula nada.
 */
export function ForecastAlertLine({
  data,
  onVerMovimentacoes,
}: {
  data: ForecastData;
  onVerMovimentacoes: () => void;
}) {
  const resumo = resumoDoTopo(data.projection);
  const alerta: ForecastAlert | null = data.alertas[0] ?? null;
  const negativo = resumo.situacao === "negativo";
  const atencao = resumo.situacao === "atencao";

  const frase = fraseDoAlerta({
    menor: resumo.menor,
    margem: data.projection.margem,
    hoje: data.projection.entrada.hoje,
    periodo: alerta
      ? {
          inicio: alerta.inicio,
          fim: alerta.fim,
          menorSaldo: alerta.menorSaldo,
          menorData: alerta.menorData,
        }
      : null,
    recuperacao: alerta?.recuperacao
      ? {
          data: alerta.recuperacao.data,
          evento: { descricao: alerta.recuperacao.evento.descricao },
        }
      : null,
  });

  return (
    <div
      className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
        negativo
          ? "border-destructive/40 bg-destructive/5"
          : atencao
            ? "border-warning/40 bg-warning/5"
            : "border-success/40 bg-success/5"
      }`}
    >
      <p className="flex items-start gap-2 text-sm">
        {negativo ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-error-text" aria-hidden />
        ) : atencao ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
        )}
        <span aria-live="polite">{frase}</span>
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {alerta?.recuperacao && (
          <span className="text-xs text-muted-foreground">
            recupera em {formatDate(alerta.recuperacao.data)}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-12 shrink-0 sm:h-9"
          onClick={onVerMovimentacoes}
        >
          Ver movimentações
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/** Alternativa quando não há alerta: só a frase com âncora para Lançamentos. */
export function ForecastNoAlertLine({
  menorSaldo,
  menorData,
}: {
  menorSaldo: number;
  menorData: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-success/40 bg-success/5 p-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
        <span>
          Nenhum mês abaixo da margem. Menor saldo de{" "}
          {formatCurrency(menorSaldo)} em {formatDate(menorData)}.
        </span>
      </p>
      <Button asChild variant="outline" className="h-12 shrink-0 sm:h-9">
        <Link href="/lancamentos">
          Ver movimentações
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Button>
    </div>
  );
}
