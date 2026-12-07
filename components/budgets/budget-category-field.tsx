"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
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

  function toggle(categoryId: string) {
    onChange(
      value.includes(categoryId)
        ? value.filter((current) => current !== categoryId)
        : [...value, categoryId],
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          Categorias
        </Label>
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
          {soSelecionadas ? "Ordem original" : "Selecionadas primeiro"}
        </button>
      </div>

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

      <div className="grid max-h-[7.25rem] grid-cols-4 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-8 lg:grid-cols-10">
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
                  "relative flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                    className="h-7 w-7"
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
                <span className="line-clamp-2 text-xs leading-tight">
                  {category.nome}
                </span>
                {blocked && (
                  <span className="line-clamp-1 text-xs text-muted-foreground">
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
