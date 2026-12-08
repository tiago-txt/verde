"use client";

import { useState } from "react";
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
  /** Cartão vinculado (para o dia de fechamento), se houver. */
  value: string | null;
  onChange: (cardId: string | null) => void;
};

/**
 * Vínculo opcional a um cartão só para copiar o dia de fechamento. Fica como
 * um símbolo ao lado da data — é detalhe, não merece um campo próprio. A lista
 * abre em popover com a pastilha de cada cartão.
 */
export function BudgetCardLink({
  id,
  cards,
  value,
  onChange,
}: BudgetCardLinkProps) {
  const [open, setOpen] = useState(false);
  const ativos = cards.filter((card) => !card.arquivado);
  const selecionado = cards.find((card) => card.id === value) ?? null;

  function pick(cardId: string | null) {
    onChange(cardId);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-haspopup="dialog"
          aria-label={
            selecionado
              ? `Fechamento do cartão ${selecionado.nome}`
              : "Ativar o fechamento de um cartão"
          }
          className={cn(
            "flex h-11 w-full items-center gap-2 rounded-lg border px-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-12 sm:w-11 sm:justify-center sm:px-0",
            selecionado
              ? "border-primary/50 bg-primary/10 text-primary"
              : "border-input bg-surface-lowest text-muted-foreground hover:bg-accent hover:text-foreground",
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
              size="xs"
            />
          ) : (
            <CreditCard className="h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1 truncate text-foreground sm:hidden">
            {selecionado ? selecionado.nome : "Nenhum"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[300px] p-2">
        <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">
          Usar o fechamento de um cartão
        </p>
        <div className="space-y-1.5">
          {selecionado && (
            <button
              type="button"
              onClick={() => pick(null)}
              className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">Usar a data digitada</span>
            </button>
          )}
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
                onClick={() => pick(card.id)}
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
