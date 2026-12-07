"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { CategoryIcon } from "@/components/category-icon";
import { ParentCategoryBadge } from "@/components/categories/parent-category-badge";
import { SubcategoriaOutline } from "@/components/subcategoria-outline";
import { EntityTile } from "@/components/entity-tile";
import { FieldError } from "@/components/form-feedback";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import { listarCategoriasComPai } from "@/lib/finance/categories";
import type { BudgetCategoryOption } from "@/lib/db/queries/budgets";
import { cn } from "@/lib/utils";

type BudgetCategoryFieldProps = {
  id: string;
  options: BudgetCategoryOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** Orçamento em edição: as categorias dele não contam como bloqueadas. */
  budgetId?: string;
  error?: string;
};

/**
 * Categorias do orçamento: chips das escolhidas no corpo e a grade de escolha
 * fora do corpo (popover no desktop, sheet no mobile). A grade não fica
 * embutida para o modal não ganhar uma segunda rolagem.
 */
export function BudgetCategoryField({
  id,
  options,
  value,
  onChange,
  budgetId,
  error,
}: BudgetCategoryFieldProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  /** Seleção em rascunho: só vale ao tocar em Aplicar. */
  const [draft, setDraft] = useState<string[]>(value);

  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setSearch("");
    // Só ao abrir: mudanças externas em `value` não devem reiniciar a edição.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const byId = useMemo(
    () => new Map(options.map((option) => [option.id, option])),
    [options],
  );

  const selecionadas = value
    .map((categoryId) => byId.get(categoryId))
    .filter((option): option is BudgetCategoryOption => Boolean(option));

  const categories = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visiveis = query
      ? options.filter((category) => category.nome.toLowerCase().includes(query))
      : options;
    return listarCategoriasComPai(options, visiveis);
  }, [options, search]);

  function toggle(categoryId: string) {
    setDraft((current) =>
      current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
  }

  function apply() {
    onChange(draft);
    setOpen(false);
  }

  function remove(categoryId: string) {
    onChange(value.filter((id) => id !== categoryId));
  }

  const grid = (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar categoria"
          aria-label="Buscar categoria"
          className="pl-9"
          autoComplete="off"
        />
      </div>

      <div className="grid max-h-60 grid-cols-4 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:max-h-72 sm:grid-cols-5">
        {categories.length === 0 ? (
          <p className="col-span-full px-2 py-3 text-xs text-muted-foreground">
            Nenhuma categoria de despesa encontrada.
          </p>
        ) : (
          categories.map(({ categoria: category, pai }) => {
            const checked = draft.includes(category.id);
            const blocked =
              Boolean(category.blockedBy) &&
              category.blockedByBudgetId !== budgetId &&
              !checked;
            return (
              <button
                key={category.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={blocked}
                title={
                  blocked
                    ? `Em ${category.blockedBy}`
                    : pai
                      ? `${pai.nome} · ${category.nome}`
                      : category.nome
                }
                onClick={() => toggle(category.id)}
                className={cn(
                  "relative flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors",
                  checked
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border hover:border-primary/40 hover:bg-accent",
                  pai && !checked && "border-transparent",
                  blocked && "cursor-not-allowed opacity-50",
                )}
              >
                {pai && !checked && <SubcategoriaOutline />}
                <span className="relative">
                  <CategoryIcon
                    id={category.id}
                    icon={category.icone}
                    color={category.cor}
                    className="h-9 w-9"
                    iconClassName="h-4 w-4"
                  />
                  {pai && (
                    <ParentCategoryBadge
                      parent={pai}
                      size="sm"
                      className="absolute -right-2 -top-1.5 shadow-sm"
                    />
                  )}
                </span>
                <span className="line-clamp-2 text-xs leading-tight">
                  {category.nome}
                </span>
                {blocked && (
                  <span className="line-clamp-2 text-xs text-muted-foreground">
                    Em {category.blockedBy}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        Categorias
      </Label>

      {isMobile ? (
        <>
          {selecionadas.length === 0 ? (
            /* Um só controle: o botão é o próprio campo, sem texto repetindo. */
            <button
              id={id}
              type="button"
              onClick={() => setOpen(true)}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed border-grout bg-surface-low px-3 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-12"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Escolher categorias
            </button>
          ) : (
            <div
              id={id}
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-low p-1.5"
            >
              {selecionadas.map((category) => (
                <span
                  key={category.id}
                  className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card py-0.5 pl-1 pr-0.5"
                >
                  <EntityTile
                    kind="categoria"
                    entity={{
                      id: category.id,
                      nome: category.nome,
                      icone: category.icone,
                      cor: category.cor,
                    }}
                    size="xs"
                  />
                  <span className="max-w-40 truncate text-xs">
                    {category.nome}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(category.id)}
                    aria-label={`Remover ${category.nome}`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="ml-auto min-h-9 shrink-0 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Editar
              </button>
            </div>
          )}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
              className="max-h-[min(85dvh,var(--verde-sheet-max-h,85dvh))] overflow-hidden p-0"
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <DialogHeader className="shrink-0 border-b border-border px-4 py-3 pr-10">
                <DialogTitle>Categorias</DialogTitle>
              </DialogHeader>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {grid}
              </div>
              <DialogFooter className="shrink-0 flex-row items-center justify-between border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                <span className="text-xs text-muted-foreground">
                  {draft.length === 1 ? "1 escolhida" : `${draft.length} escolhidas`}
                </span>
                <Button type="button" className="h-12" onClick={apply}>
                  Aplicar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverAnchor asChild>
            {selecionadas.length === 0 ? (
              /* O campo inteiro é o gatilho: sem botão extra ao lado. */
              <button
                id={id}
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed border-grout bg-surface-low px-3 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Escolher categorias
              </button>
            ) : (
              <div
                id={id}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-low p-1.5"
              >
                {selecionadas.map((category) => (
                  <span
                    key={category.id}
                    className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card py-0.5 pl-1 pr-0.5"
                  >
                    <EntityTile
                      kind="categoria"
                      entity={{
                        id: category.id,
                        nome: category.nome,
                        icone: category.icone,
                        cor: category.cor,
                      }}
                      size="xs"
                    />
                    <span className="max-w-40 truncate text-xs">
                      {category.nome}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(category.id)}
                      aria-label={`Remover ${category.nome}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  className="ml-auto min-h-9 shrink-0 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Editar
                </button>
              </div>
            )}
          </PopoverAnchor>
          <PopoverContent align="start" className="w-[min(92vw,520px)] p-3">
            <div className="space-y-3">
              {grid}
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {draft.length === 1 ? "1 escolhida" : `${draft.length} escolhidas`}
                </span>
                <Button type="button" size="sm" onClick={apply}>
                  <Check className="h-3.5 w-3.5" />
                  Aplicar
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      )}

      <FieldError message={error} />
    </div>
  );
}
