"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/**
 * Alavanca do simulador: um cartão recolhível com switch próprio.
 *
 * Recolhida mostra o resumo do que está configurado ("R$ 3.500 em 21x ·
 * Banco Inter"); aberta mostra os campos. O switch liga/desliga a alavanca
 * sem perder o que já foi preenchido.
 */
export function ForecastSkill({
  titulo,
  descricao,
  icone: Icone,
  ativa,
  onAtivaChange,
  resumo,
  aberta,
  onAbertaChange,
  desabilitada,
  children,
}: {
  titulo: string;
  descricao: string;
  icone: LucideIcon;
  ativa: boolean;
  onAtivaChange: (ativa: boolean) => void;
  resumo: string | null;
  aberta: boolean;
  onAbertaChange: (aberta: boolean) => void;
  /** Sem opções disponíveis: o cartão fica apagado e não abre. */
  desabilitada?: boolean;
  children: React.ReactNode;
}) {
  const abrir = aberta && ativa && !desabilitada;

  function alternarAbertura() {
    if (desabilitada) return;
    if (!ativa) {
      // Ligar já abre: quem tocou no título quer configurar.
      onAtivaChange(true);
      onAbertaChange(true);
      return;
    }
    onAbertaChange(!abrir);
  }

  return (
    <section
      className={cn(
        "rounded-xl border transition-colors",
        ativa && !desabilitada
          ? "border-primary/40 bg-primary/5"
          : "border-border bg-card",
        desabilitada && "opacity-60",
      )}
    >
      <div className="flex items-start gap-2 p-3">
        <span
          className={cn(
            "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg",
            ativa && !desabilitada
              ? "bg-primary/15 text-primary"
              : "bg-muted text-muted-foreground",
          )}
        >
          <Icone className="h-4 w-4" aria-hidden />
        </span>

        <button
          type="button"
          onClick={alternarAbertura}
          aria-expanded={abrir}
          aria-controls={`skill-${titulo}`}
          disabled={desabilitada}
          className="min-h-12 min-w-0 flex-1 text-left disabled:cursor-default"
        >
          <span className="block text-sm font-medium">{titulo}</span>
          <span className="block text-xs text-muted-foreground">
            {desabilitada
              ? descricao
              : ativa && resumo
                ? resumo
                : descricao}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <Switch
            contrast
            className="tap-48"
            checked={ativa}
            disabled={desabilitada}
            onCheckedChange={(proxima) => {
              onAtivaChange(proxima);
              if (proxima) onAbertaChange(true);
            }}
            aria-label={`Ativar ${titulo.toLowerCase()}`}
          />
          {ativa && !desabilitada && (
            <button
              type="button"
              onClick={() => onAbertaChange(!abrir)}
              aria-label={abrir ? `Recolher ${titulo.toLowerCase()}` : `Abrir ${titulo.toLowerCase()}`}
              aria-expanded={abrir}
              className="grid h-12 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
            >
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  abrir && "rotate-180",
                )}
                aria-hidden
              />
            </button>
          )}
        </div>
      </div>

      {abrir && (
        <div
          id={`skill-${titulo}`}
          className="space-y-3 border-t border-border/70 p-3"
        >
          {children}
        </div>
      )}
    </section>
  );
}
