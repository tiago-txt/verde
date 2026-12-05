"use client";

import { cn } from "@/lib/utils";

export type ForecastLegendItem = {
  tipo: "linha" | "linha-tracejada" | "area" | "margem" | "abaixo";
  rotulo: string;
};

const AMOSTRAS: Record<ForecastLegendItem["tipo"], React.ReactNode> = {
  linha: (
    <span aria-hidden className="h-0.5 w-5 shrink-0 rounded-full bg-chart-line" />
  ),
  "linha-tracejada": (
    <span
      aria-hidden
      className="w-5 shrink-0 border-t border-dashed border-outline"
    />
  ),
  area: (
    <span aria-hidden className="h-2.5 w-5 shrink-0 rounded-sm bg-warning/30" />
  ),
  margem: (
    <span
      aria-hidden
      className="w-5 shrink-0 border-t border-dashed border-chart-margin"
    />
  ),
  abaixo: (
    <span
      aria-hidden
      className="h-2.5 w-5 shrink-0 rounded-sm bg-chart-margin/10"
    />
  ),
};

/**
 * Legenda do gráfico da Previsão e da simulação. As amostras usam os mesmos
 * tokens das séries, para quem imprime em preto e branco ainda ter o rótulo.
 */
export function ForecastLegend({
  itens,
  className,
}: {
  itens: ForecastLegendItem[];
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground",
        className,
      )}
    >
      {itens.map((item) => (
        <li key={item.rotulo} className="inline-flex items-center gap-1.5">
          {AMOSTRAS[item.tipo]}
          {item.rotulo}
        </li>
      ))}
    </ul>
  );
}
