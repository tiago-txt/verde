"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { EntityTile } from "@/components/entity-tile";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryIcon } from "@/components/category-icon";
import { ParentCategoryBadge } from "@/components/categories/parent-category-badge";
import { SubcategoriaOutline } from "@/components/subcategoria-outline";
import { FieldError } from "@/components/form-feedback";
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

/**
 * Grade de categorias sempre visível, com multisseleção direta.
 *
 * O filtro "Selecionadas primeiro" sobe as marcadas sem mudar a lista: o pai
 * continua antes dos filhos, então o desenho da árvore se mantém legível.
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
  /**
   * Ordem da grade. `null` = automático: com algo escolhido, as selecionadas
   * vão para a frente (é o que interessa ao editar); sem nada escolhido, a
   * ordem original. O usuário pode inverter a qualquer momento.
   */
  const [ordem, setOrdem] = useState<"auto" | "selecionadas" | "original">(
    "auto",
  );
  const soSelecionadas =
    ordem === "auto" ? value.length > 0 : ordem === "selecionadas";

  const itens = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visiveis = query
      ? options.filter((category) =>
          category.nome.toLowerCase().includes(query),
        )
      : options;
    const comPai = listarCategoriasComPai(options, visiveis);
    if (!soSelecionadas) return comPai;
    return ordenarComSelecionadasPrimeiro(comPai, value);
  }, [options, search, soSelecionadas, value]);

  const selecionadas = useMemo(() => {
    const porId = new Map(options.map((option) => [option.id, option]));
    return value
      .map((categoryId) => porId.get(categoryId))
      .filter((option): option is BudgetCategoryOption => Boolean(option));
  }, [options, value]);

  function toggle(categoryId: string) {
    onChange(
      value.includes(categoryId)
        ? value.filter((current) => current !== categoryId)
        : [...value, categoryId],
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-end justify-between gap-3">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          Categorias
          {value.length > 0 && (
            <span className="ml-1.5 font-normal">
              · {value.length} selecionada{value.length === 1 ? "" : "s"}
            </span>
          )}
        </Label>
        {/* Controle real de ordenação: diz o que está ativo e o que o clique faz. */}
        <button
          type="button"
          onClick={() => setOrdem(soSelecionadas ? "original" : "selecionadas")}
          aria-pressed={soSelecionadas}
          className={cn(
            "rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            soSelecionadas
              ? "text-primary"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {soSelecionadas ? "Mostrar na ordem original" : "Mostrar selecionadas antes"}
        </button>
      </div>

      {selecionadas.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {selecionadas.map((category) => (
            <li key={category.id}>
              <span className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-surface-low py-0.5 pl-1 pr-0.5">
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
                  onClick={() => toggle(category.id)}
                  aria-label={`Remover ${category.nome}`}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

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
          className="pl-9 max-sm:h-12"
          autoComplete="off"
        />
      </div>

      {/*
       * A caixa mostra exatamente uma linha de cartões (3,25rem) mais o
       * padding e a borda superiores e o gap que precede a linha seguinte.
       * Assim o corte cai no vão, nunca no meio de um cartão.
       */}
      <div className="grid max-h-[calc(3.25rem+0.5rem+0.375rem+1px)] auto-rows-[3.25rem] grid-cols-4 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-8 lg:grid-cols-10">
        {itens.length === 0 ? (
          <p className="col-span-full px-2 py-3 text-xs text-muted-foreground">
            Nenhuma categoria de despesa encontrada.
          </p>
        ) : (
          itens.map(({ categoria: category, pai }) => {
            const checked = value.includes(category.id);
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
                  "relative flex h-full min-h-[3.25rem] flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border px-1 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  checked
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border hover:border-primary/40 hover:bg-accent",
                  pai && !checked && "border-transparent",
                  blocked && "cursor-not-allowed opacity-60",
                )}
              >
                {pai && !checked && <SubcategoriaOutline />}
                <span className="relative">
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
                <span className="w-full break-words text-center text-xs leading-tight [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
                  {category.nome}
                </span>
                {blocked && (
                  <span className="w-full truncate text-center text-xs leading-tight text-muted-foreground">
                    Em {category.blockedBy}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      <FieldError message={error} />
    </div>
  );
}
