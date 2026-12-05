import { CategoryIcon } from "@/components/category-icon";
import { cn } from "@/lib/utils";

type ParentCategoryBadgeProps = {
  /** Categoria pai, quando a opção é uma subcategoria. */
  parent: {
    id: string;
    icone?: string | null;
    cor?: string | null;
    nome?: string | null;
  } | null;
  className?: string;
  /** Tamanho da pastilha; acompanha o ícone da categoria filha. */
  size?: "sm" | "md";
};

/**
 * Selo da categoria pai exibido sobre o ícone da subcategoria. Fica esmaecido
 * de propósito: é uma pista de vínculo, não um segundo ícone competindo com o
 * da subcategoria. O nome fica no `title`.
 */
export function ParentCategoryBadge({
  parent,
  className,
  size = "md",
}: ParentCategoryBadgeProps) {
  if (!parent) return null;
  const box = size === "sm" ? "h-5 w-5" : "h-6 w-6";
  return (
    <span
      className={cn(
        "pointer-events-none grid shrink-0 place-items-center rounded-md border border-border/60 bg-background/95 opacity-70",
        box,
        className,
      )}
      title={parent.nome ?? undefined}
      aria-hidden="true"
    >
      <CategoryIcon
        id={parent.id}
        icon={parent.icone}
        color={parent.cor}
        className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"}
        iconClassName="h-2.5 w-2.5"
      />
    </span>
  );
}
