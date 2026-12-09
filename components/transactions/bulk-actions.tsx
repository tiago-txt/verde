"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCheck,
  Loader2,
  Repeat,
  Tags,
  Target,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { FormError } from "@/components/form-feedback";
import { inferRecurrenceFrequency } from "@/lib/finance/recurrence-detection";
import type { RecurrenceFrequency } from "@/lib/db/schema";
import { countLabel } from "@/lib/design/plural";
import { CategoryPicker } from "./category-picker";
import type { TransactionFormData } from "@/lib/db/queries/transactions";

export function BulkActionsBar({
  selectedCount,
  onSelectAll,
  onClearSelection,
  onMarkPaid,
  onMarkUnpaid,
  onCategory,
  onTag,
  onBudgetOffset,
  onDelete,
  onRecurrence,
  onExit,
}: {
  selectedCount: number;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMarkPaid: () => void;
  onMarkUnpaid: () => void;
  onCategory: () => void;
  onTag: () => void;
  onBudgetOffset: () => void;
  onDelete: () => void;
  onRecurrence: () => void;
  onExit: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 p-2">
      <span className="min-w-20 px-1 text-sm font-medium text-primary">
        {countLabel(selectedCount, "selecionado", "selecionados")}
      </span>
      <Button type="button" variant="outline" onClick={onSelectAll}>
        <CheckCheck className="h-4 w-4" />
        Todos
      </Button>
      <Button
        type="button"
       
        variant="outline"
        onClick={onClearSelection}
      >
        Limpar
      </Button>
      <Button type="button" variant="outline" onClick={onMarkPaid}>
        <Check className="h-4 w-4" />
        Pago
      </Button>
      <Button type="button" variant="outline" onClick={onMarkUnpaid}>
        <XCircle className="h-4 w-4" />
        Não pago
      </Button>
      <Button type="button" variant="outline" onClick={onCategory}>
        Categoria
      </Button>
      <Button type="button" variant="outline" onClick={onTag}>
        <Tags className="h-4 w-4" />
        Tag
      </Button>
      <Button type="button" variant="outline" onClick={onBudgetOffset}>
        <Target className="h-4 w-4" />
        Orçamento
      </Button>
      <Button type="button" variant="outline" onClick={onRecurrence}>
        <Repeat className="h-4 w-4" />
        Recorrência
      </Button>
      <Button
        type="button"
       
        variant="outline"
        className="text-destructive hover:text-destructive"
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" />
        Excluir
      </Button>
      <Button
        type="button"
       
        variant="ghost"
        className="ml-auto"
        onClick={onExit}
        aria-label="Sair do modo de seleção"
      >
        <X className="h-4 w-4" />
        Sair
      </Button>
    </div>
  );
}

export function BulkCategoryDialog({
  open,
  onOpenChange,
  categories,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: TransactionFormData["categories"];
  onConfirm: (categoryId: string) => void;
  pending: boolean;
  error: string | null;
}) {
  const [categoryId, setCategoryId] = useState("");
  useEffect(() => {
    if (!open) setCategoryId("");
  }, [open]);
  const despesas = categories.filter(
    (category) => category.tipo === "despesa" && !category.deletedAt,
  );
  const receitas = categories.filter(
    (category) => category.tipo === "receita" && !category.deletedAt,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar categoria em lote</DialogTitle>
          <DialogDescription>
            Só despesas recebem categoria de despesa e só receitas recebem
            categoria de receita. Transferências são ignoradas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="bulk-category">Categoria</Label>
          <NativeSelect
            id="bulk-category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Selecione</option>
            <optgroup label="Despesas">
              {despesas.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.nome}
                </option>
              ))}
            </optgroup>
            <optgroup label="Receitas">
              {receitas.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.nome}
                </option>
              ))}
            </optgroup>
          </NativeSelect>
        </div>

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => categoryId && onConfirm(categoryId)}
            disabled={!categoryId || pending}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Aplicar categoria
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BulkBudgetOffsetDialog({
  open,
  onOpenChange,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (deslocamento: number) => void;
  pending: boolean;
  error: string | null;
}) {
  const [deslocamento, setDeslocamento] = useState(0);
  useEffect(() => {
    if (!open) setDeslocamento(0);
  }, [open]);

  const options = [
    { value: -1, label: "Ciclo anterior" },
    { value: 0, label: "Neste ciclo" },
    { value: 1, label: "Próximo ciclo" },
  ] as const;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Orçamento de</DialogTitle>
          <DialogDescription>
            Move em quantos ciclos estes lançamentos consomem o orçamento. Não
            altera a data nem a fatura.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setDeslocamento(option.value)}
              className={`min-h-12 rounded-lg border px-3 text-left text-sm font-medium transition-colors ${
                deslocamento === option.value
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-accent"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(deslocamento)}
            disabled={pending}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Aplicar orçamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BulkTagDialog({
  open,
  onOpenChange,
  tags,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tags: TransactionFormData["tags"];
  onConfirm: (tagId: string) => void;
  pending: boolean;
  error: string | null;
}) {
  const [tagId, setTagId] = useState("");
  useEffect(() => {
    if (!open) setTagId("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adicionar tag em lote</DialogTitle>
          <DialogDescription>
            A tag será adicionada a todos os lançamentos selecionados.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="bulk-tag">Tag</Label>
          <NativeSelect
            id="bulk-tag"
            value={tagId}
            onChange={(event) => setTagId(event.target.value)}
          >
            <option value="">Selecione</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.nome}
              </option>
            ))}
          </NativeSelect>
        </div>

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => tagId && onConfirm(tagId)}
            disabled={!tagId || pending}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Adicionar tag
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BulkDeleteDialog({
  open,
  onOpenChange,
  count,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  onConfirm: () => void;
  pending: boolean;
  error: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir selecionados</DialogTitle>
          <DialogDescription>
            Excluir {countLabel(count, "lançamento", "lançamentos")}? Em séries
            recorrentes, apenas as ocorrências selecionadas serão removidas.
          </DialogDescription>
        </DialogHeader>

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BulkRecurrenceDialog({
  open,
  onOpenChange,
  count,
  dates,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  dates: string[];
  onConfirm: (
    frequencia: RecurrenceFrequency,
    dataFim: string | null,
  ) => void;
  pending: boolean;
  error: string | null;
}) {
  const [frequencia, setFrequencia] = useState<RecurrenceFrequency>("mensal");
  const [dataFim, setDataFim] = useState("");

  const suggested = inferRecurrenceFrequency(dates);
  const firstDate = dates.length > 0 ? [...dates].sort()[0] : null;
  const latestDate =
    dates.length > 0 ? [...dates].sort().at(-1) ?? null : null;

  useEffect(() => {
    if (!open) {
      setFrequencia("mensal");
      setDataFim("");
      return;
    }
    setFrequencia(inferRecurrenceFrequency(dates) ?? "mensal");
  }, [open, dates]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Criar recorrência</DialogTitle>
          <DialogDescription>
            {count === 1
              ? "O lançamento selecionado será vinculado a uma única série."
              : `Os ${countLabel(count, "lançamento", "lançamentos")} selecionados serão vinculados a uma única série.`}{" "}
            As próximas ocorrências serão criadas automaticamente a partir da
            data mais recente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bulk-recurrence-frequency">Frequência</Label>
            <NativeSelect
              id="bulk-recurrence-frequency"
              value={frequencia}
              onChange={(event) =>
                setFrequencia(event.target.value as RecurrenceFrequency)
              }
            >
              <option value="mensal">Mensal</option>
              <option value="bimestral">Bimestral (2 meses)</option>
              <option value="semanal">Semanal</option>
              <option value="anual">Anual</option>
            </NativeSelect>
            {suggested && suggested !== frequencia && (
              <p className="text-xs text-muted-foreground">
                As datas selecionadas sugerem uma frequência{" "}
                {suggested === "mensal"
                  ? "mensal"
                  : suggested === "bimestral"
                    ? "bimestral"
                    : suggested === "semanal"
                      ? "semanal"
                      : "anual"}
                .
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-recurrence-end">
              Data final (opcional)
            </Label>
            <Input
              id="bulk-recurrence-end"
              type="date"
              value={dataFim}
              min={latestDate ?? firstDate ?? undefined}
              onChange={(event) => setDataFim(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Deixe em branco para repetir indefinidamente.
            </p>
          </div>
        </div>

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(frequencia, dataFim || null)}
            disabled={count === 0 || pending}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Criar recorrência
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function QuickCategoryDialog({
  open,
  onOpenChange,
  categories,
  tipo,
  currentCategoryId,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: TransactionFormData["categories"];
  tipo: "despesa" | "receita";
  currentCategoryId: string | null;
  onConfirm: (categoryId: string) => void;
}) {
  const options = categories.filter(
    (category) =>
      !category.deletedAt ||
      category.id === currentCategoryId,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[var(--verde-sheet-max-h,92dvh)] space-y-4 overflow-y-auto p-4 sm:max-w-lg">
        <DialogHeader className="pr-10">
          <DialogTitle>Trocar categoria</DialogTitle>
          <DialogDescription>
            Escolha a nova categoria deste lançamento.
          </DialogDescription>
        </DialogHeader>
        <CategoryPicker
          options={options.filter((category) => category.tipo === tipo)}
          value={currentCategoryId}
          autoFocusSearch={false}
          onChange={(categoryId) => {
            if (categoryId) onConfirm(categoryId);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
