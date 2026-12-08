"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CategoryIcon } from "@/components/category-icon";
import { ParentCategoryBadge } from "@/components/categories/parent-category-badge";
import { SubcategoriaOutline } from "@/components/subcategoria-outline";
import { FieldError } from "@/components/form-feedback";
import { CONTROLE, FieldLabel } from "@/components/ui/form-layout";
import { listarCategoriasComPai } from "@/lib/finance/categories";
import { ordenarComSelecionadasPrimeiro } from "@/lib/finance/budget-form-display";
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

/** Altura de uma célula da grade (escala do projeto: 5rem). */
export const CATEGORIA_CELULA = "h-20";

/**
 * Cabeçalho [rótulo + contador] [busca e ordenação] e grade de células iguais.
 *
 * A própria grade mostra o que está marcado; por isso não há uma lista de
 * "selecionadas" acima dela. A busca fica atrás de um botão: o caso comum é
 * escolher entre as categorias visíveis, não filtrar. A ordem das selecionadas
 * é um chip alternável de verdade (aria-pressed).
 */
export function BudgetCategoryField({
  id,
  options,
  value,
  onChange,
  budgetId,
  error,
}: BudgetCategoryFieldProps) {
  const [search, setSearch] = useState("");
  const [buscando, setBuscando] = useState(false);
  /**
   * `auto`: com algo escolhido, as selecionadas vão para a frente (é o que
   * interessa ao editar). O chip inverte entre automático e ordem original.
   */
  const [soSelecionadas, setSoSelecionadas] = useState(true);

  const itens = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visiveis = query
      ? options.filter((category) =>
          category.nome.toLowerCase().includes(query),
        )
      : options;
    const comPai = listarCategoriasComPai(options, visiveis);
    if (!soSelecionadas || value.length === 0) return comPai;
    return ordenarComSelecionadasPrimeiro(comPai, value);
  }, [options, search, soSelecionadas, value]);

  function toggle(categoryId: string) {
    onChange(
      value.includes(categoryId)
        ? value.filter((current) => current !== categoryId)
        : [...value, categoryId],
    );
  }

  function fecharBusca() {
    setSearch("");
    setBuscando(false);
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel
          htmlFor={buscando ? id : undefined}
          className="min-w-0 truncate"
        >
          Categorias
          <span className="ml-1.5 font-normal">
            · {value.length} selecionada{value.length === 1 ? "" : "s"}
          </span>
        </FieldLabel>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSoSelecionadas((atual) => !atual)}
            aria-pressed={soSelecionadas}
            aria-label="Mostrar as selecionadas primeiro"
            className={cn(
              "inline-flex items-center rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              CONTROLE,
              soSelecionadas
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            Selecionadas primeiro
          </button>
          <button
            type="button"
            onClick={() => (buscando ? fecharBusca() : setBuscando(true))}
            aria-label={buscando ? "Fechar busca" : "Buscar categoria"}
            aria-expanded={buscando}
            className={cn(
              "grid w-10 shrink-0 place-items-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:w-12",
              CONTROLE,
              buscando
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {buscando ? (
              <X className="h-4 w-4" />
            ) : (
              <Search className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {buscando && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={id}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar categoria"
            aria-label="Buscar categoria"
            autoComplete="off"
            className={cn(CONTROLE, "pl-9")}
          />
        </div>
      )}

      {/*
       * Altura = 4 linhas (mobile) ou 2 (desktop) inteiras + os vãos + o
       * padding superior + as bordas. Sem padding inferior: o corte cai no
       * vão, então nenhuma linha seguinte aparece raspando a borda.
       */}
      <div
        data-grade-categorias=""
        className={cn(
          "grid grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 pb-0 sm:grid-cols-4 lg:grid-cols-6",
          "max-h-[calc(4*5rem+3*0.375rem+0.5rem+3px)] md:max-h-[calc(2*5rem+0.375rem+0.5rem+3px)]",
        )}
      >
        {itens.length === 0 ? (
          <p className="col-span-full px-2 py-3 text-xs text-muted-foreground">
            Nenhuma categoria de despesa encontrada.
          </p>
        ) : (
          itens.map(({ categoria: category, pai }) => {
            const checked = value.includes(category.id);
            const bloqueadaPor =
              category.blockedBy &&
              category.blockedByBudgetId !== budgetId &&
              !checked
                ? category.blockedBy
                : null;
            return (
              <button
                key={category.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={Boolean(bloqueadaPor)}
                title={
                  bloqueadaPor
                    ? `${category.nome} · em ${bloqueadaPor}`
                    : pai
                      ? `${pai.nome} · ${category.nome}`
                      : category.nome
                }
                onClick={() => toggle(category.id)}
                className={cn(
                  "relative flex w-full flex-col items-center justify-between gap-1 overflow-hidden rounded-xl border px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  CATEGORIA_CELULA,
                  checked
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border hover:border-primary/40 hover:bg-accent",
                  pai && !checked && "border-transparent",
                  bloqueadaPor && "cursor-not-allowed opacity-60",
                )}
              >
                {pai && !checked && <SubcategoriaOutline />}
                <span className="relative mt-0.5">
                  <CategoryIcon
                    id={category.id}
                    icon={category.icone}
                    color={category.cor}
                    className="h-6 w-6"
                    iconClassName="h-3.5 w-3.5"
                  />
                  {pai && (
                    <ParentCategoryBadge
                      parent={pai}
                      size="sm"
                      className="absolute -right-2 -top-1.5 shadow-sm"
                    />
                  )}
                </span>
                <span className="flex w-full min-w-0 flex-col items-center">
                  <span className="line-clamp-2 w-full text-xs leading-tight">
                    {category.nome}
                  </span>
                  {/* Cabe dentro da altura da célula; o texto completo está no title. */}
                  <span className="w-full truncate text-xs leading-tight text-muted-foreground">
                    {bloqueadaPor ? `Em ${bloqueadaPor}` : "\u00a0"}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>

      <FieldError message={error} />
    </div>
  );
}
