"use client";

import { useEffect } from "react";
import { useToast } from "@/components/ui/toast";
import { fraseDoAlerta } from "@/lib/finance/forecast-display";
import type { ForecastAlert, ForecastData } from "@/lib/db/queries/forecast";

/**
 * A situação da previsão aparece uma vez como toast, não como seção fixa.
 * O texto é o mesmo `fraseDoAlerta`, sempre a partir de hoje.
 */
export function ForecastSituationToast({ data }: { data: ForecastData }) {
  const { toast } = useToast();
  const hoje = data.projection.entrada.hoje;
  const alerta: ForecastAlert | null = data.alertas[0] ?? null;

  useEffect(() => {
    const pontos = data.projection.pontos.filter(
      (point) => point.data >= hoje,
    );
    const serie = pontos.length > 0 ? pontos : data.projection.pontos;
    const menor = serie.reduce(
      (minimo, point) => (point.saldo < minimo.saldo ? point : minimo),
      serie[0] ?? {
        data: hoje,
        saldo: data.projection.saldoInicial,
        porConta: {},
      },
    );

    toast({
      title: "Situação da previsão",
      description: fraseDoAlerta({
        menor: { saldo: menor.saldo, data: menor.data },
        margem: data.projection.margem,
        hoje,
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
      }),
      tone: alerta ? "warning" : "success",
      duration: 12000,
    });
    // Só quando a situação muda de fato; não a cada re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.projection.saldoInicial, data.alertas.length, data.prefs.margem]);

  return null;
}
