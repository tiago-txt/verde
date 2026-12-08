"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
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
 * A própria grade mostra o que está marcado; por isso não há uma lista de
 * "selecionadas" acima dela. A busca fica atrás de um botão: o caso comum é
 * escolher entre as categorias visíveis, não filtrar. O filtro "Selecionadas
 * antes" sobe as marcadas sem mudar a lista — o pai continua antes dos filhos.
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

  function fecharBusca() {
    setSearch("");
    setBuscando(false);
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label
          htmlFor={buscando ? id : undefined}
          className="text-xs text-muted-foreground"
        >
          Categorias
          {value.length > 0 && (
            <span className="ml-1.5 font-normal">
              · {value.length} selecionada{value.length === 1 ? "" : "s"}
            </span>
          )}
        </Label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => (buscando ? fecharBusca() : setBuscando(true))}
            aria-label={buscando ? "Fechar busca" : "Buscar categoria"}
            aria-expanded={buscando}
            className={cn(
              "grid h-11 w-11 place-items-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-12 max-sm:w-12",
              buscando
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {buscando ? (
              <X className="h-4 w-4" />
            ) : (
              <Search className="h-4 w-4" />
            )}
          </button>
          {/* Controle real de ordenação: diz o que está ativo e o que o clique faz. */}
          <button
            type="button"
            onClick={() =>
              setOrdem(soSelecionadas ? "original" : "selecionadas")
            }
            aria-pressed={soSelecionadas}
            className={cn(
              "min-h-11 rounded-md px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-12",
              soSelecionadas
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {soSelecionadas ? "Ordem original" : "Selecionadas antes"}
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
            className="pl-9 max-sm:h-12"
            autoComplete="off"
          />
        </div>
      )}

      {/*
       * Mobile: 3 colunas com 4 linhas visíveis (12 cartões) e rolagem dentro
       * da caixa — sem isso, as 40 categorias viram um bloco alto demais e
       * empurram conta e sobra para longe. Desktop: duas linhas inteiras. Em
       * ambos a altura fecha no vão entre linhas, então nenhum cartão aparece
       * pela metade.
       */}
      <div className="grid max-h-[calc(4*4.25rem+3*0.375rem+0.5rem+2px)] auto-rows-[4.25rem] grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 pb-0 sm:max-h-[calc(2*4.25rem+0.375rem+0.5rem+2px)] sm:grid-cols-5 sm:pb-1.5 lg:grid-cols-6">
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
                  "relative flex min-h-[4.25rem] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
