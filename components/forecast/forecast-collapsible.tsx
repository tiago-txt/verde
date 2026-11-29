"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Seção que abre e fecha, com o resumo visível mesmo recolhida.
 *
 * O cabeçalho é o próprio botão (área de toque de 48px) e `aria-controls`
 * aponta para o conteúdo. Recolhida por padrão: o resumo mensal e o mês a mês
 * são tabelas longas que empurram o resto da tela.
 */
export function ForecastCollapsible({
  titulo,
  resumo,
  abertoInicial = false,
  children,
}: {
  titulo: string;
  /** Uma linha com o essencial, para quando estiver recolhida. */
  resumo?: React.ReactNode;
  abertoInicial?: boolean;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const id = useId();

  return (
    <div className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setAberto((atual) => !atual)}
        aria-expanded={aberto}
        aria-controls={id}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="text-sm font-semibold">{titulo}</span>
          {resumo && (
            <span className="truncate text-xs text-muted-foreground">
              {resumo}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            aberto && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {aberto && (
        <div id={id} className="border-t border-border/70 p-3">
          {children}
        </div>
      )}
    </div>
  );
}
