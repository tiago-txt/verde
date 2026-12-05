"use client";

import { useState } from "react";
import { CircleEllipsis, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CategoryIcon } from "@/components/category-icon";
import { ParentCategoryBadge } from "@/components/categories/parent-category-badge";
import { SubcategoriaOutline } from "@/components/subcategoria-outline";
import { listarCategoriasComPai } from "@/lib/finance/categories";
import { cn } from "@/lib/utils";

export type CategoryOption = {
  id: string;
  nome: string;
  tipo: "despesa" | "receita";
  icone: string;
  cor: string;
  categoriaPaiId: string | null;
  deletedAt: Date | null;
};

type CategoryPickerProps = {
  options: CategoryOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  autoFocusSearch?: boolean;
};

export function CategoryPicker({
  options,
  value,
  onChange,
  disabled,
  autoFocusSearch = false,
}: CategoryPickerProps) {
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const visiveis = query
    ? options.filter((option) => option.nome.toLowerCase().includes(query))
    : options;
  const itens = listarCategoriasComPai(options, visiveis);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar categoria..."
          className="h-11 pl-9"
          aria-label="Buscar categoria"
          disabled={disabled}
          autoFocus={autoFocusSearch}
        />
      </div>

      <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto overflow-x-hidden p-0.5 sm:grid-cols-5">
        {!query && (
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled}
            className={cn(
              "relative flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors",
              value === null
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border hover:border-primary/40 hover:bg-accent",
            )}
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-muted text-muted-foreground">
              <CircleEllipsis className="h-4 w-4" />
            </span>
            <span className="line-clamp-2 w-full break-words text-xs leading-tight">
              Outros (padrão)
            </span>
          </button>
        )}

        {itens.map(({ categoria, pai }) => {
          const selected = value === categoria.id;
          return (
            <button
              key={categoria.id}
              type="button"
              onClick={() => onChange(categoria.id)}
              disabled={disabled}
              title={pai ? `${pai.nome} · ${categoria.nome}` : categoria.nome}
              className={cn(
                "relative flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors",
                selected
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border hover:border-primary/40 hover:bg-accent",
                // Subcategoria: contorno tracejado, para ler abaixo do pai.
                pai && !selected && "border-transparent",
              )}
            >
              {pai && !selected && <SubcategoriaOutline />}
              <span className="relative">
                <CategoryIcon
                  id={categoria.id}
                  icon={categoria.icone}
                  color={categoria.cor}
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
              <span className="line-clamp-2 w-full break-words text-xs leading-tight">
                {categoria.nome}
              </span>
            </button>
          );
        })}

        {itens.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
            Nenhuma categoria encontrada.
          </p>
        )}
      </div>
    </div>
  );
}
