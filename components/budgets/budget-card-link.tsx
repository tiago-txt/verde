"use client";

import { Check, CreditCard } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { EntityTile } from "@/components/entity-tile";
import type { BudgetCardOption } from "@/lib/db/queries/budgets";
import { cn } from "@/lib/utils";

type BudgetCardLinkProps = {
  id: string;
  cards: BudgetCardOption[];
  /** Cartão escolhido, se houver. */
  value: string | null;
  onChange: (cardId: string | null) => void;
  /** Altura de controle do formulário (`CONTROLE`). */
  className?: string;
};

/**
 * Campo "Cartão": escolher um cartão copia o dia de fechamento dele para o
 * campo de data e mantém o mês. O cartão fica salvo no orçamento, mas não
 * filtra gasto nenhum — é o atalho para não digitar o dia.
 *
 * Tem a mesma altura e a mesma cara dos outros campos (borda, fundo e texto
 * do projeto); o select nativo não aceita pastilha por opção, por isso a lista
 * abre em popover.
 */
export function BudgetCardLink({
  id,
  cards,
  value,
  onChange,
  className,
}: BudgetCardLinkProps) {
  const ativos = cards.filter((card) => !card.arquivado);
  const selecionado = cards.find((card) => card.id === value) ?? null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-haspopup="dialog"
          className={cn(
            "flex w-full items-center gap-2 rounded-lg border border-input bg-surface-lowest px-2.5 text-left text-sm shadow-sm transition-colors hover:bg-accent/40 focus-visible:border-primary-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          {selecionado ? (
            <EntityTile
              kind="cartao"
              entity={{
                id: selecionado.id,
                nome: selecionado.nome,
                cor: selecionado.cor,
                icone: selecionado.icone,
              }}
              size="xxs"
            />
          ) : (
            <CreditCard
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              !selecionado && "text-muted-foreground",
            )}
          >
            {selecionado ? selecionado.nome : "Nenhum"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[300px] p-2">
        <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">
          Copia o dia de fechamento do cartão
        </p>
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-pressed={!selecionado}
            className={cn(
              "flex min-h-12 w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              !selecionado
                ? "border-primary/50 bg-primary/10"
                : "border-border hover:bg-accent",
            )}
          >
            <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">Nenhum</span>
            {!selecionado && (
              <Check className="h-4 w-4 shrink-0 text-primary" />
            )}
          </button>
          {ativos.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              Nenhum cartão ativo.
            </p>
          )}
          {ativos.map((card) => {
            const active = card.id === value;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onChange(card.id)}
                aria-pressed={active}
                className={cn(
                  "flex min-h-12 w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary/50 bg-primary/10"
                    : "border-border hover:bg-accent",
                )}
              >
                <EntityTile
                  kind="cartao"
                  entity={{
                    id: card.id,
                    nome: card.nome,
                    cor: card.cor,
                    icone: card.icone,
                  }}
                  size="xs"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{card.nome}</span>
                  <span className="block text-xs text-muted-foreground">
                    fecha no dia {card.diaFechamento}
                  </span>
                </span>
                {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
