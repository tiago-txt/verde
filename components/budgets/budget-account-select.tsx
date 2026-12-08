"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { EntityTile } from "@/components/entity-tile";
import { CONTROLE } from "@/components/ui/form-layout";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import type { BudgetAccountOption } from "@/lib/db/queries/budgets";
import { cn } from "@/lib/utils";

type BudgetAccountSelectProps = {
  id: string;
  /** Conta exibida; vem resolvida por `contaDaReserva` quando não há escolha. */
  selected: BudgetAccountOption | null;
  accounts: BudgetAccountOption[];
  onChange: (id: string) => void;
  "aria-describedby"?: string;
};

/**
 * Escolha da conta que fica com o valor reservado. Mostra a pastilha da conta
 * (mesma cor e ícone das outras telas) e nunca oferece uma opção "principal"
 * abstrata: a conta padrão já aparece pelo nome.
 */
export function BudgetAccountSelect({
  id,
  selected,
  accounts,
  onChange,
  "aria-describedby": ariaDescribedBy,
}: BudgetAccountSelectProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);

  function pick(accountId: string) {
    onChange(accountId);
    setOpen(false);
  }

  const list = (
    <div className="space-y-1.5">
      {accounts.length === 0 && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          Nenhuma conta disponível.
        </p>
      )}
      {accounts.map((account) => {
        const active = account.id === selected?.id;
        return (
          <button
            key={account.id}
            type="button"
            onClick={() => pick(account.id)}
            disabled={account.arquivada && !active}
            aria-pressed={active}
            className={cn(
              "flex min-h-12 w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "border-primary/50 bg-primary/10"
                : "border-border hover:bg-accent",
              account.arquivada && !active && "opacity-50",
            )}
          >
            <EntityTile
              kind="conta"
              entity={{
                id: account.id,
                nome: account.nome,
                cor: account.cor,
                icone: account.icone,
              }}
              size="xs"
            />
            <span className="min-w-0 flex-1 truncate text-sm">
              {account.nome}
              {account.arquivada && (
                <span className="ml-1 text-xs text-muted-foreground">
                  (arquivada)
                </span>
              )}
            </span>
            {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
          </button>
        );
      })}
    </div>
  );

  const trigger = (
    <button
      id={id}
      type="button"
      onClick={() => setOpen(true)}
      aria-haspopup="dialog"
      aria-describedby={ariaDescribedBy}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg border border-input bg-surface-lowest px-2.5 text-left text-sm shadow-sm transition-colors hover:bg-accent/40 focus-visible:border-primary-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        CONTROLE,
      )}
    >
      <EntityTile
        kind="conta"
        entity={
          selected
            ? {
                id: selected.id,
                nome: selected.nome,
                cor: selected.cor,
                icone: selected.icone,
              }
            : undefined
        }
        size="xs"
      />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          !selected && "text-muted-foreground",
        )}
      >
        {selected?.nome ?? "Escolha a conta"}
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );

  if (isMobile) {
    return (
      <>
        {trigger}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            className="max-h-[min(85dvh,var(--verde-sheet-max-h,85dvh))] overflow-hidden p-0"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <DialogHeader className="shrink-0 border-b border-border px-4 py-3 pr-10">
              <DialogTitle>Conta da reserva</DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{list}</div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] p-2">
        {list}
      </PopoverContent>
    </Popover>
  );
}
