"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarClock,
  Check,
  Loader2,
  Pencil,
  Trash2,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormError } from "@/components/form-feedback";
import { useToast } from "@/components/ui/toast";
import {
  closeBudgetCycleAction,
  deleteBudgetAction,
  moveBudgetCycleAction,
  reopenBudgetCycleAction,
  setBudgetArchivedAction,
} from "@/lib/actions/budgets";
import type { BudgetCycleDetail } from "@/lib/db/queries/budgets";
import { formatCurrency, formatDate, formatMonthTitle } from "@/lib/format";
import { addMonths, todayISO } from "@/lib/dates";
import {
  mensagemMotivoNaoMover,
  motivoParaNaoMoverCiclo,
} from "@/lib/finance/budgets";
import { EntityTile } from "@/components/entity-tile";
import { cn } from "@/lib/utils";
import { purchaseEditHref } from "@/lib/navigation/overlays";
import { BudgetProgress } from "./budget-progress";
import { descricaoDoPeriodo, periodicidadeLabel } from "./budget-period";
import { MoveCycleIcon } from "./move-cycle-icon";

type BudgetDetailDialogProps = {
  detail: BudgetCycleDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: () => void;
  /** Destino ao fechar a edição de uma compra; padrão: detalhe em Orçamentos. */
  transactionReturnTo?: string;
  /** Chamado antes de abrir a compra (para guardar a rolagem de origem). */
  onTransactionNavigate?: () => void;
};

export function BudgetDetailDialog({
  detail,
  open,
  onOpenChange,
  onEdit,
  transactionReturnTo,
  onTransactionNavigate,
}: BudgetDetailDialogProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [moveOpen, setMoveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const moveRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setMoveOpen(false);
      setConfirmDelete(false);
      setError(null);
    }
  }, [open]);

  // O bloco fica no fim do painel, abaixo da dobra em telas baixas: sem rolar
  // até ele, abrir "Mover ciclo" parece não fazer nada.
  useEffect(() => {
    if (!moveOpen) return;
    moveRef.current?.scrollIntoView({ block: "nearest" });
  }, [moveOpen]);

  if (!detail) return null;

  const summary = detail.resumo;
  const budgetReturnTo =
    transactionReturnTo ??
    `/limite-de-gastos?ciclo=${summary.ciclo}&abrirOrcamento=${summary.id}${
      summary.arquivado ? "&arquivados=1" : ""
    }`;
  const percent =
    summary.limite > 0
      ? Math.round((summary.gasto / summary.limite) * 100)
      : summary.gasto > 0
        ? 100
        : 0;
  const cycleEnded = summary.fechamento <= todayISO();
  const automaticReleased =
    !summary.fechado && !summary.sobraApenasAoFechar && cycleEnded;

  const cicloLongo = summary.periodicidadeMeses !== 1;
  const fatos = {
    ciclo: summary.ciclo,
    dataInicio: summary.dataInicio,
    mesAtual: todayISO().slice(0, 7),
    periodicidadeMeses: summary.periodicidadeMeses,
    gastoDoCiclo: summary.gasto,
    cicloAjustado: Boolean(summary.exception) || summary.fechado,
    // A visão mensal só conhece o gasto deste ciclo; para série longa, um gasto
    // no ciclo já bloqueia (não adianta consultar o resto sem um endpoint).
    gastoNaSerie: cicloLongo ? summary.gasto !== 0 : false,
  } as const;
  const motivoAdiar = motivoParaNaoMoverCiclo({ ...fatos, delta: 1 });
  const motivoAdiantar = motivoParaNaoMoverCiclo({ ...fatos, delta: -1 });

  function mover(delta: -1 | 1) {
    run(
      () =>
        moveBudgetCycleAction({
          budgetId: summary.id,
          ciclo: summary.ciclo,
          delta,
        }),
      {
        success: cicloLongo
          ? `Orçamento movido um mês.`
          : delta > 0
            ? `Ciclo movido para ${formatMonthTitle(addMonths(summary.ciclo, 1))}.`
            : `Ciclo movido para ${formatMonthTitle(addMonths(summary.ciclo, -1))}.`,
        close: true,
      },
    );
  }

  function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    options?: { success?: string; close?: boolean },
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "Não foi possível concluir a ação.");
        return;
      }
      if (options?.success) {
        toast({ description: options.success, tone: "success" });
      }
      if (options?.close) onOpenChange(false);
      router.refresh();
    });
  }

  function toggleCycleClosure() {
    const input = { budgetId: summary.id, ciclo: summary.ciclo };
    if (summary.fechado) {
      run(() => reopenBudgetCycleAction(input), {
        success: "Ciclo reaberto: a sobra voltou a ficar reservada.",
      });
      return;
    }
    run(() => closeBudgetCycleAction(input), {
      success: "Ciclo fechado: a sobra foi consolidada na previsão.",
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent variant="right-panel">
          <div className="flex-1 space-y-5 overflow-y-auto p-5 pt-14 sm:pt-14">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <EntityTile
                  kind="orcamento"
                  entity={{
                    id: summary.id,
                    nome: summary.nome,
                    cor: summary.cor,
                    icone: summary.icone,
                  }}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-lg">
                    {summary.nome}
                  </DialogTitle>
                  <DialogDescription>
                    {formatMonthTitle(summary.ciclo)} ·{" "}
                    {formatDate(summary.inicio).slice(0, 5)} a{" "}
                    {formatDate(summary.fim).slice(0, 5)}
                    {summary.periodicidadeMeses > 1
                      ? ` · ${descricaoDoPeriodo(summary.periodicidadeMeses)}`
                      : ""}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  Fecha em {formatDate(summary.fechamento)}
                </Badge>
                {summary.estouro > 0 && (
                  <Badge variant="destructive">
                    <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                    Estourou
                  </Badge>
                )}
                {summary.estouro === 0 &&
                  summary.restante === 0 &&
                  summary.gasto > 0 && (
                    <Badge variant="warning">Consumido</Badge>
                  )}
                {summary.arquivado && <Badge variant="secondary">Arquivado</Badge>}
                {summary.antecedenciaCiclos === 1 && (
                  <Badge variant="secondary">1 ciclo antes</Badge>
                )}
              </div>
            </DialogHeader>

            <FormError message={error} />

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Limite</p>
                <p className="tabular text-sm font-semibold">
                  {formatCurrency(summary.limite)}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Gasto</p>
                <p className="tabular text-sm font-semibold">
                  {formatCurrency(summary.gasto)}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">
                  {summary.estouro > 0 ? "Estouro" : "Restante"}
                </p>
                <p
                  className={cn(
                    "tabular text-sm font-semibold",
                    summary.estouro > 0
                      ? "text-destructive"
                      : summary.restante === 0
                        ? "text-warning"
                        : "text-success",
                  )}
                >
                  {formatCurrency(
                    summary.estouro > 0 ? summary.estouro : summary.restante,
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Consumo</p>
                <p className="tabular text-sm font-semibold">{percent}%</p>
              </div>
            </div>

            <BudgetProgress
              gasto={summary.gasto}
              limite={summary.limite}
              label={`Consumo do orçamento ${summary.nome}`}
            />

            <div className="rounded-lg border border-border p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium">Fechamento do ciclo</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {summary.fechado
                      ? "Ciclo fechado: a sobra já entrou na previsão."
                      : automaticReleased
                        ? "Ciclo encerrado: a sobra já foi liberada automaticamente."
                        : summary.sobraApenasAoFechar
                          ? "Ciclo aberto: o restante fica reservado até você fechar. Você pode fechar antes do fim."
                          : "Ciclo aberto: no fim, a sobra é liberada automaticamente. Você pode fechar antes para liberar agora."}
                  </p>
                </div>
                <Badge variant={summary.fechado ? "secondary" : "outline"}>
                  {summary.fechado ? "Fechado" : "Aberto"}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {summary.fechado
                  ? "Restante consolidado"
                  : automaticReleased
                    ? "Sobra liberada"
                    : summary.sobraApenasAoFechar
                      ? "Reservado até o fechamento"
                      : "Restante do ciclo"}
                :{" "}
                <span className="font-medium text-foreground">
                  {formatCurrency(summary.restante)}
                </span>
              </p>
              {summary.fechado && summary.fechadoEm && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Consolidado em {formatDate(summary.fechadoEm)}.
                </p>
              )}
              <Button
                type="button"
                variant={summary.fechado ? "outline" : "default"}
                className="mt-3 h-11 w-full sm:h-9"
                onClick={toggleCycleClosure}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : summary.fechado ? (
                  <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                {summary.fechado ? "Reabrir ciclo" : "Fechar ciclo"}
              </Button>
              {!summary.fechado && summary.inicio > todayISO() && (
                <p className="mt-1 text-xs text-muted-foreground">
                  O ciclo ainda não começou; a sobra será liberada em{" "}
                  {formatDate(summary.inicio)}.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Categorias
              </p>
              <div className="flex flex-wrap gap-1.5">
                {summary.categories.map((category) => (
                  <Badge key={category.id} variant="outline">
                    <span
                      className="mr-1 h-2 w-2 rounded-full"
                      style={{ backgroundColor: category.cor }}
                    />
                    {category.nome}
                  </Badge>
                ))}
              </div>
              {summary.contaNome && (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  Reserva em {summary.contaNome}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">
                  Lançamentos do ciclo
                </p>
                <span className="text-xs text-muted-foreground">
                  {detail.transactions.length}
                </span>
              </div>

              {detail.transactions.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                  Nenhum lançamento consumiu este ciclo.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {detail.transactions.map((transaction) => (
                    <Link
                      key={transaction.id}
                      href={purchaseEditHref(budgetReturnTo, {
                        id: transaction.id,
                        mes: transaction.data.slice(0, 7),
                      })}
                      scroll={pathname !== "/lancamentos"}
                      onClick={() => onTransactionNavigate?.()}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-accent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate">
                          {transaction.descricao}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(transaction.data)}
                          {transaction.categoriaNome
                            ? ` · ${transaction.categoriaNome}`
                            : ""}
                          {transaction.viaFatura
                            ? ` · via fatura de ${formatDate(transaction.viaFatura).slice(0, 5)}`
                            : ""}
                          {transaction.pago ? " · pago" : ""}
                        </span>
                      </span>
                      <span className="tabular shrink-0 text-destructive">
                        {formatCurrency(transaction.valor)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {confirmDelete && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <p className="font-medium">Excluir {summary.nome}?</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Escolha o alcance. Lançamentos nunca são apagados.
                </p>
                <div className="mt-3 grid gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 justify-start"
                    onClick={() =>
                      run(
                        () =>
                          deleteBudgetAction({
                            id: summary.id,
                            ciclo: summary.ciclo,
                            scope: "single",
                          }),
                        {
                          success: "Ciclo excluído.",
                          close: true,
                        },
                      )
                    }
                    disabled={isPending}
                  >
                    Só este ciclo ({formatMonthTitle(summary.ciclo)})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 justify-start"
                    onClick={() =>
                      run(
                        () =>
                          deleteBudgetAction({
                            id: summary.id,
                            ciclo: summary.ciclo,
                            scope: "future",
                          }),
                        {
                          success: "Série encerrada a partir deste ciclo.",
                          close: true,
                        },
                      )
                    }
                    disabled={isPending}
                  >
                    Este e os próximos
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-11 justify-start"
                    onClick={() =>
                      run(
                        () =>
                          deleteBudgetAction({
                            id: summary.id,
                            scope: "all",
                          }),
                        {
                          success: "Orçamento excluído.",
                          close: true,
                        },
                      )
                    }
                    disabled={isPending}
                  >
                    Todos (série inteira)
                  </Button>
                </div>
                <div className="mt-2 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-11 sm:h-9"
                    onClick={() => setConfirmDelete(false)}
                    disabled={isPending}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            )}

            {moveOpen && (
              <div
                ref={moveRef}
                className="space-y-2 rounded-lg border border-border p-3"
              >
                <p className="text-xs font-medium">Mover o orçamento de mês</p>
                <p className="text-xs text-muted-foreground">
                  {cicloLongo
                    ? `O orçamento é ${periodicidadeLabel(summary.periodicidadeMeses).toLowerCase()} e todos os ciclos andam um mês juntos.`
                    : `O ciclo sai de ${formatMonthTitle(summary.ciclo)} e os seguintes andam um mês junto. Ciclos anteriores não mudam.`}
                </p>
                <div className="grid gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 justify-start"
                    onClick={() => mover(1)}
                    disabled={isPending || Boolean(motivoAdiar)}
                  >
                    <MoveCycleIcon direction="forward" className="h-4 w-4" />
                    {cicloLongo
                      ? "Adiar um mês"
                      : `Adiar para ${formatMonthTitle(addMonths(summary.ciclo, 1))}`}
                  </Button>
                  {motivoAdiar && (
                    <p className="text-xs text-muted-foreground">
                      {mensagemMotivoNaoMover(motivoAdiar)}
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 justify-start"
                    onClick={() => mover(-1)}
                    disabled={isPending || Boolean(motivoAdiantar)}
                  >
                    <MoveCycleIcon direction="back" className="h-4 w-4" />
                    {cicloLongo
                      ? "Adiantar um mês"
                      : `Adiantar para ${formatMonthTitle(addMonths(summary.ciclo, -1))}`}
                  </Button>
                  {motivoAdiantar && (
                    <p className="text-xs text-muted-foreground">
                      {mensagemMotivoNaoMover(motivoAdiantar)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-row items-center justify-between border-t border-border p-3">
            <div className="flex flex-wrap items-center gap-1">
              {onEdit && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm" className="h-11 sm:h-9"
                  onClick={onEdit}
                  disabled={isPending}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm" className="h-11 sm:h-9"
                onClick={() => setMoveOpen((current) => !current)}
                disabled={isPending}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Mover ciclo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm" className="h-11 sm:h-9"
                onClick={() =>
                  run(
                    () =>
                      setBudgetArchivedAction({
                        id: summary.id,
                        arquivado: !summary.arquivado,
                      }),
                    {
                      success: summary.arquivado
                        ? "Orçamento desarquivado."
                        : "Orçamento arquivado.",
                      close: true,
                    },
                  )
                }
                disabled={isPending}
              >
                {summary.arquivado ? (
                  <ArchiveRestore className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                {summary.arquivado ? "Desarquivar" : "Arquivar"}
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-9"
              onClick={() => setConfirmDelete(true)}
              disabled={isPending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
