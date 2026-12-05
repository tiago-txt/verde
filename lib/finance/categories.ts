import type { TransactionType } from "@/lib/db/schema";

export type SystemCategoryIds = {
  despesa: string | null;
  receita: string | null;
};

export type CategoryResolutionInput = {
  tipo: TransactionType;
  categoriaId: string | null;
};

/**
 * Resolve a categoria final de um lançamento.
 * - transferência: sempre null;
 * - categoria informada: mantém;
 * - despesa/receita sem categoria: usa "Outros" do tipo correspondente.
 */
export function resolveCategoryId(
  input: CategoryResolutionInput,
  system: SystemCategoryIds,
): string | null {
  if (input.tipo === "transferencia") return null;
  if (input.categoriaId) return input.categoriaId;
  return input.tipo === "despesa" ? system.despesa : system.receita;
}

/** Lançamento antigo sem categoria que precisa do backfill para "Outros". */
export function shouldBackfillCategory(input: {
  tipo: TransactionType;
  categoriaId: string | null;
}): boolean {
  return input.tipo !== "transferencia" && !input.categoriaId;
}

export function isSystemCategory(category: { isSystem: boolean }): boolean {
  return category.isSystem;
}

export function canDeleteCategory(category: { isSystem: boolean }): boolean {
  return !category.isSystem;
}

export function canArchiveCategory(category: { isSystem: boolean }): boolean {
  return !category.isSystem;
}

export function canMoveCategoryToParent(
  category: { isSystem: boolean; categoriaPaiId: string | null },
  parentId: string | null,
): boolean {
  if (!category.isSystem) return true;
  return category.categoriaPaiId === parentId;
}

export type CategoryParentLike = {
  id: string;
  categoriaPaiId: string | null;
};

export type CategoriaComPai<T extends CategoryParentLike> = {
  categoria: T;
  /** Categoria pai, quando esta é uma subcategoria. */
  pai: T | null;
};

/**
 * Lista plana na ordem de exibição: cada categoria raiz seguida imediatamente
 * por suas subcategorias. Assim a subcategoria aparece na mesma lista do pai
 * (sem navegação nem expansão) e mantém a referência a ele para o selo visual.
 *
 * `visiveis` é o recorte a mostrar (ex.: resultado da busca); `todos` serve
 * para resolver o pai mesmo quando ele não está no recorte.
 */
export function listarCategoriasComPai<T extends CategoryParentLike>(
  todos: readonly T[],
  visiveis: readonly T[] = todos,
): CategoriaComPai<T>[] {
  const porId = new Map(todos.map((categoria) => [categoria.id, categoria]));
  const filhos = new Map<string, T[]>();
  for (const categoria of visiveis) {
    if (!categoria.categoriaPaiId) continue;
    const lista = filhos.get(categoria.categoriaPaiId) ?? [];
    lista.push(categoria);
    filhos.set(categoria.categoriaPaiId, lista);
  }

  const resultado: CategoriaComPai<T>[] = [];
  const emitidos = new Set<string>();
  const emitir = (categoria: T) => {
    if (emitidos.has(categoria.id)) return;
    emitidos.add(categoria.id);
    const pai = categoria.categoriaPaiId
      ? (porId.get(categoria.categoriaPaiId) ?? null)
      : null;
    resultado.push({ categoria, pai });
  };

  for (const categoria of visiveis) {
    if (categoria.categoriaPaiId) continue;
    emitir(categoria);
    for (const filho of filhos.get(categoria.id) ?? []) emitir(filho);
  }
  // Subcategorias cujo pai ficou fora do recorte continuam visíveis.
  for (const categoria of visiveis) emitir(categoria);

  return resultado;
}
