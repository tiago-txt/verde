"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TransactionListItem } from "@/lib/db/queries/transactions";
import type { Scope } from "@/lib/finance/scopes";
import { formatCurrency, formatDate } from "@/lib/format";

type ScopeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "edit" | "delete";
  transaction: TransactionListItem | null;
  onSelect: (scope: Scope, options?: { aplicarValor?: boolean }) => void;
  /** Alcances oferecidos; por padrão, os três. */
  scopes?: Scope[];
  /** Observação extra, ex.: mudança de data em parcelamento. */
  note?: string;
  /**
   * Série fixa com valor não alterado: pergunta se o valor deve valer para as
   * próximas ocorrências ou se cada uma mantém o próprio valor.
   */
  valuePrompt?: { valor: number } | null;
};

export function ScopeDialog({
  open,
  onOpenChange,
  mode,
  transaction,
  onSelect,
  scopes = mode === "delete"
    ? ["single", "future", "all"]
    : ["single", "future"],
  note,
  valuePrompt,
}: ScopeDialogProps) {
  const [applyValue, setApplyValue] = useState(false);

  useEffect(() => {
    if (!open) setApplyValue(false);
  }, [open]);

  if (!transaction) return null;

  const isInstallment =
    Boolean(transaction.parcelaGrupoId) &&
    (transaction.parcelaTotal ?? 0) > 1;
  const singleLabel = isInstallment ? "Só esta parcela" : "Só este lançamento";
  const futureLabel = isInstallment
    ? "Esta e as próximas parcelas"
    : "Este e os próximos";
  const allLabel = isInstallment ? "Todas as parcelas" : "Todos os lançamentos";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "edit" ? "Editar lançamento" : "Excluir lançamento"}
          </DialogTitle>
          <DialogDescription>
            <span className="block font-medium text-foreground">
              {transaction.descricao}
            </span>
            {formatDate(transaction.data)}
            {isInstallment
              ? ` · Parcela ${transaction.parcelaAtual}/${transaction.parcelaTotal}`
              : transaction.recorrenciaId
                ? " · lançamento recorrente"
                : ""}
            <span className="mt-2 block">
              {mode === "edit"
                ? "Escolha o alcance da alteração."
                : "Escolha quais lançamentos serão excluídos. Esta ação não pode ser desfeita pela interface."}
            </span>
            {note && (
              <span className="mt-2 block text-xs text-muted-foreground">
                {note}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {valuePrompt && scopes.includes("future") && (
            <label
              className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3"
              onClick={(event) => {
                // O clique no próprio checkbox é tratado pelo Radix.
                if (
                  (event.target as HTMLElement).closest(
                    '[role="checkbox"]',
                  )
                ) {
                  return;
                }
                setApplyValue((value) => !value);
              }}
            >
              <Checkbox
                contrast
                checked={applyValue}
                onCheckedChange={(checked) =>
                  setApplyValue(checked === true)
                }
                className="mt-0.5"
              />
              <span>
                <span className="block text-sm font-medium">
                  Aplicar o valor de {formatCurrency(valuePrompt.valor)} às
                  próximas ocorrências
                </span>
                <span className="block text-xs text-muted-foreground">
                  Desmarcado, cada ocorrência mantém o próprio valor.
                </span>
              </span>
            </label>
          )}

          {scopes.includes("single") && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-14 w-full items-start justify-start whitespace-normal px-4 py-3 text-left"
              onClick={() => onSelect("single")}
            >
              <CalendarDays className="h-4 w-4" />
              <span>
                <span className="block font-medium">{singleLabel}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  Apenas a ocorrência de {formatDate(transaction.data)}.
                </span>
              </span>
            </Button>
          )}

          {scopes.includes("future") && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-14 w-full items-start justify-start whitespace-normal px-4 py-3 text-left"
              onClick={() =>
                onSelect("future", { aplicarValor: applyValue })
              }
            >
              <Repeat className="h-4 w-4" />
              <span>
                <span className="block font-medium">{futureLabel}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {isInstallment
                    ? "Esta parcela e as seguintes."
                    : "Esta data e todas as ocorrências futuras."}
                </span>
              </span>
            </Button>
          )}

          {scopes.includes("all") && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-14 w-full items-start justify-start whitespace-normal px-4 py-3 text-left"
              onClick={() => onSelect("all")}
            >
              <Trash2 className="h-4 w-4" />
              <span>
                <span className="block font-medium">{allLabel}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  Inclui ocorrências passadas.
                </span>
              </span>
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
